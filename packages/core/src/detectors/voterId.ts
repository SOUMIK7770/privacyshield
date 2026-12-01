import type { Finding } from '../types.js';
import { clampConfidence, hasContextKeyword, matchAllGlobal } from './shared.js';

const VOTER_ID_RE = /\b[A-Z]{3}\d{7}\b/g;
const VOTER_CONTEXT = ['voter', 'epic', 'election', 'electoral', 'eci'];

/**
 * Detects Indian Voter ID (EPIC) numbers when electoral context is present.
 */
export function detectVoterId(text: string): Finding[] {
  const findings: Finding[] = [];

  for (const match of matchAllGlobal(VOTER_ID_RE, text)) {
    const start = match.index;
    const end = start + match[0].length;
    const hasContext = hasContextKeyword(text, start, end, VOTER_CONTEXT);

    findings.push({
      type: 'VOTER_ID',
      start,
      end,
      confidence: clampConfidence(hasContext ? 0.86 : 0.3),
      validator: hasContext ? 'epic-context' : 'regex-only',
      severity: 'medium',
    });
  }

  return findings;
}
