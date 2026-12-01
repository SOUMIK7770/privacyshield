import { describe, expect, it } from 'vitest';
import { hashSaltedValue, redact, toCsv, toJson } from '../src/index.js';
import { makeFakeAadhaar, makeFakeCard } from './helpers.js';

describe('audit log — extended no-leak & shape', () => {
  it('serializes JSON and CSV with zero raw PII substrings', async () => {
    const aadhaar = makeFakeAadhaar('45678901231');
    const spacedAadhaar = `${aadhaar.slice(0, 4)} ${aadhaar.slice(4, 8)} ${aadhaar.slice(8)}`;
    const card = makeFakeCard('541234567890123');
    const email = 'secret.ceo@company.in';
    const pan = 'ABCPF0001G';
    const awsKey = 'AKIAIOSFODNN7EXAMPLE';

    const rawValues = [aadhaar, spacedAadhaar, card, email, pan, awsKey];
    const input = `Aadhaar ${spacedAadhaar}, Card ${card}, Email ${email}, PAN ${pan}, Key ${awsKey}`;

    const { audit } = await redact(input, {
      maskStyle: 'partial',
      mode: 'balanced',
      source: 'text',
    });

    const json = toJson(audit);
    const csv = toCsv(audit);

    for (const raw of rawValues) {
      expect(json).not.toContain(raw);
      expect(csv).not.toContain(raw);
    }

    expect(() => JSON.parse(json)).not.toThrow();
    const csvLines = csv.split('\n');
    expect(csvLines[0]).toBe(
      'id,timestamp,source,mode,type,start,end,confidence,validator,maskStyle,hash',
    );
    expect(csvLines.length).toBe(audit.items.length + 1);
  });

  it('produces consistent 6-char hex salted hashes within a session', async () => {
    const h1 = await hashSaltedValue('ABCPE1234F');
    const h2 = await hashSaltedValue('ABCPE1234F');
    const h3 = await hashSaltedValue('DIFFERENT1');
    expect(h1).toMatch(/^[0-9a-f]{6}$/);
    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
  });
});

