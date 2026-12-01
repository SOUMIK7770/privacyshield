import { describe, expect, it } from 'vitest';
import { scan } from '../src/index.js';
import { makeFakeAadhaar, seededRng } from './helpers.js';

const MAX_MS = 200;

function timed(fn: () => void): number {
  const start = performance.now();
  fn();
  return performance.now() - start;
}

describe('pathological inputs — extended (<200 ms each)', () => {
  it('scans 50k-100k repeated @, digits, dots, dashes, letters under 200 ms', () => {
    const cases = [
      '9'.repeat(100_000),
      '@'.repeat(50_000),
      '.'.repeat(50_000),
      '-'.repeat(50_000),
      'A'.repeat(50_000),
      '\u0966'.repeat(50_000),
      '{"key":"value123","n":99999},'.repeat(2000),
    ];

    for (const input of cases) {
      expect(timed(() => scan(input))).toBeLessThan(MAX_MS);
    }
  });

  it('finds a secret buried in 50k deterministic noise chars under 200 ms', () => {
    const rng = seededRng(0xfeedface);
    const noise = (len: number) =>
      Array.from({ length: len }, () => String.fromCharCode(97 + Math.floor(rng() * 26))).join('');
    const aadhaar = makeFakeAadhaar('23456789012');
    const text = `${noise(25_000)} AKIAIOSFODNN7EXAMPLE Aadhaar ${aadhaar} ${noise(25_000)}`;

    const elapsed = timed(() => {
      const findings = scan(text);
      expect(findings.some((f) => f.type === 'SECRET')).toBe(true);
      expect(findings.some((f) => f.type === 'AADHAAR')).toBe(true);
    });
    expect(elapsed).toBeLessThan(MAX_MS);
  });
});

