import { describe, expect, it } from 'vitest';
import {
  computeGstinCheckChar,
  computeLuhnCheckDigit,
  computeVerhoeffCheckDigit,
  hasHighEntropy,
  isValidGstinChecksum,
  isValidLuhn,
  isValidVerhoeff,
  normalizeUnicodeDigits,
  shannonEntropy,
} from '../src/index.js';

describe('validators', () => {
  it('validates Verhoeff checksums and catches single-digit & transposition errors', () => {
    const payload = '23456789012';
    const valid = `${payload}${computeVerhoeffCheckDigit(payload)}`;
    expect(isValidVerhoeff(valid)).toBe(true);

    // Flip last digit -> invalid
    const flipped = `${payload}${(Number(valid[11]) + 1) % 10}`;
    expect(isValidVerhoeff(flipped)).toBe(false);

    // Transpose adjacent digits -> invalid
    const transposed = `32456789012${valid[11]}`;
    expect(isValidVerhoeff(transposed)).toBe(false);
  });

  it('validates Luhn checksums and rejects corrupted digits', () => {
    const payload = '411111111111111';
    const valid = `${payload}${computeLuhnCheckDigit(payload)}`;
    expect(isValidLuhn(valid)).toBe(true);

    const invalid = `${payload}${(Number(valid[15]) + 1) % 10}`;
    expect(isValidLuhn(invalid)).toBe(false);
  });

  it('validates GSTIN mod-36 checksum', () => {
    const prefix = '27ABCDE1234F1Z';
    const valid = `${prefix}${computeGstinCheckChar(prefix)}`;
    expect(isValidGstinChecksum(valid)).toBe(true);
    expect(isValidGstinChecksum(`${prefix}${valid[14] === '0' ? '1' : '0'}`)).toBe(false);
  });

  it('computes Shannon entropy and detects high-entropy strings', () => {
    expect(shannonEntropy('aaaaaaaaaaaaaaaaaaaa')).toBe(0);
    expect(hasHighEntropy('aaaaaaaaaaaaaaaaaaaa')).toBe(false);
    expect(hasHighEntropy('aB3kP9mQx2Rz7Lp4Nw8Yv6Tc')).toBe(true);
  });

  it('normalizes Unicode digits 1:1 preserving string length', () => {
    const devanagari = '२३४५ ६७८९ ०१२३';
    const normalized = normalizeUnicodeDigits(devanagari);
    expect(normalized).toBe('2345 6789 0123');
    expect(normalized.length).toBe(devanagari.length);
  });
});
