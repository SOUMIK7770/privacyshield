import { describe, expect, it } from 'vitest';
import { scan } from '../src/index.js';

describe('pathological inputs', () => {
  it('scans 100 KB of repeated digits, letters, and separators in under 200 ms each', () => {
    const cases = [
      '9'.repeat(100_000),
      'a'.repeat(100_000),
      '1234-'.repeat(20_000),
      'aB3k'.repeat(25_000),
    ];

    for (const input of cases) {
      const start = performance.now();
      scan(input);
      const elapsed = performance.now() - start;
      expect(elapsed).toBeLessThan(200);
    }
  });
});
