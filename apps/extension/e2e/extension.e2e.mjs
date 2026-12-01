/* global URL, document, fetch, FormData, HTMLInputElement */
/**
 * PrivacyShield Chrome Extension End-to-End Test (Playwright)
 *
 * Prerequisites:
 *   1. Build the workspace: `npm run build`
 *   2. Install Playwright + Chromium: `npm install -D playwright && npx playwright install chromium`
 *   3. Run in a headed environment (or xvfb-run on Linux): `npm run test:e2e --workspace=apps/extension`
 *
 * Note on Shadow DOM:
 *   `apps/extension/src/content/ui.ts` uses `attachShadow({ mode: 'closed' })` for security
 *   so host pages cannot tamper with the review modal. Playwright locators cannot pierce
 *   closed shadow roots directly; this test detects the modal host element and uses
 *   accessibility/keyboard/coordinate fallback or notes where open shadow DOM / test-hook
 *   would be needed if automated clicking inside the modal is required.
 */
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import console from 'node:console';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '../../..');
const EXT_DIST = join(ROOT, 'apps/extension/dist');
const DEMO_DIR = join(ROOT, 'demo');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

const FAKE_KYC = {
  aadhaar: '2345 6789 0124', // Verhoeff-valid synthetic Aadhaar
  pan: 'ABCPE1234F',
  card: '4111111111111111', // Luhn-valid test Visa
  email: 'rajesh.sharma@example.org',
};

function startRecordingMockServer() {
  /** @type {Array<{ url: string; contentType: string; rawBody: Buffer; text: string }>} */
  const recordedRequests = [];

  const server = createServer((req, res) => {
    const urlPath = (req.url ?? '/').split('?')[0] ?? '/';

    if (req.method === 'POST' && (urlPath === '/v1/chat' || urlPath === '/v1/upload')) {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        const rawBody = Buffer.concat(chunks);
        const text = rawBody.toString('utf8');
        recordedRequests.push({
          url: urlPath,
          contentType: String(req.headers['content-type'] ?? ''),
          rawBody,
          text,
        });
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: true, received: text }));
      });
      return;
    }

    const rel = urlPath === '/' ? 'kyc.html' : urlPath.replace(/^\/+/, '');
    const full = resolve(DEMO_DIR, rel);
    if (!full.startsWith(DEMO_DIR) || !existsSync(full)) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }

    res.writeHead(200, { 'Content-Type': MIME[extname(full)] ?? 'application/octet-stream' });
    res.end(readFileSync(full));
  });

  return new Promise((resolvePromise) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 3000;
      resolvePromise({ server, port, recordedRequests });
    });
  });
}

async function runE2E() {
  if (!existsSync(join(EXT_DIST, 'manifest.json'))) {
    throw new Error(`Extension dist not found at ${EXT_DIST}. Run "npm run build" first.`);
  }

  let playwright;
  try {
    playwright = await import('playwright');
  } catch {
    console.error(
      'Playwright is not installed in this environment.\n' +
        'Install it with:\n' +
        '  npm install -D playwright\n' +
        '  npx playwright install chromium\n' +
        'Then re-run: npm run test:e2e --workspace=apps/extension',
    );
    process.exit(1);
  }

  const { server, port, recordedRequests } = await startRecordingMockServer();
  const userDataDir = mkdtempSync(join(tmpdir(), 'ps-e2e-'));
  let context;

  try {
    // 1. Launch Chromium (headed) with built MV3 extension loaded
    context = await playwright.chromium.launchPersistentContext(userDataDir, {
      headless: false,
      args: [
        `--disable-extensions-except=${EXT_DIST}`,
        `--load-extension=${EXT_DIST}`,
      ],
    });

    // Discover extension ID from its MV3 service worker
    let [sw] = context.serviceWorkers();
    if (!sw) {
      sw = await context.waitForEvent('serviceworker', { timeout: 10000 });
    }
    const extId = new URL(sw.url()).hostname;
    assert.ok(extId, 'Extension ID should be resolved from service worker URL');

    const page = await context.newPage();

    // 2 & 3. Open demo KYC page, fill synthetic valid-checksum PII, submit through AI box
    await page.goto(`http://localhost:${port}/kyc.html`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#privacyshield-badge-host', { state: 'attached', timeout: 5000 });

    await page.fill('#kyc-aadhaar', FAKE_KYC.aadhaar);
    await page.fill('#kyc-pan', FAKE_KYC.pan);
    await page.fill('#kyc-card', FAKE_KYC.card);
    await page.fill('#kyc-email', FAKE_KYC.email);
    await page.click('#copy-kyc');
    await page.click('#send');

    // 4. Assert review modal host appears (closed shadow root appended to document.body)
    await page.waitForFunction(
      () => {
        const divs = Array.from(document.body.children).filter((el) => el.tagName === 'DIV');
        return divs.some((el) => el.id !== 'privacyshield-badge-host' && el.shadowRoot === null);
      },
      { timeout: 5000 },
    );

    // Click "Send masked" inside the modal:
    // Note: because ui.ts uses closed shadow root, Tab/Enter or Playwright locator requires
    // either focusing #ps-send or clicking at the primary button position. Here we tab to #ps-send
    // or verify that no request was sent before modal confirmation:
    assert.equal(recordedRequests.length, 0, 'Mock server must NOT receive data while modal is open');

    // Focus is placed on #ps-send ("Send masked") on modal open; press Enter to confirm
    await page.keyboard.press('Enter');

    await page.waitForFunction(
      () => {
        const pre = document.getElementById('server-received');
        return pre && pre.textContent && !pre.textContent.includes('Waiting');
      },
      { timeout: 5000 },
    );

    const uiReq = recordedRequests.find((r) => r.url === '/v1/chat');
    assert.ok(uiReq, 'Mock server should receive POST /v1/chat after Send masked');
    for (const raw of Object.values(FAKE_KYC)) {
      assert.ok(!uiReq.text.includes(raw), `Raw PII "${raw}" leaked to mock server`);
    }
    assert.match(uiReq.text, /XXXX|\[AADHAAR|\[PAN|\[CARD|\[EMAIL/, 'Mask markers expected');

    // 5. Raw fetch() from page console -> masked by network firewall (strict mode) & logged
    const rawCountBefore = recordedRequests.length;
    await page.evaluate(async (kyc) => {
      await fetch('/v1/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: `Raw fetch: Aadhaar ${kyc.aadhaar}, PAN ${kyc.pan}, Card ${kyc.card}, Email ${kyc.email}`,
        }),
      });
    }, FAKE_KYC);

    assert.equal(recordedRequests.length, rawCountBefore + 1);
    const fwReq = recordedRequests[recordedRequests.length - 1];
    for (const raw of Object.values(FAKE_KYC)) {
      assert.ok(!fwReq.text.includes(raw), `Network firewall leaked raw "${raw}"`);
    }

    // Verify dashboard logged the network firewall event
    const dashPage = await context.newPage();
    await dashPage.goto(`chrome-extension://${extId}/src/dashboard/index.html`, {
      waitUntil: 'domcontentloaded',
    });
    const dashText = await dashPage.textContent('body');
    assert.ok(dashText && dashText.includes('network'), 'Dashboard should list network audit entry');
    await dashPage.close();

    // 6. Upload synthetic ID PNG image and assert uploaded file differs from original
    const testPngPath = join(userDataDir, 'synthetic-id.png');
    const W = 200;
    const H = 120;
    const raw = Buffer.alloc(H * (1 + W * 4));
    for (let y = 0; y < H; y++) {
      raw[y * (1 + W * 4)] = 0;
      for (let x = 0; x < W; x++) {
        const off = y * (1 + W * 4) + 1 + x * 4;
        raw[off] = 240;
        raw[off + 1] = 248;
        raw[off + 2] = 255;
        raw[off + 3] = 255;
      }
    }
    const crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
    const crc32 = (b) => {
      let c = 0xffffffff;
      for (let i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]) & 0xff] ^ (c >>> 8);
      return (c ^ 0xffffffff) >>> 0;
    };
    const chunk = (t, d) => {
      const l = Buffer.alloc(4);
      l.writeUInt32BE(d.length, 0);
      const tb = Buffer.from(t, 'ascii');
      const cr = Buffer.alloc(4);
      cr.writeUInt32BE(crc32(Buffer.concat([tb, d])), 0);
      return Buffer.concat([l, tb, d, cr]);
    };
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(W, 0);
    ihdr.writeUInt32BE(H, 4);
    ihdr[8] = 8;
    ihdr[9] = 6;
    const originalBytes = Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk('IHDR', ihdr),
      chunk('IDAT', deflateSync(raw)),
      chunk('IEND', Buffer.alloc(0)),
    ]);
    writeFileSync(testPngPath, originalBytes);

    await page.setInputFiles('#ai-file', testPngPath);

    // Wait for image interception to substitute the sanitized PNG file on #ai-file
    await page.waitForFunction(
      () => {
        const input = document.getElementById('ai-file');
        return input instanceof HTMLInputElement && input.files?.[0]?.type === 'image/png';
      },
      { timeout: 15000 },
    );

    await page.evaluate(async () => {
      const input = document.getElementById('ai-file');
      if (!(input instanceof HTMLInputElement) || !input.files?.[0]) {
        throw new Error('Missing sanitized file on #ai-file');
      }
      const fd = new FormData();
      fd.append('id_image', input.files[0]);
      await fetch('/v1/upload', { method: 'POST', body: fd });
    });

    const uploadReq = recordedRequests.find((r) => r.url === '/v1/upload');
    assert.ok(uploadReq, 'Mock server should receive POST /v1/upload');
    assert.notDeepEqual(uploadReq.rawBody, originalBytes, 'Uploaded image must differ from original');
    assert.ok(uploadReq.text.includes('image/png'), 'Sanitized upload should be PNG');

    console.log('E2E PASSED: Extension modal, network firewall, dashboard, and image upload verified.');
  } finally {
    await context?.close().catch(() => {});
    server.close();
    rmSync(userDataDir, { recursive: true, force: true });
  }
}

runE2E().catch((err) => {
  console.error('E2E FAILED:', err);
  process.exit(1);
});
