import type { EntityType, MaskStyle, Tier } from '@privacyshield/core';
import { DEFAULT_AI_DOMAINS, DEFAULT_BLOB_PASSTHROUGH_HOSTS } from './aiDomains.js';

export type ModeSetting = 'auto' | Tier;
export type FirewallMode = 'strict' | 'warn' | 'audit';

export interface PrivacyShieldSettings {
  mode: ModeSetting;
  defaultMaskStyle: MaskStyle;
  threshold: number;
  enabledEntities: Partial<Record<EntityType, boolean>>;
  disabledHosts: string[];
  firewallMode: FirewallMode;
  proofMode: boolean;
  diagnosticsEnabled: boolean;
  aiDomains: string[];
  blobPassthroughHosts: string[];
}

export const ALL_ENTITY_TYPES: readonly EntityType[] = [
  'AADHAAR',
  'PAN',
  'CARD',
  'EMAIL',
  'PHONE',
  'UPI',
  'IFSC',
  'BANK_ACCOUNT',
  'PASSPORT',
  'GSTIN',
  'VOTER_ID',
  'DL',
  'DOB',
  'SECRET',
  'IP',
  'PERSON',
  'ADDRESS',
  'PIN',
];

export const DEFAULT_SETTINGS: PrivacyShieldSettings = {
  mode: 'auto',
  defaultMaskStyle: 'partial',
  threshold: 0.5,
  enabledEntities: {},
  disabledHosts: [],
  firewallMode: 'strict',
  proofMode: true,
  diagnosticsEnabled: false,
  aiDomains: [...DEFAULT_AI_DOMAINS],
  blobPassthroughHosts: [...DEFAULT_BLOB_PASSTHROUGH_HOSTS],
};

const STORAGE_KEY = 'privacyshield_settings';

export async function loadSettings(): Promise<PrivacyShieldSettings> {
  if (typeof chrome === 'undefined' || !chrome.storage?.local) {
    return { ...DEFAULT_SETTINGS };
  }
  const res = await chrome.storage.local.get(STORAGE_KEY);
  const stored = res[STORAGE_KEY] as Partial<PrivacyShieldSettings> | undefined;
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    enabledEntities: { ...DEFAULT_SETTINGS.enabledEntities, ...(stored?.enabledEntities ?? {}) },
    disabledHosts: [...(stored?.disabledHosts ?? [])],
    aiDomains: stored?.aiDomains ? [...stored.aiDomains] : [...DEFAULT_AI_DOMAINS],
  };
}

export async function saveSettings(settings: PrivacyShieldSettings): Promise<void> {
  if (typeof chrome === 'undefined' || !chrome.storage?.local) {
    return;
  }
  await chrome.storage.local.set({ [STORAGE_KEY]: settings });
}
