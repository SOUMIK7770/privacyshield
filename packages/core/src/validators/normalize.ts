/**
 * Normalizes Unicode decimal digits (Devanagari, Arabic-Indic, Extended Arabic-Indic,
 * and Fullwidth) to ASCII '0'-'9' in a 1:1 character mapping so string indices
 * remain identical to the original text.
 */
export function normalizeUnicodeDigits(text: string): string {
  let out = '';
  let changed = false;

  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    let mapped = -1;

    if (code >= 0x0966 && code <= 0x096f) {
      // Devanagari digits ०-९
      mapped = code - 0x0966 + 48;
    } else if (code >= 0x0660 && code <= 0x0669) {
      // Arabic-Indic digits ٠-٩
      mapped = code - 0x0660 + 48;
    } else if (code >= 0x06f0 && code <= 0x06f9) {
      // Extended Arabic-Indic digits ۰-۹
      mapped = code - 0x06f0 + 48;
    } else if (code >= 0xff10 && code <= 0xff19) {
      // Fullwidth digits ０-９
      mapped = code - 0xff10 + 48;
    }

    if (mapped !== -1) {
      if (!changed) {
        out = text.slice(0, i);
        changed = true;
      }
      out += String.fromCharCode(mapped);
    } else if (changed) {
      out += text[i] ?? '';
    }
  }

  return changed ? out : text;
}

/**
 * Strips common group separators (spaces, hyphens, dots) from a matched token.
 */
export function stripSeparators(value: string): string {
  return value.replace(/[\s.-]/g, '');
}
