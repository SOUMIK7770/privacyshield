import {
  detectTier,
  runMicroBenchmark,
  version,
  type AuditRecord,
  type Finding,
  type ImageRedactFill,
  type MaskStyle,
  type RedactResult,
  type Tier,
} from '@privacyshield/core';
import type { PwaImageResponse } from './workers/image.worker.js';
import type { TextWorkerResponse } from './workers/text.worker.js';

const versionEl = document.getElementById('core-version');
if (versionEl) versionEl.textContent = `v${version}`;

const tierSelect = document.getElementById('tier-select') as HTMLSelectElement;
const tierReason = document.getElementById('tier-reason') as HTMLSpanElement;
const lowEndWarn = document.getElementById('lowend-warn') as HTMLDivElement;

const tabTextBtn = document.getElementById('tab-text') as HTMLButtonElement;
const tabImageBtn = document.getElementById('tab-image') as HTMLButtonElement;
const panelText = document.getElementById('panel-text') as HTMLElement;
const panelImage = document.getElementById('panel-image') as HTMLElement;

const textInput = document.getElementById('text-input') as HTMLTextAreaElement;
const maskStyleSelect = document.getElementById('mask-style') as HTMLSelectElement;
const textHighlighted = document.getElementById('text-highlighted') as HTMLDivElement;
const textSanitized = document.getElementById('text-sanitized') as HTMLDivElement;
const copyTextBtn = document.getElementById('copy-text') as HTMLButtonElement;
const shareTextBtn = document.getElementById('share-text') as HTMLButtonElement;

const imageInput = document.getElementById('image-input') as HTMLInputElement;
const imageFillSelect = document.getElementById('image-fill') as HTMLSelectElement;
const imageProgress = document.getElementById('image-progress') as HTMLProgressElement;
const imageStatus = document.getElementById('image-status') as HTMLDivElement;
const compareWrap = document.getElementById('compare-wrap') as HTMLDivElement;
const imgBefore = document.getElementById('img-before') as HTMLImageElement;
const imgAfter = document.getElementById('img-after') as HTMLImageElement;
const imgBeforeOverlay = document.getElementById('img-before-overlay') as HTMLDivElement;
const compareSlider = document.getElementById('compare-slider') as HTMLInputElement;
const imageActions = document.getElementById('image-actions') as HTMLDivElement;
const downloadImgBtn = document.getElementById('download-img') as HTMLButtonElement;
const shareImgBtn = document.getElementById('share-img') as HTMLButtonElement;

const auditCountEl = document.getElementById('audit-count') as HTMLSpanElement;
const auditPreviewEl = document.getElementById('audit-preview') as HTMLPreElement;
const exportAuditBtn = document.getElementById('export-audit') as HTMLButtonElement;

let textWorker: Worker | null = null;
let imageWorker: Worker | null = null;
let idleTimer: ReturnType<typeof setTimeout> | null = null;

function resetIdleWorkers(): void {
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    textWorker?.terminate();
    imageWorker?.terminate();
    textWorker = null;
    imageWorker = null;
  }, 60_000);
}

function getTextWorker(): Worker {
  resetIdleWorkers();
  if (!textWorker) {
    textWorker = new Worker(new URL('./workers/text.worker.ts', import.meta.url), {
      type: 'module',
    });
  }
  return textWorker;
}

function getImageWorker(): Worker {
  resetIdleWorkers();
  if (!imageWorker) {
    imageWorker = new Worker(new URL('./workers/image.worker.ts', import.meta.url), {
      type: 'module',
    });
  }
  return imageWorker;
}

let detectedTier: Tier = 'fast';
let currentTier: Tier = 'fast';
let lastSanitizedText = '';
let lastRedactedBlob: Blob | null = null;
let seq = 0;
let debounceTimer: ReturnType<typeof setTimeout> | null = null;
const auditRecords: AuditRecord[] = [];

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function renderHighlighted(text: string, findings: readonly Finding[]): string {
  if (!text) return '<span style="color:#64748b">Findings will highlight here...</span>';
  let out = '';
  let cursor = 0;
  for (const f of findings) {
    if (f.start < cursor) continue;
    out += escapeHtml(text.slice(cursor, f.start));
    out += `<mark title="${f.type}">${escapeHtml(text.slice(f.start, f.end))}</mark>`;
    cursor = f.end;
  }
  out += escapeHtml(text.slice(cursor));
  return out;
}

function recordAudit(rec: AuditRecord): void {
  auditRecords.push(rec);
  auditCountEl.textContent = String(auditRecords.length);
  auditPreviewEl.textContent = JSON.stringify(rec.summary);
}

function runTextWorker(text: string): Promise<RedactResult> {
  const id = String(++seq);
  const w = getTextWorker();
  return new Promise((resolve, reject) => {
    const onMsg = (ev: MessageEvent<TextWorkerResponse>) => {
      if (ev.data.id !== id) return;
      w.removeEventListener('message', onMsg);
      if (ev.data.ok) resolve(ev.data.result);
      else reject(new Error(ev.data.error));
    };
    w.addEventListener('message', onMsg);
    w.postMessage({
      id,
      text,
      options: {
        maskStyle: maskStyleSelect.value as MaskStyle,
        mode: currentTier,
        source: 'text',
      },
    });
  });
}

async function handleTextScan(): Promise<void> {
  const raw = textInput.value;
  if (!raw.trim()) {
    lastSanitizedText = '';
    textHighlighted.innerHTML = renderHighlighted('', []);
    textSanitized.textContent = '';
    return;
  }
  const res = await runTextWorker(raw);
  lastSanitizedText = res.sanitized;
  textHighlighted.innerHTML = renderHighlighted(raw, res.findings);
  textSanitized.textContent = res.sanitized;
  if (res.findings.length > 0) recordAudit(res.audit);
}

async function handleImageFile(file: Blob): Promise<void> {
  const beforeUrl = URL.createObjectURL(file);
  imgBefore.src = beforeUrl;
  imageProgress.style.display = 'block';
  imageProgress.value = 0.05;
  imageStatus.textContent = 'Processing locally in Web Worker...';

  const id = String(++seq);
  const buffer = await file.arrayBuffer();

  const iw = getImageWorker();
  const res = await new Promise<{ buffer: ArrayBuffer; boxCount: number; auditJson: string }>(
    (resolve, reject) => {
      const onMsg = (ev: MessageEvent<PwaImageResponse>) => {
        if (ev.data.id !== id) return;
        if ('progress' in ev.data) {
          imageProgress.value = ev.data.progress.pct;
          imageStatus.textContent = `Stage: ${ev.data.progress.stage}...`;
          return;
        }
        iw.removeEventListener('message', onMsg);
        if (ev.data.ok) {
          resolve({
            buffer: ev.data.buffer,
            boxCount: ev.data.boxes.length,
            auditJson: ev.data.auditJson,
          });
        } else {
          reject(new Error(ev.data.error));
        }
      };
      iw.addEventListener('message', onMsg);
      iw.postMessage(
        {
          id,
          buffer,
          mimeType: file.type || 'image/png',
          tier: currentTier,
          fill: imageFillSelect.value as ImageRedactFill,
        },
        [buffer],
      );
    },
  );

  lastRedactedBlob = new Blob([res.buffer], { type: 'image/png' });
  imgAfter.src = URL.createObjectURL(lastRedactedBlob);
  compareWrap.style.display = 'block';
  compareSlider.style.display = 'block';
  imageActions.style.display = 'flex';
  imageProgress.style.display = 'none';
  imageStatus.textContent = `Done (${res.boxCount} regions covered).`;
  recordAudit(JSON.parse(res.auditJson) as AuditRecord);
}

function switchTab(tab: 'text' | 'image'): void {
  tabTextBtn.classList.toggle('active', tab === 'text');
  tabImageBtn.classList.toggle('active', tab === 'image');
  panelText.classList.toggle('active', tab === 'text');
  panelImage.classList.toggle('active', tab === 'image');
}

async function checkShareTarget(): Promise<void> {
  if (!window.location.search.includes('shared=1') || !('caches' in window)) return;
  const cache = await caches.open('privacyshield-share-v1');
  const mediaRes = await cache.match('/shared-media');
  if (mediaRes) {
    const blob = await mediaRes.blob();
    await cache.delete('/shared-media');
    switchTab('image');
    await handleImageFile(blob);
    return;
  }
  const textRes = await cache.match('/shared-text');
  if (textRes) {
    const txt = await textRes.text();
    await cache.delete('/shared-text');
    switchTab('text');
    textInput.value = txt;
    await handleTextScan();
  }
}

function init(): void {
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  const benchMs = runMicroBenchmark(40);
  const decision = detectTier(
    {
      hardwareConcurrency: navigator.hardwareConcurrency,
      hasWebGPU: 'gpu' in navigator,
      ...(nav.deviceMemory !== undefined ? { deviceMemory: nav.deviceMemory } : {}),
      ...(nav.connection?.saveData !== undefined ? { saveData: nav.connection.saveData } : {}),
    },
    benchMs,
  );
  detectedTier = decision.tier;
  currentTier = decision.tier;
  tierSelect.value = currentTier;
  tierReason.textContent = decision.reason;

  tierSelect.addEventListener('change', () => {
    currentTier = tierSelect.value as Tier;
    lowEndWarn.classList.toggle('visible', detectedTier === 'fast' && currentTier === 'deep');
  });

  tabTextBtn.addEventListener('click', () => switchTab('text'));
  tabImageBtn.addEventListener('click', () => switchTab('image'));

  textInput.addEventListener('input', () => {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => void handleTextScan(), 120);
  });
  maskStyleSelect.addEventListener('change', () => void handleTextScan());

  copyTextBtn.addEventListener('click', async () => {
    if (!lastSanitizedText) return;
    await navigator.clipboard.writeText(lastSanitizedText);
    copyTextBtn.textContent = 'Copied!';
    setTimeout(() => { copyTextBtn.textContent = 'Copy Sanitized'; }, 1200);
  });

  shareTextBtn.addEventListener('click', async () => {
    if (!lastSanitizedText || !navigator.share) return;
    await navigator.share({ text: lastSanitizedText });
  });

  imageInput.addEventListener('change', () => {
    const file = imageInput.files?.[0];
    if (file) void handleImageFile(file);
  });

  compareSlider.addEventListener('input', () => {
    imgBeforeOverlay.style.width = `${compareSlider.value}%`;
  });

  downloadImgBtn.addEventListener('click', () => {
    if (!lastRedactedBlob) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(lastRedactedBlob);
    a.download = `privacyshield-${Date.now()}.png`;
    a.click();
  });

  shareImgBtn.addEventListener('click', async () => {
    if (!lastRedactedBlob || !navigator.share) return;
    const file = new File([lastRedactedBlob], 'redacted.png', { type: 'image/png' });
    await navigator.share({ files: [file], title: 'Sanitized Image' });
  });

  exportAuditBtn.addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(auditRecords, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'privacyshield-pwa-audit.json';
    a.click();
  });

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    });
  }

  void checkShareTarget();
}

init();
