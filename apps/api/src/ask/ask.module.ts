/** The in-app "Ask" feature: GET /ask/status and POST /ask. */
import { Module } from '@nestjs/common';
import { AgentToolsModule } from '../agent-tools/agent-tools.module';
import { LlmModule } from '../llm/llm.module';
import { AskController } from './ask.controller';
import { AskService } from './ask.service';

/** The Ask feature (see the header). */
@Module({
  imports: [AgentToolsModule, LlmModule],
  controllers: [AskController],
  providers: [AskService],
})
export class AskModule {}
