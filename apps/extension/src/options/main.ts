import type { MaskStyle } from '@privacyshield/core';
import { SUPPORTED_SITES } from '../content/sites.js';
import { ALL_ENTITY_TYPES, loadSettings, saveSettings } from '../shared/settings.js';

const maskStyleSelect = document.getElementById('mask-style') as HTMLSelectElement;
const thresholdInput = document.getElementById('threshold') as HTMLInputElement;
const thresholdVal = document.getElementById('threshold-val') as HTMLElement;
const savedMsg = document.getElementById('saved-msg') as HTMLDivElement;
const entityGrid = document.getElementById('entity-grid') as HTMLDivElement;
const sitesList = document.getElementById('sites-list') as HTMLUListElement;

function flashSaved(): void {
  savedMsg.textContent = 'Settings saved locally.';
  setTimeout(() => {
    savedMsg.textContent = '';
  }, 1500);
}

async function init(): Promise<void> {
  const settings = await loadSettings();
  maskStyleSelect.value = settings.defaultMaskStyle;
  thresholdInput.value = String(settings.threshold);
  thresholdVal.textContent = settings.threshold.toFixed(2);

  maskStyleSelect.addEventListener('change', async () => {
    const latest = await loadSettings();
    await saveSettings({ ...latest, defaultMaskStyle: maskStyleSelect.value as MaskStyle });
    flashSaved();
  });

  thresholdInput.addEventListener('input', async () => {
    const val = Number(thresholdInput.value);
    thresholdVal.textContent = val.toFixed(2);
    const latest = await loadSettings();
    await saveSettings({ ...latest, threshold: val });
    flashSaved();
  });

  for (const entity of ALL_ENTITY_TYPES) {
    const label = document.createElement('label');
    label.className = 'toggle';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = settings.enabledEntities[entity] !== false;
    cb.addEventListener('change', async () => {
      const latest = await loadSettings();
      await saveSettings({
        ...latest,
        enabledEntities: { ...latest.enabledEntities, [entity]: cb.checked },
      });
      flashSaved();
    });
    label.append(cb, document.createTextNode(entity));
    entityGrid.appendChild(label);
  }

  const aiDomainsEl = document.getElementById('ai-domains') as HTMLTextAreaElement;
  if (aiDomainsEl) {
    aiDomainsEl.value = settings.aiDomains.join('\n');
    aiDomainsEl.addEventListener('change', async () => {
      const latest = await loadSettings();
      const aiDomains = aiDomainsEl.value
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      await saveSettings({ ...latest, aiDomains });
      flashSaved();
    });
  }

  const diagEl = document.getElementById('diagnostics-toggle') as HTMLInputElement;
  if (diagEl) {
    diagEl.checked = settings.diagnosticsEnabled;
    diagEl.addEventListener('change', async () => {
      const latest = await loadSettings();
      await saveSettings({ ...latest, diagnosticsEnabled: diagEl.checked });
      flashSaved();
    });
  }

  for (const site of SUPPORTED_SITES) {
    const li = document.createElement('li');
    li.textContent = site.label;
    sitesList.appendChild(li);
  }
}

void init();
