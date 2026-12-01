const DEFAULT_CONTEXT_WINDOW = 40;

const ORDER_OR_TIMESTAMP_RE =
  /\b(?:order|invoice|inv|txn|tx|ref|ticket|tracking|shipment|timestamp|epoch|unix)\b|#/i;

/**
 * Checks if any context keyword appears within `window` characters before `start`
 * or after `end` in `text`.
 */
export function hasContextKeyword(
  text: string,
  start: number,
  end: number,
  keywords: readonly string[],
  window = DEFAULT_CONTEXT_WINDOW,
): boolean {
  const left = Math.max(0, start - window);
  const right = Math.min(text.length, end + window);
  const snippet = `${text.slice(left, start)} ${text.slice(end, right)}`.toLowerCase();

  for (const kw of keywords) {
    if (snippet.includes(kw)) {
      return true;
    }
  }
  return false;
}

/**
 * Heuristic check for numeric strings that are likely order IDs or timestamps.
 */
export function looksLikeTimestampOrOrderId(
  text: string,
  start: number,
  end: number,
  digits: string,
): boolean {
  const left = Math.max(0, start - 24);
  const right = Math.min(text.length, end + 12);
  const around = `${text.slice(left, start)} ${text.slice(end, right)}`;

  if (ORDER_OR_TIMESTAMP_RE.test(around)) {
    return true;
  }

  // Unix epoch in milliseconds (13 digits starting with 15-19) or seconds (10 digits starting with 15-19)
  if (
    (digits.length === 13 || digits.length === 10) &&
    (digits.startsWith('15') ||
      digits.startsWith('16') ||
      digits.startsWith('17') ||
      digits.startsWith('18') ||
      digits.startsWith('19'))
  ) {
    return true;
  }

  // YYYYMMDD... date-like prefix
  if (/^(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])/.test(digits)) {
    return true;
  }

  return false;
}

/**
 * Clamps a confidence score to [0, 1] rounded to 4 decimal places.
 */
export function clampConfidence(value: number): number {
  const clamped = Math.max(0, Math.min(1, value));
  return Math.round(clamped * 10000) / 10000;
}

/**
 * Resets a global RegExp's lastIndex and iterates all matches safely.
 */
export function matchAllGlobal(regex: RegExp, text: string): RegExpExecArray[] {
  regex.lastIndex = 0;
  const matches: RegExpExecArray[] = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    matches.push(match);
    if (match[0].length === 0) {
      regex.lastIndex++;
    }
  }
  return matches;
}
