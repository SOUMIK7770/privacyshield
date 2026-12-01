// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_BLOB_PASSTHROUGH_HOSTS, isBlobPassthroughHost } from '../src/shared/aiDomains.js';
import { setupImageInterception } from '../src/content/imageIntercept.js';
import { getSiteConfig } from '../src/content/sites.js';

describe('image interception & binary upload passthrough', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('intercepts input[type=file] change, substitutes redacted PNG File, and re-dispatches once', async () => {
    const mockDataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const sendMessage = vi.fn().mockResolvedValue({
      ok: true,
      boxCount: 1,
      dataUrl: mockDataUrl,
    });
    vi.stubGlobal('chrome', { runtime: { sendMessage } });

    // Polyfill DataTransfer if jsdom lacks it
    if (typeof DataTransfer === 'undefined') {
      class MockDT {
        private list: File[] = [];
        items = { add: (f: File) => this.list.push(f) };
        get files() {
          return this.list as unknown as FileList;
        }
      }
      vi.stubGlobal('DataTransfer', MockDT);
    }

    const site = getSiteConfig('chatgpt.com')!;
    setupImageInterception(site, () => true);

    const input = document.createElement('input');
    input.type = 'file';
    document.body.appendChild(input);

    const receivedFiles: File[] = [];
    input.addEventListener('change', () => {
      if (input.files?.[0]) receivedFiles.push(input.files[0]);
    });

    const origFile = new File([new Uint8Array([1, 2, 3, 4])], 'id-card.jpg', {
      type: 'image/jpeg',
      lastModified: 1700000000000,
    });
    Object.defineProperty(input, 'files', {
      value: [origFile],
      writable: true,
      configurable: true,
    });

    input.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 30));

    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(receivedFiles).toHaveLength(1);
    expect(receivedFiles[0]!.name).toBe('id-card.jpg');
    expect(receivedFiles[0]!.type).toBe('image/png');
    expect(receivedFiles[0]!.size).toBeGreaterThan(0);
    expect(receivedFiles[0]!.lastModified).toBe(1700000000000);
  });

  it('passes non-image files through untouched without calling REDACT_IMAGE', async () => {
    const sendMessage = vi.fn();
    vi.stubGlobal('chrome', { runtime: { sendMessage } });

    const input = document.createElement('input');
    input.type = 'file';
    document.body.appendChild(input);

    const pdfFile = new File(['%PDF-1.4'], 'doc.pdf', { type: 'application/pdf' });
    Object.defineProperty(input, 'files', { value: [pdfFile], configurable: true });

    let pageSawChange = false;
    input.addEventListener('change', () => {
      pageSawChange = true;
    });

    input.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 10));

    expect(pageSawChange).toBe(true);
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('recognizes blob-storage passthrough hosts', () => {
    expect(
      isBlobPassthroughHost('https://files.oaiusercontent.com/file-123', DEFAULT_BLOB_PASSTHROUGH_HOSTS),
    ).toBe(true);
    expect(
      isBlobPassthroughHost('https://oai.blob.core.windows.net/uploads/abc', DEFAULT_BLOB_PASSTHROUGH_HOSTS),
    ).toBe(true);
    expect(
      isBlobPassthroughHost('https://chatgpt.com/backend-api/conversation', DEFAULT_BLOB_PASSTHROUGH_HOSTS),
    ).toBe(false);
  });
});
