import type { Finding } from '../types.js';
import {
  clampConfidence,
  looksLikeTimestampOrOrderId,
  matchAllGlobal,
} from './shared.js';

const BANK_ACCOUNT_RE = /(?<!\d)\d{9,18}(?!\d)/g;
const BANK_CONTEXT_RE = /\b(?:account|a\/c|acct|savings|current account|bank)\b/i;

/**
 * Detects 9-18 digit bank account numbers ONLY when a bank/account context keyword is nearby.
 */
export function detectBankAccount(normalizedText: string): Finding[] {
  const findings: Finding[] = [];

  for (const match of matchAllGlobal(BANK_ACCOUNT_RE, normalizedText)) {
    const start = match.index;
    const end = start + match[0].length;

    // Skip numbers immediately preceded by an international dialing code like +91
    const prefix = normalizedText.slice(Math.max(0, start - 5), start);
    if (/\+\d{1,3}[\s.-]?$/.test(prefix)) {
      continue;
    }

    const left = Math.max(0, start - 40);
    const right = Math.min(normalizedText.length, end + 40);
    const snippet = `${normalizedText.slice(left, start)} ${normalizedText.slice(end, right)}`;
    if (!BANK_CONTEXT_RE.test(snippet)) {
      continue;
    }

    const orderOrTs = looksLikeTimestampOrOrderId(normalizedText, start, end, match[0]);
    const confidence = clampConfidence(0.82 - (orderOrTs ? 0.45 : 0));

    findings.push({
      type: 'BANK_ACCOUNT',
      start,
      end,
      confidence,
      validator: 'context-digits',
      severity: 'high',
    });
  }

  return findings;
}
