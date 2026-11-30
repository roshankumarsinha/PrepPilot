/**
 * Groups everything the sync needs into one feature: the service, the database
 * layer, the lock, the git client and the HTTP endpoints.
 */
import { Module } from '@nestjs/common';
import { GitClient } from '../git/git.client';
import { DocumentIndexer } from './document-indexer';
import { IndexRepository } from './index.repository';
import { SyncLock } from './sync-lock';
import { SyncController } from './sync.controller';
import { SyncService } from './sync.service';

/** The sync feature; exports what the video lookup and the timer reuse. */
@Module({
  controllers: [SyncController],
  providers: [SyncService, IndexRepository, SyncLock, GitClient, DocumentIndexer],
  exports: [SyncService, IndexRepository, SyncLock, DocumentIndexer],
})
export class SyncModule {}
