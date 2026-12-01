// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../src/shared/settings.js';
import { setupFirewallBridge } from '../src/content/firewallBridge.js';

describe('extension safety checks', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    delete document.documentElement.dataset.psNonce;
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('rejects spoofed postMessage nonces and accepts only the session nonce', () => {
    const sendMessage = vi.fn();
    vi.stubGlobal('chrome', {
      runtime: { sendMessage },
    });

    setupFirewallBridge(() => DEFAULT_SETTINGS);
    const realNonce = document.documentElement.dataset.psNonce;
    expect(realNonce).toBeTruthy();

    // Spoofed page message with wrong nonce
    window.dispatchEvent(
      new MessageEvent('message', {
        source: window,
        data: { type: 'PS_FW_SCAN_TEXT', id: 'spoof-1', nonce: 'spoofed-nonce', text: 'PAN ABCPE1234F' },
      }),
    );
    expect(sendMessage).not.toHaveBeenCalled();

    // Valid nonce
    window.dispatchEvent(
      new MessageEvent('message', {
        source: window,
        data: { type: 'PS_FW_SCAN_TEXT', id: 'valid-1', nonce: realNonce, text: 'PAN ABCPE1234F' },
      }),
    );
    expect(sendMessage).toHaveBeenCalledTimes(1);
  });

  it('never fires page submit or duplicate scans during rapid Enter presses on a slow scan', async () => {
    const textarea = document.createElement('textarea');
    textarea.value = 'My PAN is ABCPE1234F';
    const sendBtn = document.createElement('button');
    sendBtn.type = 'submit';
    document.body.append(textarea, sendBtn);

    let resolveScan!: (res: unknown) => void;
    const scanCalls: unknown[] = [];
    const sendMessage = vi.fn((msg: { type: string }) => {
      if (msg.type === 'SCAN_TEXT') {
        scanCalls.push(msg);
        return new Promise((resolve) => {
          resolveScan = resolve;
        });
      }
      return Promise.resolve({ ok: true });
    });

    vi.stubGlobal('chrome', {
      runtime: {
        sendMessage,
        onMessage: { addListener: vi.fn() },
      },
      storage: {
        local: {
          get: vi.fn().mockResolvedValue({}),
          set: vi.fn().mockResolvedValue(undefined),
        },
        onChanged: { addListener: vi.fn() },
      },
    });

    const pageBubbleSubmit = vi.fn();
    textarea.addEventListener('keydown', pageBubbleSubmit);

    // Dynamically import content script (registers capture-phase listeners)
    await import('../src/content/index.js');
    // Let init() await loadSettings() settle
    await new Promise((r) => setTimeout(r, 10));

    // Rapidly press Enter 3 times while scan is pending
    for (let i = 0; i < 3; i++) {
      const ev = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
      textarea.dispatchEvent(ev);
      expect(ev.defaultPrevented).toBe(true);
    }

    // Bubble listener must never fire; only 1 scan started
    expect(pageBubbleSubmit).not.toHaveBeenCalled();
    expect(scanCalls.length).toBe(1);

    // Resolve scan cleanly
    resolveScan({ ok: true, findings: [] });
    await new Promise((r) => setTimeout(r, 10));
  });

  it('network fetch wrapper masks string, JSON, FormData, URLSearchParams, Blob, Request and fails open on error', async () => {
    const sentPayloads: Array<{ url: string; bodyText: string }> = [];

    const mockOrigFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      let bodyText = '';
      if (typeof init?.body === 'string') {
        bodyText = init.body;
      } else if (init?.body instanceof URLSearchParams) {
        bodyText = init.body.toString();
      } else if (init?.body instanceof FormData) {
        bodyText = String(init.body.get('prompt') ?? '');
      } else if (init?.body instanceof Blob) {
        const blob = init.body;
        bodyText =
          typeof blob.text === 'function'
            ? await blob.text()
            : await new Promise<string>((resolve, reject) => {
                const r = new FileReader();
                r.onload = () => resolve(String(r.result ?? ''));
                r.onerror = () => reject(new Error('FileReader failed'));
                r.readAsText(blob);
              });
      } else if (input instanceof Request) {
        bodyText = await input.text();
        expect(input.headers.get('Authorization')).toBe('Bearer test-token');
        expect(input.headers.get('OpenAI-Sentinel-Chat-Requirements-Token')).toBe('sentinel-xyz');
      }
      sentPayloads.push({ url, bodyText });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    vi.stubGlobal('fetch', mockOrigFetch);

    // Bridge responder in same window
    let failBridge = false;
    const nonce = 'test-nonce-123';
    document.documentElement.dataset.psNonce = nonce;
    window.addEventListener('message', (ev: MessageEvent) => {
      if (ev.data?.nonce !== nonce || ev.data?.type !== 'PS_FW_SCAN_TEXT') return;
      if (failBridge) {
        window.dispatchEvent(
          new MessageEvent('message', {
            source: window,
            data: { type: 'PS_FW_RES', id: ev.data.id, nonce, error: 'Simulated bridge failure' },
          }),
        );
        return;
      }
      const text = String(ev.data.text);
      const masked = text.replace(/ABCPE1234F/g, '[PAN]');
      window.dispatchEvent(
        new MessageEvent('message', {
          source: window,
          data: {
            type: 'PS_FW_RES',
            id: ev.data.id,
            nonce,
            result: {
              sanitized: masked,
              summary: masked !== text ? { PAN: 1 } : {},
              count: masked !== text ? 1 : 0,
            },
          },
        }),
      );
    });

    await import('../src/network/injected.js');

    const aiUrl = 'https://api.openai.com/v1/chat/completions';

    // 1. String & JSON
    await window.fetch(aiUrl, {
      method: 'POST',
      body: JSON.stringify({ prompt: 'PAN ABCPE1234F' }),
    });
    // 2. FormData
    const fd = new FormData();
    fd.append('prompt', 'PAN ABCPE1234F');
    await window.fetch(aiUrl, { method: 'POST', body: fd });
    // 3. URLSearchParams
    await window.fetch(aiUrl, {
      method: 'POST',
      body: new URLSearchParams({ prompt: 'PAN ABCPE1234F' }),
    });
    // 4. Blob
    await window.fetch(aiUrl, {
      method: 'POST',
      body: new Blob(['PAN ABCPE1234F'], { type: 'text/plain' }),
    });
    // 5. Request object (must preserve all headers like Authorization & OpenAI-Sentinel)
    await window.fetch(
      new Request(aiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer test-token',
          'OpenAI-Sentinel-Chat-Requirements-Token': 'sentinel-xyz',
        },
        body: 'PAN ABCPE1234F',
      }),
    );

    expect(sentPayloads).toHaveLength(5);
    for (const p of sentPayloads) {
      const decoded = decodeURIComponent(p.bodyText);
      expect(decoded).not.toContain('ABCPE1234F');
      expect(decoded).toContain('[PAN]');
    }

    // 6. Fail-open on bridge error
    failBridge = true;
    await window.fetch(aiUrl, { method: 'POST', body: 'FailOpen ABCPE1234F' });
    expect(sentPayloads).toHaveLength(6);
    expect(sentPayloads[5]?.bodyText).toBe('FailOpen ABCPE1234F');
  });
});
