import { getWebCrypto, utf8Decode, utf8Encode, type CryptoLike } from './runtime.js';
import type { EntityType, Finding, MaskStyle, TokenVault } from './types.js';
import { normalizeUnicodeDigits, stripSeparators } from './validators/normalize.js';

const TOKEN_PATTERN = /\[[A-Z_]+_\d+\]/g;

function toBase64(bytes: Uint8Array): string {
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += (bytes[i] ?? 0).toString(16).padStart(2, '0');
  }
  return hex;
}

function fromBase64(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

async function deriveAesKey(
  passphrase: string,
  salt: Uint8Array,
  cryptoObj: CryptoLike,
): Promise<unknown> {
  const baseKey = await cryptoObj.subtle.importKey(
    'raw',
    utf8Encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return cryptoObj.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 100_000, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

/**
 * In-memory token vault mapping deterministic per-run tokens (e.g. [AADHAAR_1])
 * back to their original values. Never persisted or logged.
 */
export class InMemoryTokenVault implements TokenVault {
  private readonly valueToToken = new Map<string, string>();
  private readonly tokenToValue = new Map<string, string>();
  private readonly counters = new Map<EntityType, number>();

  getOrCreateToken(type: EntityType, rawValue: string): string {
    const key = `${type}:${rawValue}`;
    const existing = this.valueToToken.get(key);
    if (existing) {
      return existing;
    }

    const nextCount = (this.counters.get(type) ?? 0) + 1;
    this.counters.set(type, nextCount);
    const token = `[${type}_${nextCount}]`;

    this.valueToToken.set(key, token);
    this.tokenToValue.set(token, rawValue);
    return token;
  }

  resolve(token: string): string | undefined {
    return this.tokenToValue.get(token);
  }

  clear(): void {
    this.valueToToken.clear();
    this.tokenToValue.clear();
    this.counters.clear();
  }

  size(): number {
    return this.tokenToValue.size;
  }

  /**
   * Replaces tokens like [PERSON_1] in `text` with their stored raw values.
   */
  rehydrateText(text: string): string {
    if (this.tokenToValue.size === 0) return text;
    return text.replace(TOKEN_PATTERN, (tok) => this.tokenToValue.get(tok) ?? tok);
  }

  /**
   * Exports the vault encrypted with AES-GCM (PBKDF2-SHA256) using a passphrase.
   */
  async exportEncrypted(
    passphrase: string,
    cryptoObj: CryptoLike = getWebCrypto(),
  ): Promise<string> {
    const salt = new Uint8Array(16);
    const iv = new Uint8Array(12);
    cryptoObj.getRandomValues(salt);
    cryptoObj.getRandomValues(iv);

    const key = await deriveAesKey(passphrase, salt, cryptoObj);
    const payload = JSON.stringify({
      entries: Array.from(this.tokenToValue.entries()),
      counters: Array.from(this.counters.entries()),
    });
    const cipherBuf = await cryptoObj.subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      utf8Encode(payload),
    );
    return JSON.stringify({
      v: 1,
      salt: toBase64(salt),
      iv: toBase64(iv),
      ct: toBase64(new Uint8Array(cipherBuf)),
    });
  }

  /**
   * Imports an AES-GCM encrypted vault payload back into memory.
   */
  async importEncrypted(
    serialized: string,
    passphrase: string,
    cryptoObj: CryptoLike = getWebCrypto(),
  ): Promise<void> {
    const parsed = JSON.parse(serialized) as { salt: string; iv: string; ct: string };
    const key = await deriveAesKey(passphrase, fromBase64(parsed.salt), cryptoObj);
    const plainBuf = await cryptoObj.subtle.decrypt(
      { name: 'AES-GCM', iv: fromBase64(parsed.iv) },
      key,
      fromBase64(parsed.ct),
    );
    const data = JSON.parse(utf8Decode(new Uint8Array(plainBuf))) as {
      entries: Array<[string, string]>;
      counters: Array<[EntityType, number]>;
    };

    this.clear();
    for (const [tok, val] of data.entries) {
      const type = tok.slice(1, tok.lastIndexOf('_')) as EntityType;
      this.tokenToValue.set(tok, val);
      this.valueToToken.set(`${type}:${val}`, tok);
    }
    for (const [type, count] of data.counters) {
      this.counters.set(type, count);
    }
  }
}

export { InMemoryTokenVault as Vault };

function partialMaskValue(rawValue: string, type: EntityType): string {
  const normalizedDigits = stripSeparators(normalizeUnicodeDigits(rawValue));

  switch (type) {
    case 'AADHAAR': {
      const last4 = normalizedDigits.slice(-4);
      return `XXXX XXXX ${last4}`;
    }
    case 'CARD': {
      const last4 = normalizedDigits.slice(-4);
      return `XXXX XXXX XXXX ${last4}`;
    }
    case 'PAN': {
      const lastChar = rawValue.slice(-1);
      return `XXXXX****${lastChar}`;
    }
    case 'PHONE': {
      const last4 = normalizedDigits.slice(-4);
      return `XXXXXX${last4}`;
    }
    case 'EMAIL': {
      const atIdx = rawValue.indexOf('@');
      if (atIdx > 0) {
        return `${rawValue[0] ?? '*'}***${rawValue.slice(atIdx)}`;
      }
      return '[EMAIL]';
    }
    case 'UPI': {
      const atIdx = rawValue.indexOf('@');
      if (atIdx > 0) {
        return `***${rawValue.slice(atIdx)}`;
      }
      return '[UPI]';
    }
    default: {
      if (rawValue.length <= 4) {
        return `[${type}]`;
      }
      return `${'*'.repeat(Math.min(8, rawValue.length - 4))}${rawValue.slice(-4)}`;
    }
  }
}

/**
 * Masks a single matched span using the requested MaskStyle.
 */
export function maskFinding(
  rawValue: string,
  finding: Finding,
  style: MaskStyle,
  vault?: TokenVault,
): string {
  if (style === 'full') {
    return `[${finding.type}]`;
  }
  if (style === 'partial') {
    return partialMaskValue(rawValue, finding.type);
  }
  const activeVault = vault ?? new InMemoryTokenVault();
  return activeVault.getOrCreateToken(finding.type, rawValue);
}

/**
 * Applies masking to non-overlapping sorted findings in `text`.
 */
export function applyMasking(
  text: string,
  findings: readonly Finding[],
  style: MaskStyle,
  vault?: TokenVault,
): string {
  if (findings.length === 0) {
    return text;
  }

  let result = '';
  let cursor = 0;

  for (const finding of findings) {
    if (finding.start < cursor) {
      continue;
    }
    result += text.slice(cursor, finding.start);
    const rawValue = text.slice(finding.start, finding.end);
    result += maskFinding(rawValue, finding, style, vault);
    cursor = finding.end;
  }

  result += text.slice(cursor);
  return result;
}
