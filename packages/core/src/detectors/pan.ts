import type { Finding } from '../types.js';
import { clampConfidence, hasContextKeyword, matchAllGlobal } from './shared.js';

// 4th char indicates holder type: P, C, H, F, A, T, B, L, J, G
const PAN_RE = /\b[A-Z]{3}[PCHFATBLJG][A-Z][0-9]{4}[A-Z]\b/g;
const PAN_CONTEXT = ['pan', 'permanent account', 'income tax', 'itd'];

/**
 * Detects Indian Permanent Account Number (PAN) identifiers.
 */
export function detectPan(text: string): Finding[] {
  const findings: Finding[] = [];

  for (const match of matchAllGlobal(PAN_RE, text)) {
    const start = match.index;
    const end = start + match[0].length;
    const hasContext = hasContextKeyword(text, start, end, PAN_CONTEXT);

    const confidence = clampConfidence(0.85 + (hasContext ? 0.12 : 0));

    findings.push({
      type: 'PAN',
      start,
      end,
      confidence,
      validator: 'pan-structure',
      severity: 'high',
    });
  }

  return findings;
}
