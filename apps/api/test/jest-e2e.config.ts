/**
 * Settings for the END-TO-END tests (test/*.e2e-spec.ts): real Postgres, real git,
 * the whole app. They run one at a time because they share one test database.
 */
import type { Config } from 'jest';

/** End-to-end tests: boot the real app against a dedicated test database (see global-setup.ts). */
const config: Config = {
  rootDir: '.',
  testEnvironment: 'node',
  moduleFileExtensions: ['js', 'json', 'ts'],
  testRegex: '\\.e2e-spec\\.ts$',
  transform: { '^.+\\.ts$': 'ts-jest' },
  globalSetup: '<rootDir>/global-setup.ts',
  // The suites share one database, so they must not run at the same time.
  maxWorkers: 1,
};

export default config;
