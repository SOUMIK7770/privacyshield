import type { Finding } from '../types.js';
import { isValidLuhn } from '../validators/luhn.js';
import { stripSeparators } from '../validators/normalize.js';
import {
  clampConfidence,
  hasContextKeyword,
  looksLikeTimestampOrOrderId,
  matchAllGlobal,
} from './shared.js';

const CARD_RE = /(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)/g;
const CARD_CONTEXT = ['card', 'visa', 'mastercard', 'rupay', 'amex', 'diners', 'credit', 'debit', 'cvv'];

function matchCardIssuer(digits: string): string | null {
  const len = digits.length;

  // Visa: starts with 4, length 13, 16, or 19
  if (digits.startsWith('4') && (len === 13 || len === 16 || len === 19)) {
    return 'visa';
  }
  // Amex: 34 or 37, length 15
  if ((digits.startsWith('34') || digits.startsWith('37')) && len === 15) {
    return 'amex';
  }
  // Diners: 300-305, 36, 38, length 14
  if (len === 14 && (/^30[0-5]/.test(digits) || digits.startsWith('36') || digits.startsWith('38'))) {
    return 'diners';
  }
  // RuPay: 60, 6521-6522, 81, 82, 508, length 16
  if (
    len === 16 &&
    (digits.startsWith('60') ||
      digits.startsWith('6521') ||
      digits.startsWith('6522') ||
      digits.startsWith('81') ||
      digits.startsWith('82') ||
      digits.startsWith('508'))
  ) {
    return 'rupay';
  }
  // Mastercard: 51-55 or 2221-2720, length 16
  if (len === 16) {
    const two = Number(digits.slice(0, 2));
    const four = Number(digits.slice(0, 4));
    if ((two >= 51 && two <= 55) || (four >= 2221 && four <= 2720)) {
      return 'mastercard';
    }
  }

  return null;
}

/**
 * Detects payment card numbers (13-19 digits) using issuer prefix rules and Luhn checksum.
 */
export function detectCard(normalizedText: string): Finding[] {
  const findings: Finding[] = [];

  for (const match of matchAllGlobal(CARD_RE, normalizedText)) {
    const start = match.index;
    const end = start + match[0].length;
    const digits = stripSeparators(match[0]);

    if (digits.length < 13 || digits.length > 19) {
      continue;
    }

    const issuer = matchCardIssuer(digits);
    const luhnValid = isValidLuhn(digits);
    const hasContext = hasContextKeyword(normalizedText, start, end, CARD_CONTEXT);
    const orderOrTs = looksLikeTimestampOrOrderId(normalizedText, start, end, digits);

    let confidence = 0.25;
    if (issuer) {
      confidence += 0.15;
    }
    if (luhnValid) {
      confidence += 0.5;
    } else {
      // Failed Luhn must fall below default threshold unless strong context + issuer.
      confidence -= 0.3;
    }
    if (hasContext) {
      confidence += 0.1;
    }
    if (orderOrTs && !luhnValid) {
      confidence -= 0.2;
    }

    findings.push({
      type: 'CARD',
      start,
      end,
      confidence: clampConfidence(confidence),
      validator: luhnValid ? `luhn:${issuer ?? 'generic'}` : 'regex-only',
      severity: 'critical',
    });
  }

  return findings;
}
