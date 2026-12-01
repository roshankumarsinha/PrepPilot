/**
 * The four note tools, the recorder that logs every call, and GET /agent-events.
 * Imported by the API server (in-app agent, activity feed) and by the MCP server.
 */
import { Module } from '@nestjs/common';
import { NotesModule } from '../notes/notes.module';
import { SearchModule } from '../search/search.module';
import { AgentEventsController } from './agent-events.controller';
import { AgentEventsRepository } from './agent-events.repository';
import { NoteTools } from './note-tools';
import { ToolCallRecorder } from './tool-call-recorder';

/** Exports the tools, the recorder and the call log for the MCP server, Ask and interviews. */
@Module({
  imports: [SearchModule, NotesModule],
  controllers: [AgentEventsController],
  providers: [NoteTools, ToolCallRecorder, AgentEventsRepository],
  exports: [NoteTools, ToolCallRecorder, AgentEventsRepository],
})
export class AgentToolsModule {}
