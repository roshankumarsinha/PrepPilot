/**
 * Groups the health check's controller and service into one feature.
 */
import { Module } from '@nestjs/common';
import { HealthController } from './health.controller';
import { HealthService } from './health.service';

/** Groups the health check controller and service. */
@Module({
  controllers: [HealthController],
  providers: [HealthService],
})
export class HealthModule {}
