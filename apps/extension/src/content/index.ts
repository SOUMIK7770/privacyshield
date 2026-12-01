import { Vault, type Finding, type MaskStyle, type RedactResult, type ScanOptions } from '@privacyshield/core';
import type {
  DiagnosticEvent,
  RedactTextResponse,
  RuntimeMessage,
  SanitizePageResponse,
  ScanTextResponse,
} from '../shared/messages.js';
import { DEFAULT_SETTINGS, loadSettings, type PrivacyShieldSettings } from '../shared/settings.js';
import { isElementUnreadable, readElementText, writeElementText } from './domText.js';
import {
  findPromptInputWithSelector,
  findSendButton,
  getSiteConfig,
  matchesSiteInputWithSelector,
  matchesSiteSendButton,
} from './sites.js';
import { FloatingShieldBadge, openReviewModal, showPasteBanner, showWarningBanner } from './ui.js';
import { setupImageInterception } from './imageIntercept.js';
import { setupFirewallBridge } from './firewallBridge.js';
import { setupResponseRehydration } from './rehydrate.js';

let settings: PrivacyShieldSettings = { ...DEFAULT_SETTINGS };
const sessionVault = new Vault();
let sessionMaskedCount = 0;
let bypassNextSend = false;
let isScanning = false;
let pasteTimer: ReturnType<typeof setTimeout> | null = null;
let badge: FloatingShieldBadge | null = null;

const site = getSiteConfig(window.location.hostname);

function isSiteActive(): boolean {
  if (!site) return false;
  return !settings.disabledHosts.includes(window.location.hostname.toLowerCase());
}

function buildScanOptions(): ScanOptions {
  return {
    threshold: settings.threshold,
    enabledEntities: settings.enabledEntities,
  };
}

async function scanOffThread(text: string): Promise<Finding[]> {
  const msg: RuntimeMessage = {
    type: 'SCAN_TEXT',
    text,
    options: buildScanOptions(),
  };
  const res = (await chrome.runtime.sendMessage(msg)) as ScanTextResponse;
  if (!res.ok) throw new Error(res.error);
  return res.findings;
}

async function redactOffThread(text: string, maskStyle: MaskStyle): Promise<RedactResult> {
  const msg: RuntimeMessage = {
    type: 'REDACT_TEXT',
    text,
    options: {
      ...buildScanOptions(),
      maskStyle,
      mode: settings.mode === 'auto' ? 'fast' : settings.mode,
      source: 'text',
    },
  };
  const res = (await chrome.runtime.sendMessage(msg)) as RedactTextResponse;
  if (!res.ok) throw new Error(res.error);
  return res.result;
}

function recordDiag(partial: Omit<DiagnosticEvent, 'timestamp' | 'site'>): void {
  if (!settings.diagnosticsEnabled) return;
  void chrome.runtime.sendMessage({
    type: 'RECORD_DIAGNOSTIC',
    event: {
      timestamp: new Date().toISOString(),
      site: window.location.hostname.toLowerCase(),
      ...partial,
    },
  } satisfies RuntimeMessage);
}

function updateBadge(): void {
  if (!site) return;
  if (!badge) {
    badge = new FloatingShieldBadge();
  }
  badge.update(isSiteActive(), sessionMaskedCount, settings.firewallMode);
}

function retriggerSend(inputEl: HTMLElement): void {
  if (!site) return;
  bypassNextSend = true;
  const sendBtn = findSendButton(site);
  if (sendBtn && !sendBtn.disabled) {
    sendBtn.click();
    return;
  }
  inputEl.dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'Enter',
      code: 'Enter',
      bubbles: true,
      cancelable: true,
    }),
  );
}

async function handleSendInterception(inputEl: HTMLElement, selector = ''): Promise<void> {
  if (isScanning) return;
  isScanning = true;
  try {
    if (isElementUnreadable(inputEl)) {
      recordDiag({
        layer: 'prompt',
        selector,
        elementTag: inputEl.tagName,
        elementRole: inputEl.getAttribute('role') ?? undefined,
        textLength: 0,
        error: 'unreadable-editor',
      });
      showWarningBanner('PrivacyShield cannot read this editor; message not sent.');
      return;
    }

    const text = readElementText(inputEl);
    if (!text.trim()) {
      recordDiag({
        layer: 'prompt',
        selector,
        elementTag: inputEl.tagName,
        textLength: 0,
        findingsCount: 0,
      });
      retriggerSend(inputEl);
      return;
    }

    const findings = await scanOffThread(text);
    recordDiag({
      layer: 'prompt',
      selector,
      elementTag: inputEl.tagName,
      elementRole: inputEl.getAttribute('role') ?? undefined,
      textLength: text.length,
      findingsCount: findings.length,
      mode: settings.mode,
    });

    if (findings.length === 0) {
      retriggerSend(inputEl);
      return;
    }

    const decision = await openReviewModal(text, findings, settings.defaultMaskStyle, sessionVault);
    if (decision.action === 'cancel') {
      return;
    }
    if (decision.action === 'masked') {
      const ok = writeElementText(inputEl, decision.text);
      if (!ok) {
        recordDiag({
          layer: 'prompt',
          selector,
          elementTag: inputEl.tagName,
          textLength: decision.text.length,
          error: 'write-back-verification-failed',
        });
        showWarningBanner('PrivacyShield could not update this editor; message not sent.');
        return;
      }
      sessionMaskedCount += decision.maskedCount;
      updateBadge();
    }
    retriggerSend(inputEl);
  } catch (err) {
    recordDiag({
      layer: 'prompt',
      selector,
      elementTag: inputEl.tagName,
      error: err instanceof Error ? err.message : 'scan-error',
    });
    showWarningBanner('PrivacyShield scan failed; message not sent.');
  } finally {
    isScanning = false;
  }
}

async function init(): Promise<void> {
  const pushFirewallConfig = setupFirewallBridge(() => settings);
  settings = await loadSettings();
  pushFirewallConfig();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', updateBadge, { once: true });
  } else {
    updateBadge();
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.privacyshield_settings) {
      loadSettings().then((updated) => {
        settings = updated;
        pushFirewallConfig();
        updateBadge();
      });
    }
  });

  if (!site) return;

  // Set up image interception (paste, drag-drop, file input) and response token rehydration.
  setupImageInterception(site, isSiteActive);
  setupResponseRehydration(site, sessionVault);

  // Capture-phase Enter (without Shift) on window
  window.addEventListener(
    'keydown',
    (event: KeyboardEvent) => {
      if (!isSiteActive()) return;
      if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
      if (bypassNextSend) {
        bypassNextSend = false;
        return;
      }
      const matched = matchesSiteInputWithSelector(event.target, site);
      if (!matched) return;

      event.preventDefault();
      event.stopImmediatePropagation();
      if (isScanning) return;
      void handleSendInterception(matched.el, matched.selector);
    },
    true,
  );

  // Capture-phase Send button click on window
  window.addEventListener(
    'click',
    (event: MouseEvent) => {
      if (!isSiteActive()) return;
      if (bypassNextSend) {
        bypassNextSend = false;
        return;
      }
      const sendBtn = matchesSiteSendButton(event.target, site);
      if (!sendBtn) return;
      const found = findPromptInputWithSelector(site);
      if (!found) return;

      event.preventDefault();
      event.stopImmediatePropagation();
      if (isScanning) return;
      void handleSendInterception(found.el, found.selector);
    },
    true,
  );

  // Capture-phase form submit interception on window
  window.addEventListener(
    'submit',
    (event: SubmitEvent) => {
      if (!isSiteActive()) return;
      if (bypassNextSend) {
        bypassNextSend = false;
        return;
      }
      const found = findPromptInputWithSelector(site);
      if (!found) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (isScanning) return;
      void handleSendInterception(found.el, found.selector);
    },
    true,
  );

  // Capture-phase Paste handler with debounce
  window.addEventListener(
    'paste',
    (event: ClipboardEvent) => {
      if (!isSiteActive()) return;
      const matched = matchesSiteInputWithSelector(event.target, site);
      if (!matched) return;
      const inputEl = matched.el;

      const pasted = event.clipboardData?.getData('text/plain');
      if (!pasted) return;

      event.preventDefault();
      event.stopImmediatePropagation();

      const previousText = readElementText(inputEl);
      if (pasteTimer) clearTimeout(pasteTimer);

      pasteTimer = setTimeout(() => {
        void (async () => {
          const result = await redactOffThread(pasted, settings.defaultMaskStyle);
          const nextText = previousText ? `${previousText}${result.sanitized}` : result.sanitized;
          writeElementText(inputEl, nextText);

          if (result.findings.length > 0) {
            sessionMaskedCount += result.findings.length;
            updateBadge();
            showPasteBanner(result.findings.length, () => {
              const restored = previousText ? `${previousText}${pasted}` : pasted;
              writeElementText(inputEl, restored);
            });
          }
        })();
      }, 60);
    },
    true,
  );

  // Handle popup "Sanitize this page's text" and "Clear Vault"
  chrome.runtime.onMessage.addListener(
    (msg: RuntimeMessage, _sender, sendResponse: (res: SanitizePageResponse) => void) => {
      if (msg.type === 'CLEAR_VAULT') {
        sessionVault.clear();
        sendResponse({ ok: true, sanitized: '', count: 0 });
        return false;
      }
      if (msg.type !== 'SANITIZE_PAGE') return false;
      const pageText = document.body?.innerText ?? '';
      redactOffThread(pageText, settings.defaultMaskStyle)
        .then((res) => {
          sendResponse({ ok: true, sanitized: res.sanitized, count: res.findings.length });
        })
        .catch((err) => {
          sendResponse({
            ok: false,
            error: err instanceof Error ? err.message : 'Sanitize failed',
          });
        });
      return true;
    },
  );
}

void init();
