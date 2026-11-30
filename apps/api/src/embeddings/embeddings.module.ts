/**
 * Decides WHICH embedding provider the app uses: Ollama.
 *
 * Why: other classes ask for EMBEDDING_PROVIDER, not for Ollama directly. Tests
 * swap in FakeEmbeddingProvider with `.overrideProvider(EMBEDDING_PROVIDER)`.
 */
import { Global, Module } from '@nestjs/common';
import { EMBEDDING_PROVIDER } from './embedding.provider';
import { OllamaEmbeddingProvider } from './ollama-embedding.provider';

/** Global: binds EMBEDDING_PROVIDER to OllamaEmbeddingProvider for the whole app. */
@Global()
@Module({
  providers: [{ provide: EMBEDDING_PROVIDER, useClass: OllamaEmbeddingProvider }],
  exports: [EMBEDDING_PROVIDER],
})
export class EmbeddingsModule {}
