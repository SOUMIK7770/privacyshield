import { describe, expect, it } from 'vitest';
import {
  computeLuhnCheckDigit,
  computeVerhoeffCheckDigit,
  isValidLuhn,
  isValidVerhoeff,
  scan,
} from '../src/index.js';
import {
  makeFakeAadhaar,
  makeFakeCard,
  makeFakeGstin,
  random12Digits,
  randomAadhaarPrefix,
  randomVisaPrefix,
  seededRng,
} from './helpers.js';

function assertOffsetsMatchOriginal(text: string, threshold = 0.5): void {
  const findings = scan(text, { threshold });
  for (const f of findings) {
    const slice = text.slice(f.start, f.end);
    expect(slice.length).toBeGreaterThan(0);
    expect(slice).toBe(slice.trim());
  }
}

describe('Aadhaar detector', () => {
  it('detects plain, spaced, hyphenated, and Devanagari Unicode Aadhaar with exact original offsets', () => {
    const aadhaar = makeFakeAadhaar('23456789012');
    const spaced = `${aadhaar.slice(0, 4)} ${aadhaar.slice(4, 8)} ${aadhaar.slice(8)}`;
    const hyphen = `${aadhaar.slice(0, 4)}-${aadhaar.slice(4, 8)}-${aadhaar.slice(8)}`;
    const toDevanagari = (s: string) =>
      s.replace(/\d/g, (d) => String.fromCharCode(0x0966 + Number(d)));

    for (const variant of [aadhaar, spaced, hyphen, toDevanagari(spaced)]) {
      const text = `My Aadhaar: ${variant} is verified.`;
      const findings = scan(text, { threshold: 0.5 });
      const hit = findings.find((f) => f.type === 'AADHAAR');
      expect(hit).toBeDefined();
      expect(text.slice(hit!.start, hit!.end)).toBe(variant);
      expect(hit!.validator).toBe('verhoeff');
    }
  });

  it('rejects invalid Verhoeff checksum, 0/1 prefix, and 11/13-digit near-misses', () => {
    const aadhaar = makeFakeAadhaar('23456789012');
    const badChecksum = `${aadhaar.slice(0, 11)}${(Number(aadhaar[11]) + 1) % 10}`;
    expect(scan(`Aadhaar ${badChecksum}`).some((f) => f.type === 'AADHAAR')).toBe(false);
    expect(scan('ID 012345678901').some((f) => f.type === 'AADHAAR')).toBe(false);
    expect(scan('ID 112345678901').some((f) => f.type === 'AADHAAR')).toBe(false);
    expect(scan(`ID ${aadhaar.slice(0, 11)}`).some((f) => f.type === 'AADHAAR')).toBe(false);
    expect(scan(`ID ${aadhaar}5`).some((f) => f.type === 'AADHAAR')).toBe(false);
  });

  it('validates generated Aadhaar numbers and rejects random 12-digit numbers ~90% of the time', () => {
    const rng = seededRng(0xdeadbeef);
    for (let i = 0; i < 30; i++) {
      const prefix = randomAadhaarPrefix(rng);
      const valid = `${prefix}${computeVerhoeffCheckDigit(prefix)}`;
      expect(isValidVerhoeff(valid)).toBe(true);
      expect(scan(`Aadhaar ${valid}`).some((f) => f.type === 'AADHAAR')).toBe(true);
    }

    let accepted = 0;
    const trials = 100;
    for (let i = 0; i < trials; i++) {
      const candidate = random12Digits(rng);
      if (scan(`ID ${candidate}`).some((f) => f.type === 'AADHAAR')) {
        accepted++;
      }
    }
    // Random 12-digit numbers only pass Verhoeff ~10% of the time
    expect(accepted).toBeLessThan(25);
  });
});

describe('Card detector', () => {
  it('detects generated Luhn-valid cards (plain and grouped) and rejects invalid/near-miss', () => {
    const rng = seededRng(42);
    for (let i = 0; i < 15; i++) {
      const prefix = randomVisaPrefix(rng);
      const check = computeLuhnCheckDigit(prefix);
      const card = `${prefix}${check}`;
      expect(isValidLuhn(card)).toBe(true);

      const text = `Card: ${card} expires 12/26`;
      const hit = scan(text).find((f) => f.type === 'CARD');
      expect(hit).toBeDefined();
      expect(text.slice(hit!.start, hit!.end)).toBe(card);

      const badCard = `${prefix}${(check + 1) % 10}`;
      expect(isValidLuhn(badCard)).toBe(false);
      expect(scan(`Card: ${badCard}`).some((f) => f.type === 'CARD')).toBe(false);
    }

    const grouped = '4111 1111 1111 1111';
    const textGrouped = `Pay with ${grouped} now`;
    const groupedHit = scan(textGrouped).find((f) => f.type === 'CARD');
    expect(groupedHit).toBeDefined();
    expect(textGrouped.slice(groupedHit!.start, groupedHit!.end)).toBe(grouped);

    const mc = makeFakeCard('541234567890123');
    const rupay = makeFakeCard('607412345678901');
    const amex = makeFakeCard('37123456789012');
    for (const c of [mc, rupay, amex]) {
      expect(scan(`Card ${c}`).some((f) => f.type === 'CARD')).toBe(true);
    }
    expect(scan('Order 170000000012345').some((f) => f.type === 'CARD')).toBe(false);
  });
});

describe('PAN, GSTIN, Email, Phone, UPI, IFSC, Bank, Passport, Voter, DL, DOB, Secret, IP', () => {
  it('PAN: valid 4th-char holder types, invalid 4th char, and boundary near-miss', () => {
    for (const ch of 'PCHFATBLJG') {
      const pan = `ABC${ch}E1234F`;
      const text = `PAN: ${pan}`;
      const hit = scan(text).find((f) => f.type === 'PAN');
      expect(hit).toBeDefined();
      expect(text.slice(hit!.start, hit!.end)).toBe(pan);
    }
    for (const ch of 'DEINQRSUVZ') {
      expect(scan(`PAN ABC${ch}E1234F`).some((f) => f.type === 'PAN')).toBe(false);
    }
    expect(scan('XABCPE1234FY').some((f) => f.type === 'PAN')).toBe(false);
  });

  it('GSTIN: valid checksum, invalid checksum, and offsets', () => {
    const gstin = makeFakeGstin('27ABCPE1234F1Z');
    const text = `GSTIN: ${gstin}`;
    const hit = scan(text).find((f) => f.type === 'GSTIN');
    expect(hit).toBeDefined();
    expect(text.slice(hit!.start, hit!.end)).toBe(gstin);

    const bad = `${gstin.slice(0, 14)}${gstin[14] === '5' ? '6' : '5'}`;
    expect(scan(`GSTIN ${bad}`).some((f) => f.type === 'GSTIN')).toBe(false);
  });

  it('Email, Phone, UPI, IFSC, Bank Account: format variants and near-misses', () => {
    const emailText = 'Email user.name+1@sub.example.org.';
    const emailHit = scan(emailText).find((f) => f.type === 'EMAIL');
    expect(emailHit).toBeDefined();
    expect(emailText.slice(emailHit!.start, emailHit!.end)).toBe('user.name+1@sub.example.org');
    expect(scan('Visit example.com').some((f) => f.type === 'EMAIL')).toBe(false);

    const phoneText = 'Call +91 98765 43210 now';
    const phoneHit = scan(phoneText).find((f) => f.type === 'PHONE');
    expect(phoneHit).toBeDefined();
    expect(phoneText.slice(phoneHit!.start, phoneHit!.end).replace(/\s/g, '')).toContain('9876543210');

    const upiText = 'Pay rahul.test@okhdfcbank.';
    const upiHit = scan(upiText).find((f) => f.type === 'UPI');
    expect(upiHit).toBeDefined();
    expect(upiText.slice(upiHit!.start, upiHit!.end)).toBe('rahul.test@okhdfcbank');

    const ifscText = 'IFSC: HDFC0001234';
    const ifscHit = scan(ifscText).find((f) => f.type === 'IFSC');
    expect(ifscHit).toBeDefined();
    expect(ifscText.slice(ifscHit!.start, ifscHit!.end)).toBe('HDFC0001234');
    expect(scan('Code HDFC1001234').some((f) => f.type === 'IFSC')).toBe(false);

    expect(scan('Account 123456789012').some((f) => f.type === 'BANK_ACCOUNT')).toBe(true);
    expect(scan('Ref 123456789012').some((f) => f.type === 'BANK_ACCOUNT')).toBe(false);
  });

  it('Passport, Voter ID, DL, DOB, IP: context gating and near-misses', () => {
    expect(scan('Passport No: K12345678').some((f) => f.type === 'PASSPORT')).toBe(true);
    expect(scan('Ref K12345678').some((f) => f.type === 'PASSPORT')).toBe(false);

    expect(scan('Voter EPIC ABC1234567').some((f) => f.type === 'VOTER_ID')).toBe(true);
    expect(scan('Token ABC1234567').some((f) => f.type === 'VOTER_ID')).toBe(false);

    expect(scan('Driving Licence MH12 2019 1234567').some((f) => f.type === 'DL')).toBe(true);
    expect(scan('DOB: 15/08/1995').some((f) => f.type === 'DOB')).toBe(true);
    expect(scan('Meeting on 15/08/2025').some((f) => f.type === 'DOB')).toBe(false);

    expect(scan('Server 192.168.1.42').some((f) => f.type === 'IP')).toBe(true);
    expect(scan('Server 999.999.1.42').some((f) => f.type === 'IP')).toBe(false);
  });

  it('Secrets: AWS, GitHub, Google, Slack, JWT, PEM, assignments, high entropy vs low entropy', () => {
    const secrets = [
      'AKIAIOSFODNN7EXAMPLE',
      'ghp_1234567890abcdefghijklmnopqrstuvwxyz',
      'github_pat_ABCDEFGHIJKLMNOPQRSTUVwx1234',
      'AIzaSyDummyKeyValueForTesting1234567890',
      'xoxb-1234567890-1234567890-abcdefghijklmnop',
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U',
      '-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQC\n-----END PRIVATE KEY-----',
      'password=MySuperSecret99!',
      'token: aB3kP9mQx2Rz7Lp4Nw8Yv6Tc',
    ];
    for (const s of secrets) {
      expect(scan(s).some((f) => f.type === 'SECRET')).toBe(true);
      assertOffsetsMatchOriginal(s);
    }
    expect(scan('key=aaaaaaaaaaaaaaaaaaaaa').some((f) => f.type === 'SECRET')).toBe(false);
  });
});

