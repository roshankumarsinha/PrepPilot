/**
 * The shared package: data shapes used by BOTH the API and the web app.
 *
 * Why: if the API changes what /health returns, the web app fails to type-check
 * instead of breaking quietly in the browser.
 */
export * from './health.js';
export * from './sync.js';
export * from './videos.js';
export * from './search.js';
export * from './events.js';
export * from './agent.js';
export * from './interview.js';
export * from './evals.js';
