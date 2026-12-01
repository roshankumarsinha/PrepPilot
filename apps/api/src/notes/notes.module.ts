/** Reading notes directly: GET /chunks/:id, /topics, /changes and the NotesService the MCP tools use. */
import { Module } from '@nestjs/common';
import { SyncModule } from '../sync/sync.module';
import { NotesController } from './notes.controller';
import { NotesRepository } from './notes.repository';
import { NotesService } from './notes.service';

/** The notes-reading feature (see the header). */
@Module({
  imports: [SyncModule],
  controllers: [NotesController],
  providers: [NotesService, NotesRepository],
  exports: [NotesService],
})
export class NotesModule {}
