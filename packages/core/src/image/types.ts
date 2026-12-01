import type { AuditRecord, EntityType, ScanOptions, Tier } from '../types.js';

/** An axis-aligned bounding box in pixel coordinates. */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type ImageRedactFill = 'solid' | 'pixelate' | 'blur';

export interface ImageBox extends Box {
  label: 'face' | 'text-pii' | 'region';
  entityType?: EntityType | 'FACE';
  confidence: number;
}

export interface OcrWord {
  text: string;
  box: Box;
  confidence: number;
}

export interface OcrLine {
  text: string;
  words: OcrWord[];
  box: Box;
}

/** Progress callback: stage name and 0-1 fraction. */
export type ProgressCallback = (stage: string, progress: number) => void;

export interface ImageRedactOptions {
  tier?: Tier;
  fill?: ImageRedactFill;
  padPx?: number;
  maxLongSide?: number;
  scanOptions?: ScanOptions;
  signal?: AbortSignal;
  onProgress?: ProgressCallback;
}

export interface ImageRedactResult {
  blob: Blob;
  boxes: ImageBox[];
  audit: AuditRecord;
  width: number;
  height: number;
}

// ----- Injected platform adapters (keeps core DOM-free) -----

/** Minimal canvas context wrapper. Core never imports `document` or `OffscreenCanvas`. */
export interface CanvasAdapter {
  readonly width: number;
  readonly height: number;
  drawImage(source: ImageBitmap | Blob, dx: number, dy: number, dw: number, dh: number): void;
  getImageData(x: number, y: number, w: number, h: number): { data: Uint8ClampedArray; width: number; height: number };
  putImageData(data: { data: Uint8ClampedArray; width: number; height: number }, x: number, y: number): void;
  fillRect(x: number, y: number, w: number, h: number, color: string): void;
  toBlob(type?: string, quality?: number): Promise<Blob>;
}

export interface FaceDetectorAdapter {
  detect(bitmap: ImageBitmap): Promise<Box[]>;
  dispose(): void;
}

export interface OcrAdapter {
  recognize(bitmap: ImageBitmap): Promise<OcrLine[]>;
  dispose(): void;
}
