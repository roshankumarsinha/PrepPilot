/**
 * The Mock Interviewer (Phase 4): the interview service, its five MCP tools and the REST
 * endpoints for the Interview and Progress pages.
 * Imported by the API server (REST) and by the MCP server (tools and the mock-interview prompt).
 */
import { Module } from '@nestjs/common';
import { AgentToolsModule } from '../agent-tools/agent-tools.module';
import { InterviewController } from './interview.controller';
import { InterviewRepository } from './interview.repository';
import { InterviewService } from './interview.service';
import { InterviewTools } from './interview-tools';

/** Exports the service and the tools for the MCP server. */
@Module({
  imports: [AgentToolsModule],
  controllers: [InterviewController],
  providers: [InterviewService, InterviewRepository, InterviewTools],
  exports: [InterviewService, InterviewTools],
})
export class InterviewModule {}
