import type { Finding } from '../types.js';
import { stripSeparators } from '../validators/normalize.js';
import {
  clampConfidence,
  hasContextKeyword,
  looksLikeTimestampOrOrderId,
  matchAllGlobal,
} from './shared.js';

// Matches Indian (+91 / 0 / 10-digit starting 6-9) and E.164 international numbers.
const PHONE_RE =
  /(?<!\d)(?:(?:\+91[\s.-]?|0)?[6-9]\d{4}[\s.-]?\d{5}|(?:\+[1-9]\d{0,2}[\s.-]?)?(?:\d[\s.-]?){7,14}\d)(?!\d)/g;

const PHONE_CONTEXT = ['phone', 'mobile', 'mob', 'tel', 'telephone', 'call', 'whatsapp', 'contact'];

/**
 * Detects Indian mobile/landline numbers and E.164 international phone numbers.
 */
export function detectPhone(normalizedText: string): Finding[] {
  const findings: Finding[] = [];

  for (const match of matchAllGlobal(PHONE_RE, normalizedText)) {
    const raw = match[0];
    const start = match.index;
    const end = start + raw.length;
    const digits = stripSeparators(raw).replace(/^\+/, '');

    const isIndian =
      /^(?:91)?[6-9]\d{9}$/.test(digits) || /^0[6-9]\d{9}$/.test(digits);
    const isE164 = raw.startsWith('+') && digits.length >= 8 && digits.length <= 15;

    if (!isIndian && !isE164) {
      continue;
    }

    const hasContext = hasContextKeyword(normalizedText, start, end, PHONE_CONTEXT);
    const orderOrTs = looksLikeTimestampOrOrderId(normalizedText, start, end, digits);

    let confidence = isIndian ? 0.72 : 0.65;
    if (raw.startsWith('+')) {
      confidence += 0.1;
    }
    if (hasContext) {
      confidence += 0.18;
    }
    if (orderOrTs) {
      confidence -= 0.4;
    }

    findings.push({
      type: 'PHONE',
      start,
      end,
      confidence: clampConfidence(confidence),
      validator: isIndian ? 'in-phone' : 'e164',
      severity: 'medium',
    });
  }

  return findings;
}
