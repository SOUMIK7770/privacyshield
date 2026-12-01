import { describe, expect, it } from 'vitest';
import { InMemoryTokenVault, redact, scan } from '../src/index.js';
import { makeFakeAadhaar, makeFakeCard } from './helpers.js';

describe('engine, masking, and performance', () => {
  it('resolves overlaps by priority (card beats generic phone)', () => {
    const visa = makeFakeCard('411111111111111');
    const findings = scan(`Card ${visa}`);
    expect(findings.length).toBe(1);
    expect(findings[0]?.type).toBe('CARD');
  });

  it('supports full, partial, and deterministic token masking with InMemoryTokenVault', async () => {
    const aadhaar = makeFakeAadhaar('23456789012');
    const spacedAadhaar = `${aadhaar.slice(0, 4)} ${aadhaar.slice(4, 8)} ${aadhaar.slice(8, 12)}`;
    const text = `Aadhaar ${spacedAadhaar}, PAN ABCPE1234F, again ${spacedAadhaar}`;

    const full = await redact(text, { maskStyle: 'full', mode: 'fast' });
    expect(full.sanitized).toBe('Aadhaar [AADHAAR], PAN [PAN], again [AADHAAR]');
    expect(full.audit.mode).toBe('fast');
    expect(full.audit.networkCallsMade).toBe(0);

    const partial = await redact(text, { maskStyle: 'partial' });
    expect(partial.sanitized).toContain(`XXXX XXXX ${aadhaar.slice(-4)}`);
    expect(partial.sanitized).toContain('XXXXX****F');

    const vault = new InMemoryTokenVault();
    const tokenized = await redact(text, { maskStyle: 'token', vault });
    expect(tokenized.sanitized).toBe('Aadhaar [AADHAAR_1], PAN [PAN_1], again [AADHAAR_1]');
    expect(vault.resolve('[AADHAAR_1]')).toBe(spacedAadhaar);
    expect(vault.resolve('[PAN_1]')).toBe('ABCPE1234F');
  });

  it('respects enabledEntities and threshold options', () => {
    const text = 'Email test@example.com and IP 10.0.0.1';
    const noEmail = scan(text, { enabledEntities: { EMAIL: false } });
    expect(noEmail.some((f) => f.type === 'EMAIL')).toBe(false);
    expect(noEmail.some((f) => f.type === 'IP')).toBe(true);

    const highThreshold = scan(text, { threshold: 0.85 });
    expect(highThreshold.some((f) => f.type === 'IP')).toBe(false);
    expect(highThreshold.some((f) => f.type === 'EMAIL')).toBe(true);
  });

  it('scans 1 MB of mixed text in under 300 ms', () => {
    const aadhaar = makeFakeAadhaar('23456789012');
    const chunk = `User note: Aadhaar ${aadhaar}, PAN ABCPE1234F, email demo@example.org, key AKIAIOSFODNN7EXAMPLE, IP 10.0.0.1. `;
    const repeatCount = Math.ceil((1024 * 1024) / chunk.length);
    const bigText = chunk.repeat(repeatCount);

    const start = performance.now();
    const findings = scan(bigText);
    const elapsedMs = performance.now() - start;

    expect(findings.length).toBeGreaterThan(0);
    expect(elapsedMs).toBeLessThan(300);
  });
});
