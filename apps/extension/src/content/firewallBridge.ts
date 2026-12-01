import type { EntityType } from '@privacyshield/core';
import type {
  FirewallAuditPayload,
  ImageRedactResponse,
  RedactTextResponse,
  RuntimeMessage,
} from '../shared/messages.js';
import type { PrivacyShieldSettings } from '../shared/settings.js';
import { showWarningBanner } from './ui.js';

function showProofToast(summary: Partial<Record<EntityType, number>>, totalMasked: number): void {
  if (totalMasked <= 0) return;
  const parts = Object.entries(summary)
    .filter(([, count]) => typeof count === 'number' && count > 0)
    .map(([type, count]) => `${type}: ${count}`);
  const host = document.createElement('div');
  const shadow = host.attachShadow({ mode: 'closed' });
  const box = document.createElement('div');
  box.style.cssText =
    'position:fixed;top:16px;right:16px;z-index:2147483647;background:#0f172a;color:#38bdf8;' +
    'border:1px solid #38bdf8;border-radius:8px;padding:8px 12px;font:12px system-ui,sans-serif;' +
    'box-shadow:0 8px 24px rgba(0,0,0,0.4);';
  box.textContent = `PrivacyShield Proof: Masked ${parts.join(', ') || `${totalMasked} item(s)`}`;
  shadow.appendChild(box);
  (document.body ?? document.documentElement).appendChild(host);
  setTimeout(() => host.remove(), 4000);
}

/**
 * Sets up the nonce-authenticated bridge between the MAIN-world network interceptor
 * and the extension background service worker.
 */
export function setupFirewallBridge(getSettings: () => PrivacyShieldSettings): () => void {
  const nonce = crypto.randomUUID();
  document.documentElement.dataset.psNonce = nonce;

  const pushConfig = () => {
    const s = getSettings();
    window.postMessage(
      {
        type: 'PS_FW_CONFIG',
        nonce,
        aiDomains: s.aiDomains,
        firewallMode: s.firewallMode,
      },
      window.location.origin || '*',
    );
  };

  pushConfig();

  window.addEventListener('message', (event: MessageEvent) => {
    if (event.source !== window || !event.data || typeof event.data !== 'object') return;
    if (event.data.nonce !== nonce) return;

    if (event.data.type === 'PS_FW_SCAN_TEXT') {
      const id = String(event.data.id ?? '');
      const text = String(event.data.text ?? '');
      const s = getSettings();

      const msg: RuntimeMessage = {
        type: 'REDACT_TEXT',
        text,
        options: {
          threshold: s.threshold,
          enabledEntities: s.enabledEntities,
          maskStyle: s.defaultMaskStyle,
          mode: s.mode === 'auto' ? 'fast' : s.mode,
          source: 'network',
        },
      };

      chrome.runtime.sendMessage(msg, (res: RedactTextResponse) => {
        if (!res?.ok) {
          window.postMessage(
            { type: 'PS_FW_RES', id, nonce, error: res?.error ?? 'Scan failed' },
            window.location.origin || '*',
          );
          return;
        }
        window.postMessage(
          {
            type: 'PS_FW_RES',
            id,
            nonce,
            result: {
              sanitized: res.result.sanitized,
              summary: res.result.audit.summary,
              count: res.result.findings.length,
            },
          },
          window.location.origin || '*',
        );
      });
      return;
    }

    if (event.data.type === 'PS_FW_SCAN_IMAGE') {
      const id = String(event.data.id ?? '');
      const dataUrl = String(event.data.dataUrl ?? '');
      void (async () => {
        try {
          const blob = await (await fetch(dataUrl)).blob();
          const buffer = await blob.arrayBuffer();
          const res = (await chrome.runtime.sendMessage({
            type: 'REDACT_IMAGE',
            arrayBuffer: buffer,
            mimeType: blob.type || 'image/png',
            fileName: 'payload.png',
          })) as ImageRedactResponse;
          if (!res?.ok) {
            window.postMessage(
              { type: 'PS_FW_RES', id, nonce, error: res?.error ?? 'Image scan failed' },
              window.location.origin || '*',
            );
            return;
          }
          window.postMessage(
            {
              type: 'PS_FW_RES',
              id,
              nonce,
              result: { dataUrl: res.dataUrl, count: res.boxCount },
            },
            window.location.origin || '*',
          );
        } catch (err) {
          window.postMessage(
            {
              type: 'PS_FW_RES',
              id,
              nonce,
              error: err instanceof Error ? err.message : 'Image scan failed',
            },
            window.location.origin || '*',
          );
        }
      })();
      return;
    }

    if (event.data.type === 'PS_FW_AUDIT') {
      const payload = event.data.payload as FirewallAuditPayload;
      const s = getSettings();
      if (s.proofMode && payload.totalMasked > 0) {
        showProofToast(payload.summary, payload.totalMasked);
      } else if (payload.warning) {
        showWarningBanner(`PrivacyShield firewall: ${payload.warning}`);
      }
      if (s.diagnosticsEnabled) {
        void chrome.runtime.sendMessage({
          type: 'RECORD_DIAGNOSTIC',
          event: {
            timestamp: new Date().toISOString(),
            site: window.location.hostname.toLowerCase(),
            layer: 'firewall',
            urlPath: payload.urlPath,
            bodyType: payload.bodyType,
            findingsCount: payload.totalMasked + payload.unmaskedSent,
            mode: payload.actionTaken ?? payload.mode,
            error: payload.warning,
          },
        } satisfies RuntimeMessage);
      }
      void chrome.runtime.sendMessage({
        type: 'FIREWALL_RECORD_AUDIT',
        payload,
      } satisfies RuntimeMessage);
    }
  });

  return pushConfig;
}
