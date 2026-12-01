import type { Finding } from '../types.js';
import { matchAllGlobal } from './shared.js';

const EMAIL_RE =
  /(?<![A-Za-z0-9._%+-])[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+(?![A-Za-z0-9_%+-])/g;

/**
 * Detects email addresses using a pragmatic RFC-compatible pattern.
 */
export function detectEmail(text: string): Finding[] {
  const findings: Finding[] = [];

  for (const match of matchAllGlobal(EMAIL_RE, text)) {
    const start = match.index;
    const end = start + match[0].length;

    findings.push({
      type: 'EMAIL',
      start,
      end,
      confidence: 0.9,
      validator: 'rfc-email',
      severity: 'medium',
    });
  }

  return findings;
}
