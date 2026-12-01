/**
 * Computes Shannon entropy (bits per character) of a string.
 * Why entropy: Randomly generated API keys and secrets have significantly higher
 * character-level entropy (~3.8+ bits/char) than natural language words or repeated
 * placeholder strings.
 */
export function shannonEntropy(input: string): number {
  if (input.length === 0) {
    return 0;
  }

  const counts = new Map<string, number>();
  for (let i = 0; i < input.length; i++) {
    const ch = input[i] ?? '';
    counts.set(ch, (counts.get(ch) ?? 0) + 1);
  }

  let entropy = 0;
  const len = input.length;
  for (const count of counts.values()) {
    const p = count / len;
    entropy -= p * Math.log2(p);
  }

  return entropy;
}

/**
 * Returns true if `input` meets minimum length and Shannon entropy thresholds.
 */
export function hasHighEntropy(
  input: string,
  minEntropy = 3.8,
  minLength = 20,
): boolean {
  if (input.length < minLength) {
    return false;
  }
  return shannonEntropy(input) >= minEntropy;
}
