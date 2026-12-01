import type {
  AuditRecord,
  EntityType,
  Finding,
  RedactOptions,
  RedactResult,
  ScanOptions,
} from '@privacyshield/core';
import type { FirewallMode } from './settings.js';

export interface FirewallCounters {
  itemsMasked: number;
  imagesRedacted: number;
  requestsInspected: number;
  unmaskedPiiSent: number;
  warnings: number;
}

export interface DashboardState {
  counters: FirewallCounters;
  records: AuditRecord[];
  typeTotals: Partial<Record<EntityType, number>>;
}

export interface FirewallAuditPayload {
  urlHost: string;
  urlPath?: string;
  bodyType?: string;
  actionTaken?: 'masked' | 'warned' | 'audited' | 'passed' | 'fail-open';
  transport: 'fetch' | 'xhr' | 'beacon' | 'websocket';
  mode: FirewallMode;
  summary: Partial<Record<EntityType, number>>;
  totalMasked: number;
  imagesRedacted: number;
  unmaskedSent: number;
  warning?: string;
  durationMs: number;
}

export interface DiagnosticEvent {
  timestamp: string;
  site: string;
  layer: 'prompt' | 'paste' | 'firewall' | 'image';
  selector?: string;
  elementTag?: string;
  elementRole?: string;
  textLength?: number;
  findingsCount?: number;
  urlPath?: string;
  method?: string;
  bodyType?: string;
  injectedEarly?: boolean;
  mode?: string;
  error?: string;
}

export type RuntimeMessage =
  | { type: 'SCAN_TEXT'; text: string; options?: ScanOptions }
  | { type: 'REDACT_TEXT'; text: string; options?: RedactOptions }
  | { type: 'SANITIZE_PAGE' }
  | { type: 'SETTINGS_UPDATED' }
  | { type: 'REDACT_IMAGE'; arrayBuffer: ArrayBuffer; mimeType: string; fileName: string }
  | { type: 'SCREENSHOT_TAB' }
  | { type: 'FIREWALL_RECORD_AUDIT'; payload: FirewallAuditPayload }
  | { type: 'GET_DASHBOARD_STATE' }
  | { type: 'CLEAR_DASHBOARD_STATE' }
  | { type: 'CLEAR_VAULT' }
  | { type: 'RECORD_DIAGNOSTIC'; event: DiagnosticEvent }
  | { type: 'GET_DIAGNOSTICS'; site?: string };

export type ScanTextResponse = { ok: true; findings: Finding[] } | { ok: false; error: string };
export type RedactTextResponse = { ok: true; result: RedactResult } | { ok: false; error: string };
export type SanitizePageResponse =
  | { ok: true; sanitized: string; count: number }
  | { ok: false; error: string };
export type ImageRedactResponse =
  | { ok: true; boxCount: number; dataUrl: string }
  | { ok: false; error: string };
export type DashboardStateResponse =
  | { ok: true; state: DashboardState }
  | { ok: false; error: string };
export type DiagnosticsResponse =
  | { ok: true; events: DiagnosticEvent[] }
  | { ok: false; error: string };
