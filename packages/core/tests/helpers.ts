import {
  computeGstinCheckChar,
  computeLuhnCheckDigit,
  computeVerhoeffCheckDigit,
} from '../src/index.js';

export function makeFakeAadhaar(prefix11 = '23456789012'): string {
  const check = computeVerhoeffCheckDigit(prefix11);
  return `${prefix11}${check}`;
}

export function makeFakeCard(prefixWithoutCheck: string): string {
  const check = computeLuhnCheckDigit(prefixWithoutCheck);
  return `${prefixWithoutCheck}${check}`;
}

export function makeFakeGstin(prefix14 = '27ABCDE1234F1Z'): string {
  const check = computeGstinCheckChar(prefix14);
  return `${prefix14}${check}`;
}

/**
 * Deterministic seeded PRNG (mulberry32).
 */
export function seededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s += 0x6d2b79f5;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 0x100000000;
  };
}

/** Generate a deterministic random 11-digit string starting with 2-9 (Aadhaar rules). */
export function randomAadhaarPrefix(rng: () => number): string {
  const first = String(2 + Math.floor(rng() * 8));
  let rest = '';
  for (let i = 0; i < 10; i++) rest += String(Math.floor(rng() * 10));
  return first + rest;
}

/** Generate a deterministic random 15-digit Visa prefix (411...). */
export function randomVisaPrefix(rng: () => number): string {
  let s = '411';
  for (let i = 0; i < 12; i++) s += String(Math.floor(rng() * 10));
  return s;
}

/** Generate a random 12-digit number starting with 2-9 (not checksum-validated). */
export function random12Digits(rng: () => number): string {
  const first = String(2 + Math.floor(rng() * 8));
  let rest = '';
  for (let i = 0; i < 11; i++) rest += String(Math.floor(rng() * 10));
  return first + rest;
}
