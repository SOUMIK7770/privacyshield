import type { Finding } from '../types.js';
import { clampConfidence, hasContextKeyword, matchAllGlobal } from './shared.js';

const PASSPORT_RE = /\b[A-PR-WY][1-9]\d{6}[1-9]\b/g;
const PASSPORT_CONTEXT = ['passport', 'travel document', 'visa', 'republic of india'];

/**
 * Detects Indian passport numbers with surrounding context.
 */
export function detectPassport(text: string): Finding[] {
  const findings: Finding[] = [];

  for (const match of matchAllGlobal(PASSPORT_RE, text)) {
    const start = match.index;
    const end = start + match[0].length;
    const hasContext = hasContextKeyword(text, start, end, PASSPORT_CONTEXT);

    const confidence = clampConfidence(hasContext ? 0.88 : 0.3);

    findings.push({
      type: 'PASSPORT',
      start,
      end,
      confidence,
      validator: hasContext ? 'passport-context' : 'regex-only',
      severity: 'high',
    });
  }

  return findings;
}
