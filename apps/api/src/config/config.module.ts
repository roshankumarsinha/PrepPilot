/**
 * Makes the validated settings (Env) available to every class in the app.
 *
 * Why: instead of reading process.env everywhere (unchecked strings), classes ask
 * for ENV and get a typed, validated object.
 *
 * Example: `constructor(@Inject(ENV) env: Env)` -> env.OLLAMA_URL is a checked URL.
 */
import { Global, Module } from '@nestjs/common';
import { loadEnv } from './env';

/** Injection token for the validated {@link Env}. */
export const ENV = Symbol('ENV');

/** Global, so any class can ask for ENV without importing this module. */
@Global()
@Module({
  providers: [{ provide: ENV, useFactory: loadEnv }],
  exports: [ENV],
})
export class ConfigModule {}
