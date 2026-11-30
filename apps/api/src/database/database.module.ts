/**
 * Makes DatabaseService available everywhere (it is @Global).
 *
 * Why: almost every feature needs the database; global means no module has to
 * import DatabaseModule itself.
 */
import { Global, Module } from '@nestjs/common';
import { DatabaseService } from './database.service';

/** Global, so every module can use DatabaseService without importing this module. */
@Global()
@Module({
  providers: [DatabaseService],
  exports: [DatabaseService],
})
export class DatabaseModule {}
