import type { Finding } from '../types.js';
import { hasContextKeyword, matchAllGlobal } from './shared.js';

const DOB_RE =
  /\b(?:\d{1,2}[/-]\d{1,2}[/-](?:19|20)\d{2}|(?:19|20)\d{2}[/-]\d{1,2}[/-]\d{1,2}|\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+(?:19|20)\d{2})\b/gi;
const DOB_CONTEXT = ['dob', 'd.o.b', 'date of birth', 'born', 'birth date', 'birthday'];

/**
 * Detects dates of birth ONLY when birth-related context is nearby.
 */
export function detectDob(text: string): Finding[] {
  const findings: Finding[] = [];

  for (const match of matchAllGlobal(DOB_RE, text)) {
    const start = match.index;
    const end = start + match[0].length;

    if (!hasContextKeyword(text, start, end, DOB_CONTEXT)) {
      continue;
    }

    findings.push({
      type: 'DOB',
      start,
      end,
      confidence: 0.85,
      validator: 'dob-context',
      severity: 'medium',
    });
  }

  return findings;
}
