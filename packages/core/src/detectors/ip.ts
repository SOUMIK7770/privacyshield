import type { Finding } from '../types.js';
import { matchAllGlobal } from './shared.js';

const IPV4_RE =
  /\b(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}\b/g;

// Bounded IPv6 pattern to avoid catastrophic backtracking.
const IPV6_RE =
  /(?<![A-Fa-f0-9:])(?:[A-Fa-f0-9]{1,4}:){7}[A-Fa-f0-9]{1,4}(?![A-Fa-f0-9:])|(?<![A-Fa-f0-9:])(?:[A-Fa-f0-9]{1,4}:){1,6}:[A-Fa-f0-9]{1,4}(?![A-Fa-f0-9:])/g;

/**
 * Detects IPv4 and IPv6 addresses (low severity).
 */
export function detectIp(text: string): Finding[] {
  const findings: Finding[] = [];

  for (const match of matchAllGlobal(IPV4_RE, text)) {
    findings.push({
      type: 'IP',
      start: match.index,
      end: match.index + match[0].length,
      confidence: 0.7,
      validator: 'ipv4',
      severity: 'low',
    });
  }

  for (const match of matchAllGlobal(IPV6_RE, text)) {
    findings.push({
      type: 'IP',
      start: match.index,
      end: match.index + match[0].length,
      confidence: 0.7,
      validator: 'ipv6',
      severity: 'low',
    });
  }

  return findings;
}
