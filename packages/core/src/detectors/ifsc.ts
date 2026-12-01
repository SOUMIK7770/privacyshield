import type { Finding } from '../types.js';
import { clampConfidence, hasContextKeyword, matchAllGlobal } from './shared.js';

const IFSC_RE = /\b[A-Z]{4}0[A-Z0-9]{6}\b/g;
const IFSC_CONTEXT = ['ifsc', 'bank', 'branch', 'neft', 'rtgs', 'imps', 'micr'];

/**
 * Detects Indian Financial System Code (IFSC) identifiers.
 */
export function detectIfsc(text: string): Finding[] {
  const findings: Finding[] = [];

  for (const match of matchAllGlobal(IFSC_RE, text)) {
    const start = match.index;
    const end = start + match[0].length;
    const hasContext = hasContextKeyword(text, start, end, IFSC_CONTEXT);

    findings.push({
      type: 'IFSC',
      start,
      end,
      confidence: clampConfidence(0.85 + (hasContext ? 0.12 : 0)),
      validator: 'ifsc-format',
      severity: 'medium',
    });
  }

  return findings;
}
