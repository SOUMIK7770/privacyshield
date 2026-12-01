import type { Finding } from '../types.js';
import { isValidGstinChecksum } from '../validators/gstin.js';
import { clampConfidence, hasContextKeyword, matchAllGlobal } from './shared.js';

const GSTIN_RE = /\b[0-3]\d[A-Z]{3}[PCHFATBLJG][A-Z]\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/g;
const GSTIN_CONTEXT = ['gst', 'gstin', 'tax', 'invoice'];

/**
 * Detects 15-character Indian GSTIN numbers with mod-36 checksum verification.
 */
export function detectGstin(text: string): Finding[] {
  const findings: Finding[] = [];

  for (const match of matchAllGlobal(GSTIN_RE, text)) {
    const start = match.index;
    const end = start + match[0].length;
    const checksumValid = isValidGstinChecksum(match[0]);
    const hasContext = hasContextKeyword(text, start, end, GSTIN_CONTEXT);

    let confidence = 0.45;
    if (checksumValid) {
      confidence += 0.45;
    } else {
      confidence -= 0.3;
    }
    if (hasContext) {
      confidence += 0.08;
    }

    findings.push({
      type: 'GSTIN',
      start,
      end,
      confidence: clampConfidence(confidence),
      validator: checksumValid ? 'gstin-mod36' : 'regex-only',
      severity: 'medium',
    });
  }

  return findings;
}
