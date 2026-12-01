const GSTIN_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/**
 * Validates the 15th character (mod-36 Luhn-like check character) of an Indian GSTIN.
 * Why GSTIN checksum: Standard 15-char GSTINs encode a weighted mod-36 check character
 * over the first 14 characters to catch transcription errors.
 */
export function isValidGstinChecksum(gstin: string): boolean {
  if (gstin.length !== 15) {
    return false;
  }

  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const ch = gstin[i];
    if (!ch) {
      return false;
    }
    const codePoint = GSTIN_ALPHABET.indexOf(ch);
    if (codePoint === -1) {
      return false;
    }
    const factor = i % 2 === 0 ? 1 : 2;
    const product = codePoint * factor;
    const quotient = Math.floor(product / 36);
    const remainder = product % 36;
    sum += quotient + remainder;
  }

  const checkCode = (36 - (sum % 36)) % 36;
  return GSTIN_ALPHABET[checkCode] === gstin[14];
}

/**
 * Computes the GSTIN 15th check character for a 14-character prefix.
 */
export function computeGstinCheckChar(prefix14: string): string {
  if (prefix14.length !== 14) {
    throw new Error('GSTIN prefix must be 14 characters');
  }

  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const ch = prefix14[i];
    const codePoint = ch ? GSTIN_ALPHABET.indexOf(ch) : -1;
    if (codePoint === -1) {
      throw new Error('Invalid GSTIN character');
    }
    const factor = i % 2 === 0 ? 1 : 2;
    const product = codePoint * factor;
    sum += Math.floor(product / 36) + (product % 36);
  }

  const checkCode = (36 - (sum % 36)) % 36;
  return GSTIN_ALPHABET[checkCode] ?? '0';
}
