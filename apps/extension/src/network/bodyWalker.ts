import type { EntityType } from '@privacyshield/core';

export interface TextScanOutcome {
  sanitized: string;
  summary: Partial<Record<EntityType, number>>;
  count: number;
}

export type TextScannerFn = (text: string) => Promise<TextScanOutcome>;
export type ImageDataUrlScannerFn = (dataUrl: string) => Promise<{ dataUrl: string; count: number }>;

export interface BodyWalkResult {
  body: string | FormData | URLSearchParams;
  modified: boolean;
  totalMasked: number;
  imagesRedacted: number;
  summary: Partial<Record<EntityType, number>>;
}

function mergeSummary(
  target: Partial<Record<EntityType, number>>,
  src: Partial<Record<EntityType, number>>,
): void {
  for (const [k, v] of Object.entries(src)) {
    if (typeof v === 'number' && v > 0) {
      const key = k as EntityType;
      target[key] = (target[key] ?? 0) + v;
    }
  }
}

async function walkJsonValue(
  value: unknown,
  scanText: TextScannerFn,
  scanImageDataUrl: ImageDataUrlScannerFn | undefined,
  summary: Partial<Record<EntityType, number>>,
  counters: { totalMasked: number; imagesRedacted: number; modified: boolean },
): Promise<unknown> {
  if (typeof value === 'string') {
    if (value.startsWith('data:image/') && scanImageDataUrl) {
      const imgRes = await scanImageDataUrl(value);
      if (imgRes.count > 0) {
        counters.imagesRedacted += imgRes.count;
        counters.modified = true;
        return imgRes.dataUrl;
      }
      return value;
    }
    const res = await scanText(value);
    if (res.count > 0) {
      counters.totalMasked += res.count;
      counters.modified = true;
      mergeSummary(summary, res.summary);
      return res.sanitized;
    }
    return value;
  }

  if (Array.isArray(value)) {
    const out: unknown[] = [];
    for (const item of value) {
      out.push(await walkJsonValue(item, scanText, scanImageDataUrl, summary, counters));
    }
    return out;
  }

  if (value !== null && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      out[k] = await walkJsonValue(v, scanText, scanImageDataUrl, summary, counters);
    }
    return out;
  }

  return value;
}

/**
 * Recursively scans and masks string leaves in JSON, plain text strings,
 * FormData text fields, and URLSearchParams.
 */
export async function scanAndReplaceBody(
  body: string | FormData | URLSearchParams,
  scanText: TextScannerFn,
  scanImageDataUrl?: ImageDataUrlScannerFn,
): Promise<BodyWalkResult> {
  const summary: Partial<Record<EntityType, number>> = {};
  const counters = { totalMasked: 0, imagesRedacted: 0, modified: false };

  if (typeof body === 'string') {
    const trimmed = body.trim();
    if (
      (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
      (trimmed.startsWith('[') && trimmed.endsWith(']'))
    ) {
      try {
        const parsed = JSON.parse(body) as unknown;
        const walked = await walkJsonValue(parsed, scanText, scanImageDataUrl, summary, counters);
        return {
          body: counters.modified ? JSON.stringify(walked) : body,
          ...counters,
          summary,
        };
      } catch {
        // Fall through to plain string scan if not valid JSON.
      }
    }

    const res = await scanText(body);
    if (res.count > 0) {
      mergeSummary(summary, res.summary);
      return {
        body: res.sanitized,
        modified: true,
        totalMasked: res.count,
        imagesRedacted: 0,
        summary,
      };
    }
    return { body, modified: false, totalMasked: 0, imagesRedacted: 0, summary };
  }

  if (body instanceof URLSearchParams) {
    const next = new URLSearchParams();
    for (const [k, v] of body.entries()) {
      const res = await scanText(v);
      if (res.count > 0) {
        counters.modified = true;
        counters.totalMasked += res.count;
        mergeSummary(summary, res.summary);
        next.append(k, res.sanitized);
      } else {
        next.append(k, v);
      }
    }
    return { body: counters.modified ? next : body, ...counters, summary };
  }

  // FormData
  const nextForm = new FormData();
  for (const [k, v] of body.entries()) {
    if (typeof v === 'string') {
      const res = await scanText(v);
      if (res.count > 0) {
        counters.modified = true;
        counters.totalMasked += res.count;
        mergeSummary(summary, res.summary);
        nextForm.append(k, res.sanitized);
      } else {
        nextForm.append(k, v);
      }
    } else {
      nextForm.append(k, v);
    }
  }

  return { body: counters.modified ? nextForm : body, ...counters, summary };
}
