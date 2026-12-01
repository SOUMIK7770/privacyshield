import type { Finding } from '../types.js';
import { hasHighEntropy } from '../validators/entropy.js';
import { matchAllGlobal } from './shared.js';

interface SecretPattern {
  regex: RegExp;
  validator: string;
  confidence: number;
}

const SECRET_PATTERNS: readonly SecretPattern[] = [
  {
    regex: /\bAKIA[0-9A-Z]{16}\b/g,
    validator: 'aws-access-key',
    confidence: 0.98,
  },
  {
    regex: /\b(?:ghp_[A-Za-z0-9_]{36,}|github_pat_[A-Za-z0-9_]{22,})\b/g,
    validator: 'github-token',
    confidence: 0.98,
  },
  {
    regex: /\bAIza[0-9A-Za-z_-]{35}\b/g,
    validator: 'google-api-key',
    confidence: 0.96,
  },
  {
    regex: /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/g,
    validator: 'slack-token',
    confidence: 0.96,
  },
  {
    regex: /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g,
    validator: 'jwt',
    confidence: 0.95,
  },
  {
    regex:
      /-----BEGIN (?:RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----[\s\S]{1,8192}?-----END (?:RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----/g,
    validator: 'pem-private-key',
    confidence: 0.99,
  },
];

const ASSIGNMENT_RE =
  /\b(?:password|passwd|pwd|secret|api_key|apikey|auth_token|access_token)\s*[:=]\s*(['"]?)([^\s'"]{4,128})\1/gi;

const HIGH_ENTROPY_TOKEN_RE = /(?<![A-Za-z0-9+/_=-])[A-Za-z0-9+/_=-]{20,128}(?![A-Za-z0-9+/_=-])/g;

function hasMixedCharClasses(token: string): boolean {
  let classes = 0;
  if (/[a-z]/.test(token)) classes++;
  if (/[A-Z]/.test(token)) classes++;
  if (/[0-9]/.test(token)) classes++;
  if (/[+/_=-]/.test(token)) classes++;
  return classes >= 3;
}

/**
 * Detects API keys, tokens, JWTs, PEM private keys, password assignments,
 * and high-entropy secrets.
 */
export function detectSecret(text: string): Finding[] {
  const findings: Finding[] = [];

  for (const pattern of SECRET_PATTERNS) {
    for (const match of matchAllGlobal(pattern.regex, text)) {
      findings.push({
        type: 'SECRET',
        start: match.index,
        end: match.index + match[0].length,
        confidence: pattern.confidence,
        validator: pattern.validator,
        severity: 'critical',
      });
    }
  }

  for (const match of matchAllGlobal(ASSIGNMENT_RE, text)) {
    const value = match[2];
    if (!value) {
      continue;
    }
    const valueOffset = match[0].lastIndexOf(value);
    const start = match.index + valueOffset;
    const end = start + value.length;

    findings.push({
      type: 'SECRET',
      start,
      end,
      confidence: 0.9,
      validator: 'credential-assignment',
      severity: 'critical',
    });
  }

  for (const match of matchAllGlobal(HIGH_ENTROPY_TOKEN_RE, text)) {
    const token = match[0];
    if (!hasMixedCharClasses(token) || !hasHighEntropy(token, 3.8, 20)) {
      continue;
    }

    findings.push({
      type: 'SECRET',
      start: match.index,
      end: match.index + token.length,
      confidence: 0.78,
      validator: 'shannon-entropy',
      severity: 'critical',
    });
  }

  return findings;
}
