export interface CryptoLike {
  getRandomValues<T extends ArrayBufferView>(array: T): T;
  randomUUID(): string;
  subtle: {
    digest(algorithm: string, data: Uint8Array): Promise<ArrayBuffer>;
    importKey(
      format: 'raw',
      keyData: Uint8Array,
      algorithm: string | { name: string },
      extractable: boolean,
      keyUsages: string[],
    ): Promise<unknown>;
    deriveKey(
      algorithm: { name: string; salt: Uint8Array; iterations: number; hash: string },
      baseKey: unknown,
      derivedKeyType: { name: string; length: number },
      extractable: boolean,
      keyUsages: string[],
    ): Promise<unknown>;
    encrypt(
      algorithm: { name: string; iv: Uint8Array },
      key: unknown,
      data: Uint8Array,
    ): Promise<ArrayBuffer>;
    decrypt(
      algorithm: { name: string; iv: Uint8Array },
      key: unknown,
      data: Uint8Array,
    ): Promise<ArrayBuffer>;
  };
}

interface TextEncoderLike {
  encode(input?: string): Uint8Array;
}

interface TextDecoderLike {
  decode(input?: ArrayBuffer | Uint8Array): string;
}

interface PerformanceLike {
  now(): number;
}

const g = globalThis as unknown as {
  crypto?: CryptoLike;
  TextEncoder?: new () => TextEncoderLike;
  TextDecoder?: new () => TextDecoderLike;
  performance?: PerformanceLike;
};

export function getWebCrypto(): CryptoLike {
  if (!g.crypto) {
    throw new Error('Web Crypto API is not available in this runtime');
  }
  return g.crypto;
}

export function utf8Encode(input: string): Uint8Array {
  if (g.TextEncoder) {
    return new g.TextEncoder().encode(input);
  }
  const bytes: number[] = [];
  for (let i = 0; i < input.length; i++) {
    bytes.push(input.charCodeAt(i) & 0xff);
  }
  return new Uint8Array(bytes);
}

export function utf8Decode(bytes: Uint8Array): string {
  if (g.TextDecoder) {
    return new g.TextDecoder().decode(bytes);
  }
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += String.fromCharCode(bytes[i] ?? 0);
  }
  return out;
}

export function nowMs(): number {
  return g.performance ? g.performance.now() : Date.now();
}
