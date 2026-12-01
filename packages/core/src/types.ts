export type EntityType =
  | 'AADHAAR'
  | 'PAN'
  | 'CARD'
  | 'EMAIL'
  | 'PHONE'
  | 'UPI'
  | 'IFSC'
  | 'BANK_ACCOUNT'
  | 'PASSPORT'
  | 'GSTIN'
  | 'VOTER_ID'
  | 'DL'
  | 'DOB'
  | 'SECRET'
  | 'IP'
  | 'PERSON'
  | 'ADDRESS'
  | 'PIN';

export type Severity = 'low' | 'medium' | 'high' | 'critical';

export type MaskStyle = 'full' | 'partial' | 'token';

export interface Finding {
  type: EntityType;
  start: number;
  end: number;
  confidence: number;
  validator: string;
  severity: Severity;
}

export interface ScanOptions {
  threshold?: number;
  enabledEntities?: Partial<Record<EntityType, boolean>>;
  includeIp?: boolean;
}

export interface TokenVault {
  getOrCreateToken(type: EntityType, rawValue: string): string;
  resolve(token: string): string | undefined;
  clear(): void;
  size(): number;
}

export type Tier = 'fast' | 'balanced' | 'deep';

export type AuditSource = 'text' | 'image' | 'network';

export interface AuditItem {
  type: EntityType;
  start: number;
  end: number;
  confidence: number;
  validator: string;
  maskStyle: MaskStyle;
  hash: string;
}

export interface AuditRecord {
  id: string;
  timestamp: string;
  source: AuditSource;
  mode: Tier;
  summary: Partial<Record<EntityType, number>>;
  items: AuditItem[];
  durationMs: number;
  networkCallsMade: number;
}

export interface DeviceEnv {
  hardwareConcurrency?: number;
  deviceMemory?: number;
  hasWebGPU?: boolean;
  saveData?: boolean;
}

export interface TierDecision {
  tier: Tier;
  reason: string;
}

export interface RedactOptions extends ScanOptions {
  maskStyle?: MaskStyle;
  vault?: TokenVault;
  mode?: Tier;
  source?: AuditSource;
}

export interface RedactResult {
  sanitized: string;
  findings: Finding[];
  audit: AuditRecord;
  vault?: TokenVault;
}
