/**
 * What the MCP server process needs: config, database, embeddings (for search), event
 * publishing, the note tools and the interview tools. No HTTP server, no timer, no listener.
 */
import { Module } from '@nestjs/common';
import { AgentToolsModule } from '../agent-tools/agent-tools.module';
import { ConfigModule } from '../config/config.module';
import { DatabaseModule } from '../database/database.module';
import { EmbeddingsModule } from '../embeddings/embeddings.module';
import { EventsModule } from '../events/events.module';
import { InterviewModule } from '../interview/interview.module';

/** The MCP server process (see the header). */
@Module({
  imports: [
    ConfigModule,
    DatabaseModule,
    EmbeddingsModule,
    EventsModule,
    AgentToolsModule,
    InterviewModule,
  ],
})
export class McpModule {}
