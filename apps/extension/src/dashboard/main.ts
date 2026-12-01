import { toCsv, toJson } from '@privacyshield/core';
import type { DashboardState, DashboardStateResponse } from '../shared/messages.js';
import { loadSettings, saveSettings, type FirewallMode } from '../shared/settings.js';

const fwModeSelect = document.getElementById('fw-mode') as HTMLSelectElement;
const proofCheckbox = document.getElementById('proof-mode') as HTMLInputElement;
const exportJsonBtn = document.getElementById('export-json') as HTMLButtonElement;
const exportCsvBtn = document.getElementById('export-csv') as HTMLButtonElement;
const clearBtn = document.getElementById('clear-log') as HTMLButtonElement;

const kpiMasked = document.getElementById('kpi-masked') as HTMLDivElement;
const kpiImages = document.getElementById('kpi-images') as HTMLDivElement;
const kpiRequests = document.getElementById('kpi-requests') as HTMLDivElement;
const kpiUnmasked = document.getElementById('kpi-unmasked') as HTMLDivElement;
const chartEl = document.getElementById('chart-container') as HTMLDivElement;
const feedEl = document.getElementById('feed') as HTMLDivElement;

let latestState: DashboardState | null = null;

function renderChart(typeTotals: Record<string, number | undefined>): void {
  const entries = Object.entries(typeTotals).filter(([, v]) => typeof v === 'number' && v > 0) as Array<[string, number]>;
  if (entries.length === 0) {
    chartEl.textContent = 'No detections recorded yet.';
    return;
  }

  const maxVal = Math.max(...entries.map(([, v]) => v), 1);
  const barHeight = 24;
  const gap = 8;
  const height = entries.length * (barHeight + gap) + 10;

  const bars = entries
    .map(([label, count], idx) => {
      const y = idx * (barHeight + gap) + 4;
      const w = Math.max(8, Math.round((count / maxVal) * 420));
      return `
        <text x="0" y="${y + 16}" fill="#cbd5e1" font-size="12" font-family="system-ui,sans-serif">${label}</text>
        <rect x="130" y="${y}" width="${w}" height="${barHeight}" rx="4" fill="#38bdf8" />
        <text x="${138 + w}" y="${y + 16}" fill="#f8fafc" font-size="12" font-weight="600" font-family="system-ui,sans-serif">${count}</text>
      `;
    })
    .join('');

  chartEl.innerHTML = `<svg width="100%" viewBox="0 0 620 ${height}" xmlns="http://www.w3.org/2000/svg">${bars}</svg>`;
}

function renderState(state: DashboardState): void {
  latestState = state;
  kpiMasked.textContent = String(state.counters.itemsMasked);
  kpiImages.textContent = String(state.counters.imagesRedacted);
  kpiRequests.textContent = String(state.counters.requestsInspected);
  kpiUnmasked.textContent = String(state.counters.unmaskedPiiSent);
  kpiUnmasked.classList.toggle('zero', state.counters.unmaskedPiiSent === 0);

  renderChart(state.typeTotals);

  feedEl.innerHTML = '';
  const reversed = [...state.records].reverse();
  if (reversed.length === 0) {
    feedEl.textContent = 'No events yet.';
    return;
  }

  for (const rec of reversed.slice(0, 100)) {
    const item = document.createElement('div');
    item.className = 'feed-item';
    const summaryStr = Object.entries(rec.summary)
      .map(([k, v]) => `${k}:${v}`)
      .join(', ');

    item.innerHTML = `
      <div class="feed-head">
        <strong>[${rec.source.toUpperCase()}] ${summaryStr || 'clean'}</strong>
        <span class="feed-meta">${rec.timestamp} · ${rec.durationMs}ms</span>
      </div>
      <details>
        <summary>Audit metadata (click to expand; zero raw PII)</summary>
        <pre>${toJson(rec)}</pre>
      </details>
    `;
    feedEl.appendChild(item);
  }
}

function downloadText(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

async function refresh(): Promise<void> {
  const res = (await chrome.runtime.sendMessage({
    type: 'GET_DASHBOARD_STATE',
  })) as DashboardStateResponse;
  if (res?.ok) {
    renderState(res.state);
  }
}

async function init(): Promise<void> {
  const settings = await loadSettings();
  fwModeSelect.value = settings.firewallMode;
  proofCheckbox.checked = settings.proofMode;

  fwModeSelect.addEventListener('change', async () => {
    const latest = await loadSettings();
    await saveSettings({ ...latest, firewallMode: fwModeSelect.value as FirewallMode });
  });

  proofCheckbox.addEventListener('change', async () => {
    const latest = await loadSettings();
    await saveSettings({ ...latest, proofMode: proofCheckbox.checked });
  });

  exportJsonBtn.addEventListener('click', () => {
    if (!latestState) return;
    downloadText('privacyshield-audit.json', JSON.stringify(latestState.records, null, 2), 'application/json');
  });

  exportCsvBtn.addEventListener('click', () => {
    if (!latestState) return;
    const csv = latestState.records.map((r, i) => {
      const lines = toCsv(r).split('\n');
      return i === 0 ? lines.join('\n') : lines.slice(1).join('\n');
    }).filter(Boolean).join('\n');
    downloadText('privacyshield-audit.csv', csv, 'text/csv');
  });

  clearBtn.addEventListener('click', async () => {
    await chrome.runtime.sendMessage({ type: 'CLEAR_DASHBOARD_STATE' });
    await refresh();
  });

  chrome.storage.onChanged.addListener((_changes, area) => {
    if (area === 'session') {
      void refresh();
    }
  });

  await refresh();
}

void init();
