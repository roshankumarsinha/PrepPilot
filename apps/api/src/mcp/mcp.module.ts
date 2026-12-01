/**
 * What the MCP server process needs: config, database, embeddings (for search), event
 * publishing and the note tools. No HTTP server, no timer, no event listener.
 */
import { Module } from '@nestjs/common';
import { AgentToolsModule } from '../agent-tools/agent-tools.module';
import { ConfigModule } from '../config/config.module';
import { DatabaseModule } from '../database/database.module';
import { EmbeddingsModule } from '../embeddings/embeddings.module';
import { EventsModule } from '../events/events.module';

/** The MCP server process (see the header). */
@Module({
  imports: [ConfigModule, DatabaseModule, EmbeddingsModule, EventsModule, AgentToolsModule],
})
export class McpModule {}
