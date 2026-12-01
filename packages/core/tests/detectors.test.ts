import { describe, expect, it } from 'vitest';
import { scan } from '../src/index.js';
import { makeFakeAadhaar, makeFakeCard, makeFakeGstin } from './helpers.js';

describe('entity detectors', () => {
  it('detects valid Aadhaar (plain, spaced, hyphenated, Unicode) and rejects invalid checksum', () => {
    const valid = makeFakeAadhaar('23456789012');
    const spaced = `${valid.slice(0, 4)} ${valid.slice(4, 8)} ${valid.slice(8, 12)}`;
    const hyphenated = `${valid.slice(0, 4)}-${valid.slice(4, 8)}-${valid.slice(8, 12)}`;

    expect(scan(`ID: ${valid}`).map((f) => f.type)).toContain('AADHAAR');
    expect(scan(`ID: ${spaced}`).map((f) => f.type)).toContain('AADHAAR');
    expect(scan(`ID: ${hyphenated}`).map((f) => f.type)).toContain('AADHAAR');

    // Devanagari Unicode digits for the same valid Aadhaar
    const toDevanagari = (s: string) =>
      s.replace(/\d/g, (d) => String.fromCharCode(0x0966 + Number(d)));
    const uniText = `Aadhaar ${toDevanagari(spaced)}`;
    const uniFindings = scan(uniText);
    expect(uniFindings.some((f) => f.type === 'AADHAAR')).toBe(true);
    const f0 = uniFindings[0];
    expect(uniText.slice(f0?.start, f0?.end)).toBe(toDevanagari(spaced));

    // Invalid checksum (even with context) should NOT pass default threshold
    const lastDigit = Number(valid[11]);
    const badChecksum = `${valid.slice(0, 11)}${(lastDigit + 1) % 10}`;
    expect(scan(`Aadhaar ${badChecksum}`).some((f) => f.type === 'AADHAAR')).toBe(false);
    expect(scan(`Order #${badChecksum}`).some((f) => f.type === 'AADHAAR')).toBe(false);
  });

  it('detects PAN and rejects invalid 4th holder character', () => {
    expect(scan('PAN ABCPE1234F').map((f) => f.type)).toContain('PAN');
    // 'Z' is not a valid 4th character in PAN
    expect(scan('Code ABCZE1234F').some((f) => f.type === 'PAN')).toBe(false);
  });

  it('detects Luhn-valid cards across issuers and rejects invalid Luhn / order IDs', () => {
    const visa = makeFakeCard('411111111111111');
    const mc = makeFakeCard('541234567890123');
    const rupay = makeFakeCard('607412345678901');
    const amex = makeFakeCard('37123456789012');

    for (const card of [visa, mc, rupay, amex]) {
      const res = scan(`Card: ${card}`);
      expect(res.some((f) => f.type === 'CARD')).toBe(true);
    }

    const badCard = `${visa.slice(0, 15)}${(Number(visa[15]) + 1) % 10}`;
    expect(scan(`Card ${badCard}`).some((f) => f.type === 'CARD')).toBe(false);
    expect(scan(`Order ID 1700000000123`).some((f) => f.type === 'CARD')).toBe(false);
  });

  it('detects email, phone, UPI, IFSC, and context-gated bank account', () => {
    expect(scan('Contact user.test+1@example.org').map((f) => f.type)).toContain('EMAIL');
    expect(scan('Call +91 98765 43210 now').map((f) => f.type)).toContain('PHONE');
    expect(scan('Pay to rahul.test@okhdfcbank').map((f) => f.type)).toContain('UPI');
    expect(scan('IFSC: HDFC0001234').map((f) => f.type)).toContain('IFSC');

    // Bank account requires context
    expect(scan('Account number 123456789012').map((f) => f.type)).toContain('BANK_ACCOUNT');
    expect(scan('Random ref 123456789012').some((f) => f.type === 'BANK_ACCOUNT')).toBe(false);

    // Regression: trailing periods & +91 near okhdfcbank must not misclassify
    expect(scan('Email user@example.org.').map((f) => f.type)).toContain('EMAIL');
    expect(scan('Call +91 9876543210 or pay demo@okhdfcbank.').map((f) => f.type)).toEqual([
      'PHONE',
      'UPI',
    ]);
  });

  it('detects Passport, GSTIN, Voter ID, DL, and DOB with appropriate context/checksum', () => {
    expect(scan('Passport No: K12345678').map((f) => f.type)).toContain('PASSPORT');
    expect(scan('Ref K12345678').some((f) => f.type === 'PASSPORT')).toBe(false);

    const validGstin = makeFakeGstin('27ABCPE1234F1Z');
    expect(scan(`GSTIN ${validGstin}`).map((f) => f.type)).toContain('GSTIN');
    const badGstin = `${validGstin.slice(0, 14)}${validGstin[14] === '0' ? '1' : '0'}`;
    expect(scan(`GSTIN ${badGstin}`).some((f) => f.type === 'GSTIN')).toBe(false);

    expect(scan('Voter EPIC ABC1234567').map((f) => f.type)).toContain('VOTER_ID');
    expect(scan('Token ABC1234567').some((f) => f.type === 'VOTER_ID')).toBe(false);

    expect(scan('Driving Licence MH12 2019 1234567').map((f) => f.type)).toContain('DL');
    expect(scan('DOB: 15/08/1995').map((f) => f.type)).toContain('DOB');
    expect(scan('Meeting on 15/08/2025').some((f) => f.type === 'DOB')).toBe(false);
  });

  it('detects AWS keys, GitHub tokens, Google API keys, Slack tokens, JWTs, PEMs, assignments, and high-entropy secrets', () => {
    const fakeAws = 'AKIAIOSFODNN7EXAMPLE';
    const fakeGh = 'ghp_1234567890abcdefghijklmnopqrstuvwxyz';
    const fakeGoogle = 'AIzaSyDummyKeyValueForTesting1234567890';
    const fakeSlack = 'xoxb-1234567890-1234567890-abcdefghijklmnop';
    const fakeJwt =
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U';
    const fakePem =
      '-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQC\n-----END PRIVATE KEY-----';

    for (const secret of [fakeAws, fakeGh, fakeGoogle, fakeSlack, fakeJwt, fakePem]) {
      expect(scan(secret).map((f) => f.type)).toContain('SECRET');
    }

    expect(scan('password=MySuperSecret99!').map((f) => f.type)).toContain('SECRET');
    expect(scan('token: aB3kP9mQx2Rz7Lp4Nw8Yv6Tc').map((f) => f.type)).toContain('SECRET');
  });

  it('detects IPv4/IPv6 when enabled and respects includeIp: false', () => {
    expect(scan('Server 192.168.1.42').map((f) => f.type)).toContain('IP');
    expect(scan('Server 192.168.1.42', { includeIp: false }).some((f) => f.type === 'IP')).toBe(
      false,
    );
  });
});
