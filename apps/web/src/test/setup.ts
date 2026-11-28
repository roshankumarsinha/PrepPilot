/**
 * Runs before every web test: adds matchers like toBeInTheDocument() and clears
 * the page between tests.
 */
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(() => {
  cleanup();
});
