import { hasContextKeyword, matchAllGlobal } from '../detectors/shared.js';
import type { Finding } from '../types.js';
import indianNames from './indianNames.json' with { type: 'json' };

export interface NerProvider {
  readonly name: string;
  detect(text: string): Promise<Finding[]>;
}

const FIRST_NAMES = new Set(indianNames.firstNames.map((n) => n.toLowerCase()));
const LAST_NAMES = new Set(indianNames.lastNames.map((n) => n.toLowerCase()));

const PIN_RE = /(?<!\d)[1-9]\d{5}(?!\d)/g;
const PIN_CONTEXT = ['pin', 'pincode', 'pin code', 'postal', 'zip'];

const HONORIFIC_RE =
  /\b(?:Mr|Mrs|Ms|Shri|Smt|Dr|Prof)\.?\s+([A-Z][a-z]{1,20}(?:\s+[A-Z][a-z]{1,20}){0,2})\b/g;

const LABELED_NAME_RE =
  /\b(?:Name|Full Name|Applicant|Customer)\s*[:-]\s*([A-Z][a-z]{1,20}(?:\s+[A-Z][a-z]{1,20}){0,2})\b/g;

const RELATION_NAME_RE =
  /\b(?:S\/o|D\/o|W\/o|C\/o)\s+([A-Z][a-z]{1,20}(?:\s+[A-Z][a-z]{1,20}){0,2})\b/g;

const CAP_WORD_RE = /\b[A-Z][a-z]{2,20}\b/g;

const ADDRESS_RE =
  /(?:^|[:,;\n]\s*)(?:(?:Flat|Plot|House\s*No\.?|H\.?\s*No\.?|Door\s*No\.?)\s*[A-Za-z0-9/-]+[^,\n]{0,60}|\d{1,4}[A-Za-z/-]*\s+[A-Za-z0-9\s.-]{2,40}?\b(?:Road|Rd|Street|St|Lane|Nagar|Colony|Vihar|Sector|Phase|Block|Layout|Enclave|Apartments?|Dist\.?|District|Taluka|Tehsil)\b[^.\n]{0,50})/gi;

export function detectPin(text: string): Finding[] {
  const findings: Finding[] = [];
  for (const match of matchAllGlobal(PIN_RE, text)) {
    const start = match.index;
    const end = start + match[0].length;
    if (!hasContextKeyword(text, start, end, PIN_CONTEXT)) continue;
    findings.push({
      type: 'PIN',
      start,
      end,
      confidence: 0.78,
      validator: 'gazetteer-pin',
      severity: 'low',
    });
  }
  return findings;
}

export function detectPerson(text: string): Finding[] {
  const findings: Finding[] = [];

  for (const regex of [HONORIFIC_RE, LABELED_NAME_RE, RELATION_NAME_RE]) {
    for (const match of matchAllGlobal(regex, text)) {
      const captured = match[1];
      if (!captured) continue;
      const offset = match[0].lastIndexOf(captured);
      const start = match.index + offset;
      findings.push({
        type: 'PERSON',
        start,
        end: start + captured.length,
        confidence: 0.76,
        validator: 'gazetteer-person-pattern',
        severity: 'medium',
      });
    }
  }

  const capWords = matchAllGlobal(CAP_WORD_RE, text);
  for (let i = 0; i < capWords.length - 1; i++) {
    const w1 = capWords[i];
    const w2 = capWords[i + 1];
    if (!w1 || !w2) continue;
    const between = text.slice(w1.index + w1[0].length, w2.index);
    if (!/^\s+$/.test(between)) continue;

    const first = w1[0].toLowerCase();
    const last = w2[0].toLowerCase();
    if (!FIRST_NAMES.has(first) && !LAST_NAMES.has(last)) continue;

    findings.push({
      type: 'PERSON',
      start: w1.index,
      end: w2.index + w2[0].length,
      confidence: FIRST_NAMES.has(first) && LAST_NAMES.has(last) ? 0.8 : 0.68,
      validator: 'gazetteer-indian-names',
      severity: 'medium',
    });
  }

  return findings;
}

export function detectAddress(text: string): Finding[] {
  const findings: Finding[] = [];
  for (const match of matchAllGlobal(ADDRESS_RE, text)) {
    const raw = match[0];
    const trimmed = raw.replace(/^[:,;\s]+/, '');
    if (trimmed.length < 8) continue;
    const start = match.index + (raw.length - trimmed.length);
    findings.push({
      type: 'ADDRESS',
      start,
      end: start + trimmed.length,
      confidence: 0.72,
      validator: 'gazetteer-address',
      severity: 'medium',
    });
  }
  return findings;
}

export function detectNerGazetteer(text: string): Finding[] {
  return [...detectPerson(text), ...detectAddress(text), ...detectPin(text)];
}

export class GazetteerNerProvider implements NerProvider {
  readonly name = 'gazetteer';
  async detect(text: string): Promise<Finding[]> {
    return detectNerGazetteer(text);
  }
}
