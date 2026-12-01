import { redact, scan, version, type AuditRecord, type EntityType } from '@privacyshield/core';
import { redactImageBlob } from '../image/redactService.js';
import type {
  DashboardState,
  DashboardStateResponse,
  DiagnosticEvent,
  DiagnosticsResponse,
  FirewallAuditPayload,
  ImageRedactResponse,
  RedactTextResponse,
  RuntimeMessage,
  ScanTextResponse,
} from '../shared/messages.js';
import { loadSettings } from '../shared/settings.js';

const SESSION_KEY = 'privacyshield_dashboard_state';
const DIAGNOSTICS_KEY = 'privacyshield_diagnostics';
const MAX_RING_SIZE = 500;
const MAX_DIAG_PER_SITE = 20;

const EMPTY_STATE: DashboardState = {
  counters: {
    itemsMasked: 0,
    imagesRedacted: 0,
    requestsInspected: 0,
    unmaskedPiiSent: 0,
    warnings: 0,
  },
  records: [],
  typeTotals: {},
};

async function getDashboardState(): Promise<DashboardState> {
  const res = await chrome.storage.session.get(SESSION_KEY);
  const stored = res[SESSION_KEY] as DashboardState | undefined;
  return stored ?? { ...EMPTY_STATE, counters: { ...EMPTY_STATE.counters }, records: [], typeTotals: {} };
}

async function appendAuditRecord(
  record: AuditRecord,
  opts: { imagesRedacted?: number; unmaskedSent?: number; warning?: boolean } = {},
): Promise<void> {
  const state = await getDashboardState();
  let maskedInRecord = 0;

  for (const [k, v] of Object.entries(record.summary)) {
    if (typeof v === 'number' && v > 0) {
      const key = k as EntityType;
      state.typeTotals[key] = (state.typeTotals[key] ?? 0) + v;
      maskedInRecord += v;
    }
  }

  state.counters.requestsInspected += 1;
  state.counters.itemsMasked += maskedInRecord;
  state.counters.imagesRedacted += opts.imagesRedacted ?? 0;
  state.counters.unmaskedPiiSent += opts.unmaskedSent ?? 0;
  if (opts.warning) state.counters.warnings += 1;

  state.records.push(record);
  if (state.records.length > MAX_RING_SIZE) {
    state.records = state.records.slice(state.records.length - MAX_RING_SIZE);
  }

  await chrome.storage.session.set({ [SESSION_KEY]: state });
}

function firewallPayloadToAudit(payload: FirewallAuditPayload): AuditRecord {
  const target = `${payload.transport}:${payload.urlHost}${payload.urlPath ?? ''}`;
  const detail = payload.actionTaken
    ? ` [${payload.bodyType ?? 'body'} -> ${payload.actionTaken}]`
    : '';
  const summaryEntries = Object.entries(payload.summary);
  const items =
    summaryEntries.length > 0
      ? summaryEntries.map(([type, count]) => ({
          type: type as EntityType,
          start: 0,
          end: count ?? 0,
          confidence: 1,
          validator: `${target}${detail}`,
          maskStyle: 'partial' as const,
          hash: '000000',
        }))
      : [
          {
            type: 'SECRET' as EntityType,
            start: 0,
            end: 0,
            confidence: 0,
            validator: `${target}${detail}${payload.warning ? ` (${payload.warning})` : ''}`,
            maskStyle: 'partial' as const,
            hash: '000000',
          },
        ];

  return {
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    source: 'network',
    mode: payload.mode === 'strict' ? 'fast' : payload.mode === 'warn' ? 'balanced' : 'deep',
    summary: payload.summary,
    items,
    durationMs: Math.max(0, Math.round(payload.durationMs)),
    networkCallsMade: 0,
  };
}

chrome.runtime.onInstalled.addListener(() => {
  console.info(`PrivacyShield background initialized (core v${version})`);
});

chrome.runtime.onMessage.addListener(
  (
    msg: RuntimeMessage,
    _sender,
    sendResponse: (
      res: ScanTextResponse | RedactTextResponse | ImageRedactResponse | DashboardStateResponse,
    ) => void,
  ) => {
    if (msg.type === 'SCAN_TEXT') {
      try {
        const findings = scan(msg.text, msg.options);
        sendResponse({ ok: true, findings });
      } catch (err) {
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.message : 'Scan failed',
        });
      }
      return false;
    }

    if (msg.type === 'REDACT_TEXT') {
      redact(msg.text, msg.options)
        .then(async (result) => {
          if (msg.options?.source !== 'network' && result.findings.length > 0) {
            await appendAuditRecord(result.audit);
          }
          sendResponse({ ok: true, result });
        })
        .catch((err) =>
          sendResponse({
            ok: false,
            error: err instanceof Error ? err.message : 'Redact failed',
          }),
        );
      return true;
    }

    if (msg.type === 'REDACT_IMAGE') {
      void (async () => {
        try {
          const settings = await loadSettings();
          const tier = settings.mode === 'auto' ? 'balanced' : settings.mode;
          const blob = new Blob([msg.arrayBuffer], { type: msg.mimeType });
          const result = await redactImageBlob(blob, { tier });
          await appendAuditRecord(result.audit, { imagesRedacted: result.boxes.length > 0 ? 1 : 0 });

          const buffer = await result.blob.arrayBuffer();
          const base64 = btoa(
            Array.from(new Uint8Array(buffer))
              .map((b) => String.fromCharCode(b))
              .join(''),
          );
          sendResponse({
            ok: true,
            boxCount: result.boxes.length,
            dataUrl: `data:image/png;base64,${base64}`,
          });
        } catch (err) {
          sendResponse({
            ok: false,
            error: err instanceof Error ? err.message : 'Image redaction failed',
          });
        }
      })();
      return true;
    }

    if (msg.type === 'SCREENSHOT_TAB') {
      void (async () => {
        try {
          const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
          if (!tab?.id) {
            sendResponse({ ok: false, error: 'No active tab' });
            return;
          }
          const dataUrl = await chrome.tabs.captureVisibleTab({ format: 'png' });
          const imageBlob = await (await fetch(dataUrl)).blob();

          const settings = await loadSettings();
          const tier = settings.mode === 'auto' ? 'balanced' : settings.mode;
          const result = await redactImageBlob(imageBlob, { tier });
          await appendAuditRecord(result.audit, { imagesRedacted: 1 });

          const outBuffer = await result.blob.arrayBuffer();
          const outBase64 = btoa(
            Array.from(new Uint8Array(outBuffer))
              .map((b) => String.fromCharCode(b))
              .join(''),
          );
          sendResponse({
            ok: true,
            boxCount: result.boxes.length,
            dataUrl: `data:image/png;base64,${outBase64}`,
          });
        } catch (err) {
          sendResponse({
            ok: false,
            error: err instanceof Error ? err.message : 'Screenshot failed',
          });
        }
      })();
      return true;
    }

    if (msg.type === 'FIREWALL_RECORD_AUDIT') {
      const record = firewallPayloadToAudit(msg.payload);
      void appendAuditRecord(record, {
        imagesRedacted: msg.payload.imagesRedacted,
        unmaskedSent: msg.payload.unmaskedSent,
        warning: Boolean(msg.payload.warning),
      }).then(() => sendResponse({ ok: true, findings: [] }));
      return true;
    }

    if (msg.type === 'GET_DASHBOARD_STATE') {
      void getDashboardState().then((state) => sendResponse({ ok: true, state }));
      return true;
    }

    if (msg.type === 'CLEAR_DASHBOARD_STATE') {
      void chrome.storage.session
        .set({ [SESSION_KEY]: { ...EMPTY_STATE, counters: { ...EMPTY_STATE.counters }, records: [], typeTotals: {} } })
        .then(() => sendResponse({ ok: true, state: EMPTY_STATE }));
      return true;
    }

    if (msg.type === 'RECORD_DIAGNOSTIC') {
      void (async () => {
        const res = await chrome.storage.session.get(DIAGNOSTICS_KEY);
        const map = (res[DIAGNOSTICS_KEY] as Record<string, DiagnosticEvent[]> | undefined) ?? {};
        const siteKey = msg.event.site || 'unknown';
        const list = map[siteKey] ?? [];
        list.push(msg.event);
        map[siteKey] = list.slice(-MAX_DIAG_PER_SITE);
        await chrome.storage.session.set({ [DIAGNOSTICS_KEY]: map });
        sendResponse({ ok: true, events: map[siteKey] } as unknown as DashboardStateResponse);
      })();
      return true;
    }

    if (msg.type === 'GET_DIAGNOSTICS') {
      void (async () => {
        const res = await chrome.storage.session.get(DIAGNOSTICS_KEY);
        const map = (res[DIAGNOSTICS_KEY] as Record<string, DiagnosticEvent[]> | undefined) ?? {};
        const events = msg.site
          ? (map[msg.site] ?? [])
          : Object.values(map).flat().slice(-MAX_DIAG_PER_SITE);
        (sendResponse as (r: DiagnosticsResponse) => void)({ ok: true, events });
      })();
      return true;
    }

    return false;
  },
);
