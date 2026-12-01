import type { Finding } from '../types.js';
import { stripSeparators } from '../validators/normalize.js';
import { isValidVerhoeff } from '../validators/verhoeff.js';
import {
  clampConfidence,
  hasContextKeyword,
  looksLikeTimestampOrOrderId,
  matchAllGlobal,
} from './shared.js';

const AADHAAR_RE = /(?<!\d)[2-9]\d{3}(?:[ .-]\d{4}){2}(?!\d)|(?<!\d)[2-9]\d{11}(?!\d)/g;
const AADHAAR_CONTEXT = ['aadhaar', 'aadhar', 'uidai', 'uid'];
const BANK_ONLY_CONTEXT = ['account', 'a/c', 'acct', 'ifsc'];

/**
 * Detects 12-digit Indian Aadhaar numbers (plain or 4-4-4 grouped) validated with Verhoeff.
 */
export function detectAadhaar(normalizedText: string): Finding[] {
  const findings: Finding[] = [];

  for (const match of matchAllGlobal(AADHAAR_RE, normalizedText)) {
    const start = match.index;
    const end = start + match[0].length;
    const digits = stripSeparators(match[0]);

    if (digits.length !== 12) {
      continue;
    }

    const verhoeffValid = isValidVerhoeff(digits);
    const hasContext = hasContextKeyword(normalizedText, start, end, AADHAAR_CONTEXT);
    const orderOrTs = looksLikeTimestampOrOrderId(normalizedText, start, end, digits);

    let confidence = 0.35;
    if (verhoeffValid) {
      confidence += 0.55;
    } else {
      // Failed checksum must stay below default threshold (0.5) even with context.
      confidence -= 0.25;
    }
    if (hasContext) {
      confidence += 0.1;
    } else if (hasContextKeyword(normalizedText, start, end, BANK_ONLY_CONTEXT)) {
      confidence -= 0.45;
    }
    if (orderOrTs && !verhoeffValid) {
      confidence -= 0.2;
    }

    findings.push({
      type: 'AADHAAR',
      start,
      end,
      confidence: clampConfidence(confidence),
      validator: verhoeffValid ? 'verhoeff' : 'regex-only',
      severity: 'high',
    });
  }

  return findings;
}
