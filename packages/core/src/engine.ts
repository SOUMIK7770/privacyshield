import { buildAuditRecord } from './audit.js';
import { nowMs } from './runtime.js';
import { detectAadhaar } from './detectors/aadhaar.js';
import { detectBankAccount } from './detectors/bankAccount.js';
import { detectCard } from './detectors/card.js';
import { detectDl } from './detectors/dl.js';
import { detectDob } from './detectors/dob.js';
import { detectEmail } from './detectors/email.js';
import { detectGstin } from './detectors/gstin.js';
import { detectIfsc } from './detectors/ifsc.js';
import { detectIp } from './detectors/ip.js';
import { detectPan } from './detectors/pan.js';
import { detectPassport } from './detectors/passport.js';
import { detectPhone } from './detectors/phone.js';
import { detectSecret } from './detectors/secret.js';
import { detectUpi } from './detectors/upi.js';
import { detectVoterId } from './detectors/voterId.js';
import { detectAddress, detectPerson, detectPin } from './ner/gazetteer.js';
import { applyMasking, InMemoryTokenVault } from './masking.js';
import type { EntityType, Finding, RedactOptions, RedactResult, ScanOptions } from './types.js';
import { normalizeUnicodeDigits } from './validators/normalize.js';

const DEFAULT_THRESHOLD = 0.5;

const ENTITY_PRIORITY: Record<EntityType, number> = {
  SECRET: 15,
  CARD: 14,
  AADHAAR: 13,
  PAN: 12,
  GSTIN: 11,
  PASSPORT: 10,
  BANK_ACCOUNT: 9,
  IFSC: 8,
  UPI: 7,
  EMAIL: 6,
  PHONE: 5,
  VOTER_ID: 4,
  DL: 3,
  DOB: 2,
  ADDRESS: 2,
  PERSON: 2,
  PIN: 1,
  IP: 1,
};

type DetectorFn = (text: string) => Finding[];

const DETECTORS: ReadonlyArray<{ type: EntityType; detect: DetectorFn }> = [
  { type: 'SECRET', detect: detectSecret },
  { type: 'CARD', detect: detectCard },
  { type: 'AADHAAR', detect: detectAadhaar },
  { type: 'PAN', detect: detectPan },
  { type: 'GSTIN', detect: detectGstin },
  { type: 'PASSPORT', detect: detectPassport },
  { type: 'BANK_ACCOUNT', detect: detectBankAccount },
  { type: 'IFSC', detect: detectIfsc },
  { type: 'UPI', detect: detectUpi },
  { type: 'EMAIL', detect: detectEmail },
  { type: 'PHONE', detect: detectPhone },
  { type: 'VOTER_ID', detect: detectVoterId },
  { type: 'DL', detect: detectDl },
  { type: 'DOB', detect: detectDob },
  { type: 'ADDRESS', detect: detectAddress },
  { type: 'PERSON', detect: detectPerson },
  { type: 'PIN', detect: detectPin },
  { type: 'IP', detect: detectIp },
];

function isEntityEnabled(type: EntityType, options?: ScanOptions): boolean {
  if (type === 'IP' && options?.includeIp === false) {
    return false;
  }
  const flag = options?.enabledEntities?.[type];
  return flag !== false;
}

const BUCKET_SIZE = 256;

function resolveOverlaps(findings: Finding[]): Finding[] {
  if (findings.length <= 1) {
    return findings;
  }

  // Sort by priority desc, then confidence desc, then span length desc, then start asc.
  const ranked = [...findings].sort((a, b) => {
    const prioDiff = ENTITY_PRIORITY[b.type] - ENTITY_PRIORITY[a.type];
    if (prioDiff !== 0) return prioDiff;
    const confDiff = b.confidence - a.confidence;
    if (confDiff !== 0) return confDiff;
    const lenDiff = b.end - b.start - (a.end - a.start);
    if (lenDiff !== 0) return lenDiff;
    return a.start - b.start;
  });

  const buckets = new Map<number, Finding[]>();
  const accepted: Finding[] = [];

  for (const candidate of ranked) {
    const firstBucket = Math.floor(candidate.start / BUCKET_SIZE);
    const lastBucket = Math.floor(Math.max(candidate.start, candidate.end - 1) / BUCKET_SIZE);

    let overlaps = false;
    for (let b = firstBucket; b <= lastBucket && !overlaps; b++) {
      const list = buckets.get(b);
      if (!list) continue;
      for (const existing of list) {
        if (candidate.start < existing.end && candidate.end > existing.start) {
          overlaps = true;
          break;
        }
      }
    }

    if (!overlaps) {
      accepted.push(candidate);
      for (let b = firstBucket; b <= lastBucket; b++) {
        let list = buckets.get(b);
        if (!list) {
          list = [];
          buckets.set(b, list);
        }
        list.push(candidate);
      }
    }
  }

  return accepted.sort((a, b) => a.start - b.start);
}

/**
 * Scans `text` on-device for PII and credentials, returning non-overlapping findings
 * sorted by start offset.
 */
export function scan(text: string, options?: ScanOptions): Finding[] {
  if (!text) {
    return [];
  }

  const threshold = options?.threshold ?? DEFAULT_THRESHOLD;
  const normalizedText = normalizeUnicodeDigits(text);
  const rawFindings: Finding[] = [];

  for (const { type, detect } of DETECTORS) {
    if (!isEntityEnabled(type, options)) {
      continue;
    }
    const hits = detect(normalizedText);
    for (const hit of hits) {
      if (hit.confidence >= threshold) {
        rawFindings.push(hit);
      }
    }
  }

  return resolveOverlaps(rawFindings);
}

/**
 * Scans `text` and returns the sanitized string, findings, zero-PII audit record,
 * and optional token vault.
 */
export async function redact(text: string, options?: RedactOptions): Promise<RedactResult> {
  const startMs = nowMs();
  const findings = scan(text, options);
  const maskStyle = options?.maskStyle ?? 'full';
  const mode = options?.mode ?? 'fast';
  const source = options?.source ?? 'text';
  const vault =
    maskStyle === 'token' ? (options?.vault ?? new InMemoryTokenVault()) : options?.vault;
  const sanitized = applyMasking(text, findings, maskStyle, vault);
  const durationMs = nowMs() - startMs;

  const audit = await buildAuditRecord(findings, {
    source,
    mode,
    maskStyle,
    durationMs,
    rawText: text,
  });

  if (vault) {
    return { sanitized, findings, audit, vault };
  }
  return { sanitized, findings, audit };
}
