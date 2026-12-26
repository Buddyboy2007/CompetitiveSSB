import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';
import { clearDataCache } from '../../src/data.ts';

// Browsers now return a promise here, which must never reach React as an effect's clean-up function.
window.scrollTo = (() => Promise.resolve()) as unknown as typeof window.scrollTo;
afterEach(() => {
  cleanup();
  clearDataCache();
  vi.unstubAllGlobals();
});
