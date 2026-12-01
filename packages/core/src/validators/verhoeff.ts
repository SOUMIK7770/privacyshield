/**
 * Verhoeff checksum tables.
 * Why Verhoeff: UIDAI uses the Verhoeff dihedral-group (D5) algorithm for Aadhaar
 * numbers because, unlike simple weighted sums, it detects 100% of single-digit
 * errors and 100% of adjacent transposition errors.
 */
const D: readonly (readonly number[])[] = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
  [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
  [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
  [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
  [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
  [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
];

const P: readonly (readonly number[])[] = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
  [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
  [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
  [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
  [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
];

const INV: readonly number[] = [0, 4, 3, 2, 1, 5, 6, 7, 8, 9];

/**
 * Validates a digit string using the Verhoeff checksum.
 * Processes digits right-to-left; valid iff final state c === 0.
 */
export function isValidVerhoeff(digits: string): boolean {
  if (!/^\d+$/.test(digits)) {
    return false;
  }

  let c = 0;
  for (let i = 0; i < digits.length; i++) {
    const digit = digits.charCodeAt(digits.length - 1 - i) - 48;
    const permRow = P[i % 8];
    const dRow = D[c];
    if (!permRow || !dRow) {
      return false;
    }
    const permuted = permRow[digit];
    if (permuted === undefined) {
      return false;
    }
    const next = dRow[permuted];
    if (next === undefined) {
      return false;
    }
    c = next;
  }

  return c === 0;
}

/**
 * Computes the Verhoeff check digit to append to a payload digit string.
 */
export function computeVerhoeffCheckDigit(payloadDigits: string): number {
  if (!/^\d+$/.test(payloadDigits)) {
    throw new Error('Payload must contain only ASCII digits');
  }

  let c = 0;
  // Payload sits at positions 1..n when check digit is at position 0 (rightmost).
  for (let i = 0; i < payloadDigits.length; i++) {
    const digit = payloadDigits.charCodeAt(payloadDigits.length - 1 - i) - 48;
    const permRow = P[(i + 1) % 8];
    const dRow = D[c];
    if (!permRow || !dRow) {
      throw new Error('Verhoeff table lookup failed');
    }
    const permuted = permRow[digit];
    if (permuted === undefined) {
      throw new Error('Invalid digit');
    }
    const next = dRow[permuted];
    if (next === undefined) {
      throw new Error('Verhoeff table lookup failed');
    }
    c = next;
  }

  return INV[c] ?? 0;
}
