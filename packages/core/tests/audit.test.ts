import { describe, expect, it } from 'vitest';
import { redact, toCsv, toJson } from '../src/index.js';
import { makeFakeAadhaar, makeFakeCard } from './helpers.js';

describe('audit log', () => {
  it('builds exact audit record shape and never leaks raw PII in JSON or CSV', async () => {
    const aadhaar = makeFakeAadhaar('23456789012');
    const card = makeFakeCard('411111111111111');
    const email = 'alice.privacy@example.org';
    const pan = 'ABCPE1234F';
    const secret = 'AKIAIOSFODNN7EXAMPLE';

    const rawValues = [aadhaar, card, email, pan, secret];
    const input = `Aadhaar ${aadhaar}, Card ${card}, Email ${email}, PAN ${pan}, Key ${secret}`;

    const result = await redact(input, { maskStyle: 'partial', mode: 'balanced', source: 'text' });
    const { audit } = result;

    expect(audit.id).toMatch(/^[0-9a-f-]{36}$/i);
    expect(() => new Date(audit.timestamp).toISOString()).not.toThrow();
    expect(audit.source).toBe('text');
    expect(audit.mode).toBe('balanced');
    expect(audit.networkCallsMade).toBe(0);
    expect(audit.durationMs).toBeGreaterThanOrEqual(0);
    expect(audit.summary.AADHAAR).toBe(1);
    expect(audit.summary.CARD).toBe(1);
    expect(audit.summary.EMAIL).toBe(1);
    expect(audit.summary.PAN).toBe(1);
    expect(audit.summary.SECRET).toBe(1);

    for (const item of audit.items) {
      expect(item.hash).toMatch(/^[0-9a-f]{6}$/);
      expect(item.maskStyle).toBe('partial');
    }

    const json = toJson(audit);
    const csv = toCsv(audit);

    for (const raw of rawValues) {
      expect(json).not.toContain(raw);
      expect(csv).not.toContain(raw);
    }
  });
});
