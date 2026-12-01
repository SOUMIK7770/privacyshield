import { getWebCrypto, utf8Encode, type CryptoLike } from './runtime.js';
import type { AuditItem, AuditRecord, AuditSource, EntityType, Finding, MaskStyle, Tier } from './types.js';

export interface AuditMeta {
  source: AuditSource;
  mode: Tier;
  maskStyle: MaskStyle;
  durationMs: number;
  rawText?: string;
  crypto?: CryptoLike;
}

let cachedSessionSalt: string | null = null;

function bytesToHex(bytes: Uint8Array): string {
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += (bytes[i] ?? 0).toString(16).padStart(2, '0');
  }
  return hex;
}

function getSessionSalt(cryptoObj: CryptoLike): string {
  if (!cachedSessionSalt) {
    const buf = new Uint8Array(16);
    cryptoObj.getRandomValues(buf);
    cachedSessionSalt = bytesToHex(buf);
  }
  return cachedSessionSalt;
}

/**
 * Computes the first 6 hex chars of SHA-256(sessionSalt + value) using Web Crypto.
 * Salt is random per session and kept strictly in memory.
 */
export async function hashSaltedValue(
  value: string,
  cryptoObj: CryptoLike = getWebCrypto(),
): Promise<string> {
  const salt = getSessionSalt(cryptoObj);
  const data = utf8Encode(`${salt}:${value}`);
  const digest = await cryptoObj.subtle.digest('SHA-256', data);
  return bytesToHex(new Uint8Array(digest)).slice(0, 6);
}

/**
 * Builds a zero-PII audit record from findings and metadata.
 */
export async function buildAuditRecord(
  findings: readonly Finding[],
  meta: AuditMeta,
): Promise<AuditRecord> {
  const cryptoObj = meta.crypto ?? getWebCrypto();
  const summary: Partial<Record<EntityType, number>> = {};

  const items: AuditItem[] = await Promise.all(
    findings.map(async (f) => {
      summary[f.type] = (summary[f.type] ?? 0) + 1;
      const rawSlice =
        meta.rawText !== undefined
          ? meta.rawText.slice(f.start, f.end)
          : `${f.type}:${f.start}:${f.end}`;
      const hash = await hashSaltedValue(rawSlice, cryptoObj);

      return {
        type: f.type,
        start: f.start,
        end: f.end,
        confidence: f.confidence,
        validator: f.validator,
        maskStyle: meta.maskStyle,
        hash,
      };
    }),
  );

  return {
    id: cryptoObj.randomUUID(),
    timestamp: new Date().toISOString(),
    source: meta.source,
    mode: meta.mode,
    summary,
    items,
    durationMs: Math.max(0, Math.round(meta.durationMs)),
    networkCallsMade: 0,
  };
}

/**
 * Serializes an AuditRecord to formatted JSON.
 */
export function toJson(record: AuditRecord): string {
  return JSON.stringify(record, null, 2);
}

/**
 * Serializes an AuditRecord's items to CSV (metadata only, never raw PII).
 */
export function toCsv(record: AuditRecord): string {
  const header = 'id,timestamp,source,mode,type,start,end,confidence,validator,maskStyle,hash';
  if (record.items.length === 0) {
    return header;
  }

  const rows = record.items.map((item) =>
    [
      record.id,
      record.timestamp,
      record.source,
      record.mode,
      item.type,
      item.start,
      item.end,
      item.confidence,
      item.validator,
      item.maskStyle,
      item.hash,
    ].join(','),
  );

  return [header, ...rows].join('\n');
}
