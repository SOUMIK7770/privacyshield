import type { EntityType } from '@privacyshield/core';
import {
  DEFAULT_AI_DOMAINS,
  DEFAULT_BLOB_PASSTHROUGH_HOSTS,
  isBlobPassthroughHost,
  matchesAiDomain,
} from '../shared/aiDomains.js';
import type { FirewallMode } from '../shared/settings.js';
import { scanAndReplaceBody, type TextScanOutcome } from './bodyWalker.js';

const FAIL_OPEN_TIMEOUT_MS = 500;

let sessionNonce = '';
let aiDomains: string[] = [...DEFAULT_AI_DOMAINS];
let blobPassthroughHosts: string[] = [...DEFAULT_BLOB_PASSTHROUGH_HOSTS];
let firewallMode: FirewallMode = 'strict';
let reqSeq = 0;

function readNonce(): string {
  if (sessionNonce) return sessionNonce;
  const fromDom = document.documentElement?.dataset?.psNonce;
  if (fromDom) {
    sessionNonce = fromDom;
    delete document.documentElement.dataset.psNonce;
  }
  return sessionNonce;
}

// Listen for nonce-validated config updates from the isolated content script.
window.addEventListener('message', (event: MessageEvent) => {
  if (event.source !== window || !event.data || typeof event.data !== 'object') return;
  const nonce = readNonce();
  if (!nonce || event.data.nonce !== nonce) return;
  if (event.data.type === 'PS_FW_CONFIG') {
    if (Array.isArray(event.data.aiDomains)) aiDomains = event.data.aiDomains;
    if (Array.isArray(event.data.blobPassthroughHosts)) {
      blobPassthroughHosts = event.data.blobPassthroughHosts;
    }
    if (event.data.firewallMode) firewallMode = event.data.firewallMode;
  }
});

function postBridgeRequest<T>(type: string, payload: Record<string, unknown>): Promise<T> {
  const nonce = readNonce();
  if (!nonce) return Promise.reject(new Error('Missing PrivacyShield nonce'));
  const id = `fw_${++reqSeq}`;

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      window.removeEventListener('message', onMsg);
      reject(new Error('Firewall scan timeout (>500ms)'));
    }, FAIL_OPEN_TIMEOUT_MS);

    const onMsg = (event: MessageEvent) => {
      if (event.source !== window || !event.data || event.data.nonce !== nonce) return;
      if (event.data.type !== 'PS_FW_RES' || event.data.id !== id) return;
      clearTimeout(timer);
      window.removeEventListener('message', onMsg);
      if (event.data.error) {
        reject(new Error(String(event.data.error)));
      } else {
        resolve(event.data.result as T);
      }
    };

    window.addEventListener('message', onMsg);
    window.postMessage({ type, id, nonce, ...payload }, window.location.origin || '*');
  });
}

function sendAuditNotice(payload: {
  urlHost: string;
  urlPath?: string;
  bodyType?: string;
  actionTaken?: 'masked' | 'warned' | 'audited' | 'passed' | 'fail-open';
  transport: 'fetch' | 'xhr' | 'beacon' | 'websocket';
  summary: Partial<Record<EntityType, number>>;
  totalMasked: number;
  imagesRedacted: number;
  unmaskedSent: number;
  warning?: string;
  durationMs: number;
}): void {
  const nonce = readNonce();
  if (!nonce) return;
  window.postMessage(
    { type: 'PS_FW_AUDIT', nonce, payload: { ...payload, mode: firewallMode } },
    window.location.origin || '*',
  );
}

async function inspectBodyFailOpen(
  urlStr: string,
  transport: 'fetch' | 'xhr' | 'beacon' | 'websocket',
  rawBody: string | FormData | URLSearchParams,
): Promise<string | FormData | URLSearchParams> {
  const start = performance.now();
  let urlHost = 'unknown';
  let urlPath = '/';
  try {
    const u = new URL(urlStr, window.location.href);
    urlHost = u.hostname;
    urlPath = u.pathname;
  } catch {
    urlHost = 'unknown';
  }
  const bodyType =
    typeof rawBody === 'string'
      ? 'string/json'
      : rawBody instanceof FormData
        ? 'FormData'
        : 'URLSearchParams';

  try {
    const scanText = (text: string) =>
      postBridgeRequest<TextScanOutcome>('PS_FW_SCAN_TEXT', { text });
    const scanImg = (dataUrl: string) =>
      postBridgeRequest<{ dataUrl: string; count: number }>('PS_FW_SCAN_IMAGE', { dataUrl });

    const walked = await Promise.race([
      scanAndReplaceBody(rawBody, scanText, scanImg),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('500ms fail-open timeout')), FAIL_OPEN_TIMEOUT_MS),
      ),
    ]);

    const applyMask = firewallMode === 'strict' && walked.modified;
    const actionTaken = applyMask
      ? 'masked'
      : walked.modified
        ? firewallMode === 'warn'
          ? 'warned'
          : 'audited'
        : 'passed';
    sendAuditNotice({
      urlHost,
      urlPath,
      bodyType,
      actionTaken,
      transport,
      summary: walked.summary,
      totalMasked: applyMask ? walked.totalMasked : 0,
      imagesRedacted: applyMask ? walked.imagesRedacted : 0,
      unmaskedSent: !applyMask ? walked.totalMasked + walked.imagesRedacted : 0,
      durationMs: performance.now() - start,
    });

    return applyMask ? walked.body : rawBody;
  } catch (err) {
    sendAuditNotice({
      urlHost,
      urlPath,
      bodyType,
      actionTaken: 'fail-open',
      transport,
      summary: {},
      totalMasked: 0,
      imagesRedacted: 0,
      unmaskedSent: 0,
      warning: err instanceof Error ? err.message : 'Fail-open error',
      durationMs: performance.now() - start,
    });
    return rawBody;
  }
}

async function inspectBlobFailOpen(urlStr: string, blob: Blob): Promise<Blob> {
  try {
    if (blob.type.startsWith('image/')) {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ''));
        reader.onerror = () => reject(new Error('FileReader failed'));
        reader.readAsDataURL(blob);
      });
      const res = await Promise.race([
        postBridgeRequest<{ dataUrl: string; count: number }>('PS_FW_SCAN_IMAGE', { dataUrl }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('500ms fail-open timeout')), FAIL_OPEN_TIMEOUT_MS),
        ),
      ]);
      if (firewallMode === 'strict' && res.count > 0 && res.dataUrl) {
        const fetched = await origFetch(res.dataUrl);
        return await fetched.blob();
      }
      return blob;
    }

    if (
      !blob.type ||
      blob.type.startsWith('text/') ||
      blob.type.includes('json') ||
      blob.type.includes('x-www-form-urlencoded')
    ) {
      const text =
        typeof blob.text === 'function'
          ? await blob.text()
          : await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(String(reader.result ?? ''));
              reader.onerror = () => reject(new Error('FileReader text failed'));
              reader.readAsText(blob);
            });
      const masked = await inspectBodyFailOpen(urlStr, 'fetch', text);
      if (typeof masked === 'string' && masked !== text) {
        return new Blob([masked], { type: blob.type });
      }
    }
  } catch {
    // Fail open: return original blob
  }
  return blob;
}

// 1. Wrap window.fetch
const origFetch = window.fetch.bind(window);
window.fetch = async function patchedFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
  let urlPath = '/';
  try {
    urlPath = new URL(urlStr, window.location.href).pathname;
  } catch {
    urlPath = '/';
  }

  // Never alter PUT requests, blob-storage hosts, or /backend-api/files* metadata endpoints
  if (
    method === 'PUT' ||
    isBlobPassthroughHost(urlStr, blobPassthroughHosts, window.location.href) ||
    urlPath.startsWith('/backend-api/files') ||
    !matchesAiDomain(urlStr, aiDomains, window.location.href)
  ) {
    return origFetch(input, init);
  }

  const body = init?.body;
  // Never alter binary bodies (ArrayBuffer, TypedArray, or image/octet-stream Blob/File)
  if (
    body instanceof ArrayBuffer ||
    ArrayBuffer.isView(body) ||
    (body instanceof Blob &&
      (body.type.startsWith('image/') || body.type === 'application/octet-stream'))
  ) {
    return origFetch(input, init);
  }
  if (typeof ReadableStream !== 'undefined' && body instanceof ReadableStream) {
    let urlHost = 'unknown';
    let urlPath = '/';
    try {
      const u = new URL(urlStr, window.location.href);
      urlHost = u.hostname;
      urlPath = u.pathname;
    } catch {
      // ignore
    }
    sendAuditNotice({
      urlHost,
      urlPath,
      bodyType: 'ReadableStream',
      actionTaken: 'fail-open',
      transport: 'fetch',
      summary: {},
      totalMasked: 0,
      imagesRedacted: 0,
      unmaskedSent: 0,
      warning: 'ReadableStream body skipped (fail-open)',
      durationMs: 0,
    });
    return origFetch(input, init);
  }
  if (
    typeof body === 'string' ||
    body instanceof FormData ||
    body instanceof URLSearchParams
  ) {
    const nextBody = await inspectBodyFailOpen(urlStr, 'fetch', body);
    return origFetch(input, { ...init, body: nextBody });
  }

  if (body instanceof Blob) {
    const nextBlob = await inspectBlobFailOpen(urlStr, body);
    return origFetch(input, { ...init, body: nextBlob });
  }

  if (input instanceof Request && !init?.body && input.body) {
    try {
      const clone = input.clone();
      const text = await clone.text();
      const nextBody = await inspectBodyFailOpen(urlStr, 'fetch', text);
      if (typeof nextBody === 'string' && nextBody !== text) {
        return origFetch(new Request(input, { body: nextBody }), init);
      }
    } catch {
      // Fail open: proceed with original Request
    }
  }

  return origFetch(input, init);
};

// 2. Wrap XMLHttpRequest
const xhrUrls = new WeakMap<XMLHttpRequest, string>();
const origXhrOpen = XMLHttpRequest.prototype.open;
const origXhrSend = XMLHttpRequest.prototype.send;

XMLHttpRequest.prototype.open = function patchedOpen(
  method: string,
  url: string | URL,
  async?: boolean,
  username?: string | null,
  password?: string | null,
): void {
  xhrUrls.set(this, String(url));
  origXhrOpen.call(this, method, url, async ?? true, username ?? null, password ?? null);
};

XMLHttpRequest.prototype.send = function patchedSend(
  body?: Document | XMLHttpRequestBodyInit | null,
): void {
  const urlStr = xhrUrls.get(this) ?? '';
  if (
    matchesAiDomain(urlStr, aiDomains, window.location.href) &&
    (typeof body === 'string' || body instanceof FormData || body instanceof URLSearchParams)
  ) {
    void inspectBodyFailOpen(urlStr, 'xhr', body).then((nextBody) => {
      origXhrSend.call(this, nextBody);
    });
    return;
  }
  origXhrSend.call(this, body);
};

// 3. Wrap navigator.sendBeacon
if (typeof navigator.sendBeacon === 'function') {
  const origBeacon = navigator.sendBeacon.bind(navigator);
  navigator.sendBeacon = function patchedBeacon(
    url: string | URL,
    data?: BodyInit | null,
  ): boolean {
    const urlStr = String(url);
    if (
      matchesAiDomain(urlStr, aiDomains, window.location.href) &&
      (typeof data === 'string' || data instanceof FormData || data instanceof URLSearchParams)
    ) {
      // sendBeacon is synchronous; fire async audit & mask via fetch keepalive when strict
      void inspectBodyFailOpen(urlStr, 'beacon', data).then((nextBody) => {
        origBeacon(url, nextBody);
      });
      return true;
    }
    return origBeacon(url, data);
  };
}

// 4. Wrap WebSocket.prototype.send
const OrigWebSocket = window.WebSocket;
const origWsSend = OrigWebSocket.prototype.send;
OrigWebSocket.prototype.send = function patchedWsSend(
  data: string | ArrayBufferLike | Blob | ArrayBufferView,
): void {
  const urlStr = this.url ?? '';
  if (matchesAiDomain(urlStr, aiDomains, window.location.href) && typeof data === 'string') {
    void inspectBodyFailOpen(urlStr, 'websocket', data).then((nextBody) => {
      if (typeof nextBody === 'string') {
        origWsSend.call(this, nextBody);
      } else {
        origWsSend.call(this, data);
      }
    });
    return;
  }
  origWsSend.call(this, data);
};
