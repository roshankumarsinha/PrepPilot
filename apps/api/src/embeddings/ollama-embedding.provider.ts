/**
 * Talks to Ollama on your Mac to turn chunk text into 768 numbers.
 *
 * Why: embeddings are what make "search by meaning" possible in Phase 2. Two texts
 * about the same idea get similar numbers even if they use different words.
 *
 * Example request it sends:
 *   POST http://localhost:11434/api/embed
 *   { model: "nomic-embed-text",
 *     input: ["search_document: Bloom Filter > Key Properties\n\nNo false negatives ..."] }
 * Response: { embeddings: [[0.021, -0.143, ...]] }
 *
 * Extra care built in:
 * - sends 16 texts per request (faster than one by one)
 * - waits up to 2 minutes, retries twice on server errors (Ollama busy)
 * - does NOT retry mistakes that will never work (e.g. model not pulled)
 * - checks every vector has exactly 768 numbers (what the database column expects)
 */
import { Inject, Injectable, Logger } from '@nestjs/common';
import { z } from 'zod';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';
import { EMBEDDING_DIMENSIONS } from '../database/schema';
import type { EmbeddingProvider } from './embedding.provider';

/** Texts per request to Ollama: fewer round trips than one by one, small enough to stay fast. */
const BATCH_SIZE = 16;
/** How long one embedding request may take before it is treated as failed. */
const REQUEST_TIMEOUT_MS = 120_000;
/** Total tries for a request that fails temporarily (1 try + 2 retries). */
const MAX_ATTEMPTS = 3;

/** Shape of Ollama's /api/embed answer: one vector per input text. */
const EmbedResponseSchema = z.object({ embeddings: z.array(z.array(z.number())) });
/** Shape of Ollama's /api/tags answer: the models that are pulled. */
const TagsResponseSchema = z.object({ models: z.array(z.object({ name: z.string() })) });

/** Thrown for errors that retrying will not fix (bad model name, wrong dimensions…). */
class PermanentEmbeddingError extends Error {}

/**
 * Embeddings from a local Ollama server. nomic-embed-text was trained with task prefixes, and
 * retrieval is noticeably worse without them, so documents and queries get different ones.
 */
@Injectable()
export class OllamaEmbeddingProvider implements EmbeddingProvider {
  /** Logs retries. */
  private readonly logger = new Logger(OllamaEmbeddingProvider.name);
  /** The Ollama model name, e.g. "nomic-embed-text". Stored on every chunk. */
  readonly model: string;
  /** Numbers per vector; must match the vector(768) column. */
  readonly dimensions = EMBEDDING_DIMENSIONS;
  /** Hybrid search ignores vector matches below this (0.6 for nomic, measured; 0 otherwise). */
  readonly minUsefulSimilarity: number;
  /** Where Ollama listens, without a trailing slash, e.g. http://localhost:11434. */
  private readonly baseUrl: string;
  /** nomic models expect "search_document: " / "search_query: " in front of the text. */
  private readonly usesNomicPrefixes: boolean;

  constructor(@Inject(ENV) env: Env) {
    this.model = env.EMBED_MODEL;
    this.baseUrl = env.OLLAMA_URL.replace(/\/+$/, '');
    this.usesNomicPrefixes = this.model.startsWith('nomic-embed-text');
    // Measured on the real notes for nomic-embed-text (see search.service.ts). An unmeasured
    // model gets no cut-off rather than a wrong one.
    this.minUsefulSimilarity = this.usesNomicPrefixes ? 0.6 : 0;
  }

  /** Embeds note chunks, 16 at a time, and returns the vectors in the same order. */
  async embedDocuments(texts: string[]): Promise<number[][]> {
    const prefix = this.usesNomicPrefixes ? 'search_document: ' : '';
    const vectors: number[][] = [];
    for (let i = 0; i < texts.length; i += BATCH_SIZE) {
      const batch = texts.slice(i, i + BATCH_SIZE).map((text) => prefix + text);
      vectors.push(...(await this.embedWithRetry(batch)));
    }
    return vectors;
  }

  /** Embeds one search question (with the query prefix for nomic). */
  async embedQuery(text: string): Promise<number[]> {
    const prefix = this.usesNomicPrefixes ? 'search_query: ' : '';
    const [vector] = await this.embedWithRetry([prefix + text]);
    if (!vector) throw new Error('Ollama returned no embedding for the query');
    return vector;
  }

  /** For /health: is Ollama reachable and is the model pulled? Never throws. */
  async checkAvailability(): Promise<{ available: boolean; error?: string }> {
    try {
      const response = await fetch(`${this.baseUrl}/api/tags`, {
        signal: AbortSignal.timeout(2_000),
      });
      if (!response.ok)
        return { available: false, error: `Ollama returned HTTP ${response.status}` };
      const { models } = TagsResponseSchema.parse(await response.json());
      const installed = models.some(
        (m) => m.name === this.model || m.name.startsWith(`${this.model}:`),
      );
      return installed
        ? { available: true }
        : {
            available: false,
            error: `Model "${this.model}" is not pulled (run: ollama pull ${this.model})`,
          };
    } catch (error) {
      return {
        available: false,
        error: `Ollama is not reachable at ${this.baseUrl}: ${describe(error)}`,
      };
    }
  }

  /** Calls embed(); on a temporary failure waits 0.5 s, then 1 s, and tries again. */
  private async embedWithRetry(input: string[]): Promise<number[][]> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.embed(input);
      } catch (error) {
        if (error instanceof PermanentEmbeddingError || attempt >= MAX_ATTEMPTS) throw error;
        const delayMs = 500 * 2 ** (attempt - 1);
        this.logger.warn(
          `Embedding attempt ${attempt} failed (${describe(error)}); retrying in ${delayMs} ms`,
        );
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
  }

  /** One request to Ollama, with every check on the answer (count and dimensions). */
  private async embed(input: string[]): Promise<number[][]> {
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}/api/embed`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: this.model, input, truncate: true }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      throw new Error(`Ollama is not reachable at ${this.baseUrl}: ${describe(error)}`, {
        cause: error,
      });
    }

    if (!response.ok) {
      const body = await response.text().catch(() => '');
      const message = `Ollama /api/embed returned HTTP ${response.status}: ${body.slice(0, 200)}`;
      // 4xx (e.g. unknown model) will not succeed on retry; 5xx might.
      throw response.status < 500 ? new PermanentEmbeddingError(message) : new Error(message);
    }

    const { embeddings } = EmbedResponseSchema.parse(await response.json());
    if (embeddings.length !== input.length) {
      throw new PermanentEmbeddingError(
        `Ollama returned ${embeddings.length} embeddings for ${input.length} inputs`,
      );
    }
    const wrong = embeddings.find((v) => v.length !== this.dimensions);
    if (wrong) {
      throw new PermanentEmbeddingError(
        `Model "${this.model}" returned ${wrong.length} dimensions; the database expects ${this.dimensions}`,
      );
    }
    return embeddings;
  }
}

/** An error as one readable line, including its cause, e.g. "fetch failed (ECONNREFUSED)". */
function describe(error: unknown): string {
  if (error instanceof Error) {
    const cause = error.cause instanceof Error ? ` (${error.cause.message})` : '';
    return `${error.message}${cause}`;
  }
  return String(error);
}
