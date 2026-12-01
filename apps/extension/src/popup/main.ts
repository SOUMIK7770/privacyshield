import { version } from '@privacyshield/core';
import type {
  DiagnosticsResponse,
  ImageRedactResponse,
  SanitizePageResponse,
} from '../shared/messages.js';
import { loadSettings, saveSettings, type ModeSetting } from '../shared/settings.js';

const versionEl = document.getElementById('core-version');
if (versionEl) versionEl.textContent = `v${version}`;

const siteToggle = document.getElementById('site-toggle') as HTMLInputElement;
const siteLabel = document.getElementById('site-label') as HTMLSpanElement;
const modeSelect = document.getElementById('mode-select') as HTMLSelectElement;
const sanitizeBtn = document.getElementById('sanitize-page') as HTMLButtonElement;
const screenshotBtn = document.getElementById('redact-screenshot') as HTMLButtonElement;
const statusEl = document.getElementById('status-msg') as HTMLDivElement;
const optionsBtn = document.getElementById('open-options') as HTMLButtonElement;
const previewBox = document.getElementById('screenshot-preview') as HTMLDivElement;
const imgBefore = document.getElementById('img-before') as HTMLImageElement;
const imgAfter = document.getElementById('img-after') as HTMLImageElement;
const copyScreenshotBtn = document.getElementById('copy-screenshot') as HTMLButtonElement;
const downloadScreenshotBtn = document.getElementById('download-screenshot') as HTMLButtonElement;

let currentHost = '';
let activeTabId: number | undefined;
let lastRedactedDataUrl = '';

async function init(): Promise<void> {
  const settings = await loadSettings();
  modeSelect.value = settings.mode;

  const diagSection = document.getElementById('diag-section') as HTMLDivElement | null;
  const diagList = document.getElementById('diag-list') as HTMLDivElement | null;

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  activeTabId = tab?.id;
  if (tab?.url) {
    try {
      currentHost = new URL(tab.url).hostname.toLowerCase();
      siteLabel.textContent = `Enable on ${currentHost || 'site'}`;
      siteToggle.checked = !settings.disabledHosts.includes(currentHost);

      if (settings.diagnosticsEnabled && diagSection && diagList) {
        diagSection.style.display = 'block';
        const diagRes = (await chrome.runtime.sendMessage({
          type: 'GET_DIAGNOSTICS',
          site: currentHost,
        })) as DiagnosticsResponse;
        if (diagRes?.ok) {
          diagList.innerHTML = '';
          if (diagRes.events.length === 0) {
            diagList.textContent = 'No events recorded yet.';
          } else {
            for (const ev of [...diagRes.events].reverse()) {
              const row = document.createElement('div');
              row.style.marginBottom = '4px';
              row.textContent = `[${ev.layer}] len=${ev.textLength ?? '-'} findings=${ev.findingsCount ?? '-'} sel=${ev.selector ?? '-'} path=${ev.urlPath ?? '-'} ${ev.error ? `ERR:${ev.error}` : ''}`;
              diagList.appendChild(row);
            }
          }
        }
      }
    } catch {
      siteToggle.disabled = true;
    }
  }

  siteToggle.addEventListener('change', async () => {
    if (!currentHost) return;
    const latest = await loadSettings();
    const disabled = new Set(latest.disabledHosts);
    if (siteToggle.checked) {
      disabled.delete(currentHost);
    } else {
      disabled.add(currentHost);
    }
    await saveSettings({ ...latest, disabledHosts: [...disabled] });
  });

  modeSelect.addEventListener('change', async () => {
    const latest = await loadSettings();
    await saveSettings({ ...latest, mode: modeSelect.value as ModeSetting });
  });

  sanitizeBtn.addEventListener('click', async () => {
    if (!activeTabId) return;
    statusEl.textContent = 'Scanning page...';
    try {
      const res = (await chrome.tabs.sendMessage(activeTabId, {
        type: 'SANITIZE_PAGE',
      })) as SanitizePageResponse;
      if (!res.ok) {
        statusEl.textContent = res.error;
        return;
      }
      await navigator.clipboard.writeText(res.sanitized);
      statusEl.textContent = `Copied sanitized text (${res.count} items masked).`;
    } catch {
      statusEl.textContent = 'Page not supported or reload tab.';
    }
  });

  screenshotBtn.addEventListener('click', async () => {
    statusEl.textContent = 'Capturing & redacting tab...';
    try {
      const beforeUrl = await chrome.tabs.captureVisibleTab({ format: 'png' });
      const res = (await chrome.runtime.sendMessage({
        type: 'SCREENSHOT_TAB',
      })) as ImageRedactResponse;
      if (!res.ok) {
        statusEl.textContent = res.error;
        return;
      }
      lastRedactedDataUrl = res.dataUrl;
      imgBefore.src = beforeUrl;
      imgAfter.src = res.dataUrl;
      previewBox.classList.add('visible');
      statusEl.textContent = `Screenshot redacted (${res.boxCount} regions covered).`;
    } catch {
      statusEl.textContent = 'Screenshot capture failed.';
    }
  });

  copyScreenshotBtn.addEventListener('click', async () => {
    if (!lastRedactedDataUrl) return;
    const blob = await (await fetch(lastRedactedDataUrl)).blob();
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    statusEl.textContent = 'Redacted PNG copied to clipboard.';
  });

  downloadScreenshotBtn.addEventListener('click', () => {
    if (!lastRedactedDataUrl) return;
    const a = document.createElement('a');
    a.href = lastRedactedDataUrl;
    a.download = `privacyshield-redacted-${Date.now()}.png`;
    a.click();
  });

  document.getElementById('clear-vault')?.addEventListener('click', async () => {
    if (!activeTabId) return;
    try {
      await chrome.tabs.sendMessage(activeTabId, { type: 'CLEAR_VAULT' });
      statusEl.textContent = 'Session token vault cleared.';
    } catch {
      statusEl.textContent = 'No active tab vault to clear.';
    }
  });

  document.getElementById('open-dashboard')?.addEventListener('click', () => {
    chrome.tabs.create({ url: chrome.runtime.getURL('src/dashboard/index.html') });
  });

  optionsBtn.addEventListener('click', () => {
    chrome.runtime.openOptionsPage();
  });
}

void init();
