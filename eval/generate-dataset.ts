import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  computeGstinCheckChar,
  computeLuhnCheckDigit,
  computeVerhoeffCheckDigit,
  type EntityType,
} from '@privacyshield/core';

export interface LabeledSpan {
  type: EntityType;
  start: number;
  end: number;
}

export interface DatasetSample {
  id: number;
  category: string;
  text: string;
  spans: LabeledSpan[];
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randDigits(rng: () => number, len: number, firstMin = 0): string {
  let out = String(firstMin + Math.floor(rng() * (10 - firstMin)));
  for (let i = 1; i < len; i++) {
    out += String(Math.floor(rng() * 10));
  }
  return out;
}

function randLetters(rng: () => number, len: number): string {
  const alpha = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  let out = '';
  for (let i = 0; i < len; i++) {
    out += alpha[Math.floor(rng() * alpha.length)] ?? 'A';
  }
  return out;
}

export function generateDataset(count = 2200, seed = 42): DatasetSample[] {
  const rng = mulberry32(seed);
  const samples: DatasetSample[] = [];

  for (let i = 0; i < count; i++) {
    const kind = i % 11;
    let text = '';
    const spans: LabeledSpan[] = [];

    const pushSpan = (prefix: string, value: string, type: EntityType, suffix = '') => {
      const start = text.length + prefix.length;
      text += prefix + value + suffix;
      spans.push({ type, start, end: start + value.length });
    };

    if (kind === 0) {
      // Valid Aadhaar in KYC note
      const p11 = randDigits(rng, 11, 2);
      const aadhaar = `${p11}${computeVerhoeffCheckDigit(p11)}`;
      const formatted = i % 2 === 0 ? `${aadhaar.slice(0, 4)} ${aadhaar.slice(4, 8)} ${aadhaar.slice(8)}` : aadhaar;
      pushSpan('KYC Form - Aadhaar: ', formatted, 'AADHAAR', ' submitted.');
    } else if (kind === 1) {
      // Valid Luhn Card (Visa/MC)
      const p15 = (i % 2 === 0 ? '4' : '54') + randDigits(rng, i % 2 === 0 ? 14 : 13);
      const card = `${p15}${computeLuhnCheckDigit(p15)}`;
      pushSpan('Payment card ', card, 'CARD', ' charged.');
    } else if (kind === 2) {
      // Valid PAN + Email
      const holders = 'PCHFATBLJG';
      const holder = holders[Math.floor(rng() * holders.length)] ?? 'P';
      const pan = `${randLetters(rng, 3)}${holder}${randLetters(rng, 1)}${randDigits(rng, 4)}${randLetters(rng, 1)}`;
      pushSpan('Applicant PAN: ', pan, 'PAN', ', ');
      const email = `user${i}@example.org`;
      pushSpan('email ', email, 'EMAIL', '.');
    } else if (kind === 3) {
      // Valid GSTIN
      const holders = 'PCHFATBLJG';
      const holder = holders[Math.floor(rng() * holders.length)] ?? 'P';
      const pan = `${randLetters(rng, 3)}${holder}${randLetters(rng, 1)}${randDigits(rng, 4)}${randLetters(rng, 1)}`;
      const p14 = `27${pan}1Z`;
      const gstin = `${p14}${computeGstinCheckChar(p14)}`;
      pushSpan('GSTIN ', gstin, 'GSTIN', ' verified.');
    } else if (kind === 4) {
      // Phone + UPI + IFSC
      const phone = `+91 9${randDigits(rng, 9)}`;
      pushSpan('Call ', phone, 'PHONE', ' or ');
      const upi = `demo${i}@okhdfcbank`;
      pushSpan('pay ', upi, 'UPI', '.');
    } else if (kind === 5) {
      // Secrets (AWS / GitHub)
      const aws = `AKIA${randLetters(rng, 8)}${randDigits(rng, 8)}`;
      pushSpan('Deploy config key=', aws, 'SECRET', ' env=prod');
    } else if (kind === 6) {
      // Bank account + IFSC
      const acct = randDigits(rng, 12, 1);
      pushSpan('Credit to account ', acct, 'BANK_ACCOUNT', ' ');
      const ifsc = `${randLetters(rng, 4)}0${randDigits(rng, 6)}`;
      pushSpan('IFSC ', ifsc, 'IFSC', '');
    } else if (kind === 7) {
      // HARD NEGATIVE: Invalid-checksum 12-digit number (looks like Aadhaar but fails Verhoeff)
      const p11 = randDigits(rng, 11, 2);
      const badDigit = (computeVerhoeffCheckDigit(p11) + 1) % 10;
      text = `Order #${p11}${badDigit} dispatched at ${1700000000 + i}`;
    } else if (kind === 8) {
      // HARD NEGATIVE: Invalid-checksum 16-digit number (fails Luhn) + order ID
      const p15 = `4${randDigits(rng, 14)}`;
      const badDigit = (computeLuhnCheckDigit(p15) + 1) % 10;
      text = `Invoice tracking ref ${p15}${badDigit} version 2.4.1.0`;
    } else if (kind === 9) {
      // HARD NEGATIVE: Timestamps & version strings
      text = `Build v1.2.3.4 timestamp 1700000000123 ticket #9988776655`;
    } else {
      // HARD NEGATIVE: Clean natural language chat
      text = `Please summarize the quarterly revenue growth and product roadmap for Q${(i % 4) + 1}.`;
    }

    samples.push({ id: i + 1, category: `kind-${kind}`, text, spans });
  }

  return samples;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const __dirname = dirname(fileURLToPath(import.meta.url));
  const dataset = generateDataset(2200, 42);
  const outPath = resolve(__dirname, 'dataset.json');
  writeFileSync(outPath, JSON.stringify(dataset), 'utf8');
  console.log(`Generated ${dataset.length} samples -> ${outPath}`);
}
