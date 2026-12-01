import type { Finding } from '../types.js';
import { clampConfidence, hasContextKeyword, matchAllGlobal } from './shared.js';

const UPI_HANDLES = new Set([
  'okhdfcbank',
  'oksbi',
  'okicici',
  'okaxis',
  'ybl',
  'paytm',
  'upi',
  'ibl',
  'axl',
  'apl',
  'fbl',
  'sbi',
  'icici',
  'hdfcbank',
  'kotak',
  'indus',
  'barodampay',
  'waicici',
  'wahdfcbank',
  'wasbi',
  'waaxis',
  'airtel',
  'jio',
  'freecharge',
  'ikwik',
  'pingpay',
  'sliceaxis',
]);

const UPI_RE = /(?<![A-Za-z0-9._-])[A-Za-z0-9._-]{2,}@([A-Za-z0-9]{2,})(?![A-Za-z0-9-])/g;
const UPI_CONTEXT = ['upi', 'vpa', 'gpay', 'phonepe', 'paytm', 'bhim', 'payment'];

/**
 * Detects Indian UPI Virtual Payment Addresses (name@handle) against a known handle list.
 */
export function detectUpi(text: string): Finding[] {
  const findings: Finding[] = [];

  for (const match of matchAllGlobal(UPI_RE, text)) {
    const handle = (match[1] ?? '').toLowerCase();
    if (!UPI_HANDLES.has(handle)) {
      continue;
    }

    const start = match.index;
    const end = start + match[0].length;
    const hasContext = hasContextKeyword(text, start, end, UPI_CONTEXT);

    findings.push({
      type: 'UPI',
      start,
      end,
      confidence: clampConfidence(0.9 + (hasContext ? 0.08 : 0)),
      validator: 'upi-handle',
      severity: 'high',
    });
  }

  return findings;
}
