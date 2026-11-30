/**
 * Saves one document's chunks, embedding ONLY chunks whose text is new.
 *
 * Why a separate class: both kinds of content go through exactly the same steps:
 *   - a note file from a repo (sync.service.ts)
 *   - the content behind a link, e.g. a ChatGPT chat or an article (links.service.ts)
 *
 * Steps for one document:
 *   1. compare new chunk fingerprints with the stored ones (chunk-plan.ts)
 *   2. reuse embeddings for text already in the database, embed the rest
 *   3. save everything in one transaction
 *
 * Example: a README with 29 chunks where one section changed
 *   -> { chunksAdded: 1, chunksRemoved: 1, chunksEmbedded: 1 }
 */
import { Inject, Injectable } from '@nestjs/common';
import { EMBEDDING_PROVIDER, type EmbeddingProvider } from '../embeddings/embedding.provider';
import type { ProcessedDocument } from '../ingestion/parse-document';
import { planChunkChanges } from './chunk-plan';
import { IndexRepository, type DocumentOwner, type StoredDocument } from './index.repository';

/** What saving one document changed. Example: { chunksAdded: 1, chunksRemoved: 1, chunksEmbedded: 1 }. */
export interface IndexCounts {
  chunksAdded: number;
  chunksRemoved: number;
  /** Chunks sent to the embedding model (reused embeddings are not counted). */
  chunksEmbedded: number;
}

/** Saves documents incrementally (see the header). */
@Injectable()
export class DocumentIndexer {
  constructor(
    @Inject(EMBEDDING_PROVIDER) private readonly embedder: EmbeddingProvider,
    private readonly index: IndexRepository,
  ) {}

  /**
   * Stores `processed` for `owner`. Returns null when the stored document already has the
   * same content (nothing to do), otherwise what changed.
   */
  async save(input: {
    owner: DocumentOwner;
    path: string;
    processed: ProcessedDocument;
    stored: StoredDocument | undefined;
  }): Promise<IndexCounts | null> {
    const { owner, path, processed, stored } = input;
    if (stored?.contentHash === processed.contentHash) return null;

    const existing = stored ? await this.index.chunksOfDocument(stored.id) : [];
    const plan = planChunkChanges(existing, processed.chunks, this.embedder.model);
    const { embeddings, embeddedCount } = await this.embeddingsFor(
      plan.insert.map((d) => ({ hash: d.contentHash, text: d.embeddingText })),
    );

    await this.index.saveDocument({
      owner,
      path,
      processed,
      plan,
      embeddings,
      model: this.embedder.model,
    });
    return {
      chunksAdded: plan.insert.length,
      chunksRemoved: plan.remove.length,
      chunksEmbedded: embeddedCount,
    };
  }

  /** Reuses stored embeddings for known text and embeds the rest in one batch. */
  private async embeddingsFor(
    items: { hash: string; text: string }[],
  ): Promise<{ embeddings: Map<string, number[]>; embeddedCount: number }> {
    const embeddings = await this.index.reusableEmbeddings(
      items.map((i) => i.hash),
      this.embedder.model,
    );
    const missing = [
      ...new Map(items.filter((i) => !embeddings.has(i.hash)).map((i) => [i.hash, i])).values(),
    ];
    if (missing.length === 0) return { embeddings, embeddedCount: 0 };

    const vectors = await this.embedder.embedDocuments(missing.map((i) => i.text));
    missing.forEach((item, i) => {
      const vector = vectors[i];
      if (!vector) throw new Error('The embedding model returned fewer vectors than requested');
      embeddings.set(item.hash, vector);
    });
    return { embeddings, embeddedCount: missing.length };
  }
}
