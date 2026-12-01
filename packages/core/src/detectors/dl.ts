import type { Finding } from '../types.js';
import { clampConfidence, hasContextKeyword, matchAllGlobal } from './shared.js';

const DL_RE = /\b[A-Z]{2}[- ]?\d{2}[- ]?(?:19|20)\d{2}[- ]?\d{7}\b/g;
const DL_CONTEXT = ['dl', 'driving', 'licence', 'license', 'rto', 'parivahan'];

/**
 * Detects Indian Driving Licence numbers when driving/RTO context is present.
 */
export function detectDl(text: string): Finding[] {
  const findings: Finding[] = [];

  for (const match of matchAllGlobal(DL_RE, text)) {
    const start = match.index;
    const end = start + match[0].length;
    const hasContext = hasContextKeyword(text, start, end, DL_CONTEXT);

    findings.push({
      type: 'DL',
      start,
      end,
      confidence: clampConfidence(hasContext ? 0.86 : 0.3),
      validator: hasContext ? 'dl-context' : 'regex-only',
      severity: 'medium',
    });
  }

  return findings;
}
