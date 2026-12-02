/** Groups the retrieval evals (Phase 5): POST /evals/run, GET /evals/runs, the service and its SQL. */
import { Module } from '@nestjs/common';
import { SearchModule } from '../search/search.module';
import { EvalsController } from './evals.controller';
import { EvalsRepository } from './evals.repository';
import { EvalsService } from './evals.service';

/** Groups the eval endpoints, service and SQL; uses the real SearchService. */
@Module({
  imports: [SearchModule],
  controllers: [EvalsController],
  providers: [EvalsService, EvalsRepository],
  exports: [EvalsService],
})
export class EvalsModule {}
