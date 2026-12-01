/**
 * Validates a digit string using the Luhn (mod-10) algorithm.
 * Why Luhn: Payment networks (Visa, Mastercard, RuPay, Amex, Diners) embed a
 * Luhn check digit to catch accidental mistyping and distinguish real PANs from
 * arbitrary numeric IDs.
 */
export function isValidLuhn(digits: string): boolean {
  if (!/^\d+$/.test(digits) || digits.length < 2) {
    return false;
  }

  let sum = 0;
  let shouldDouble = false;

  for (let i = digits.length - 1; i >= 0; i--) {
    let digit = digits.charCodeAt(i) - 48;
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) {
        digit -= 9;
      }
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }

  return sum % 10 === 0;
}

/**
 * Computes the Luhn check digit to append to a payload digit string.
 */
export function computeLuhnCheckDigit(payloadDigits: string): number {
  if (!/^\d+$/.test(payloadDigits)) {
    throw new Error('Payload must contain only ASCII digits');
  }

  let sum = 0;
  // Payload rightmost digit is at index 1 from the final check digit, so it is doubled.
  let shouldDouble = true;

  for (let i = payloadDigits.length - 1; i >= 0; i--) {
    let digit = payloadDigits.charCodeAt(i) - 48;
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) {
        digit -= 9;
      }
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }

  return (10 - (sum % 10)) % 10;
}
