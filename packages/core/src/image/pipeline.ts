import { buildAuditRecord, type AuditMeta } from '../audit.js';
import { nowMs } from '../runtime.js';
import type { Tier } from '../types.js';
import { applyRedactFill } from './blur.js';
import { detectFaces } from './faces.js';
import { ocrAndDetect } from './ocr.js';
import { detectCardRegions } from './regions.js';
import type {
  CanvasAdapter,
  FaceDetectorAdapter,
  ImageBox,
  ImageRedactOptions,
  ImageRedactResult,
  OcrAdapter,
} from './types.js';

function checkAbort(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException('Image redaction aborted', 'AbortError');
}

function scaleBox(box: ImageBox, scale: number): ImageBox {
  if (scale === 1) return box;
  return {
    ...box,
    x: Math.round(box.x * scale),
    y: Math.round(box.y * scale),
    width: Math.round(box.width * scale),
    height: Math.round(box.height * scale),
  };
}

/**
 * Downscales an ImageBitmap to fit within maxLongSide, drawing onto the provided
 * canvas adapter. Returns the scale factor.
 */
function downscaleToCanvas(
  bitmap: ImageBitmap,
  canvas: CanvasAdapter,
  maxLongSide: number,
): number {
  const longSide = Math.max(bitmap.width, bitmap.height);
  const scale = longSide > maxLongSide ? maxLongSide / longSide : 1;
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  canvas.drawImage(bitmap, 0, 0, w, h);
  return scale;
}

/**
 * Full image redaction pipeline. Core stays DOM-free: the host injects canvas
 * and model adapters (face detector, OCR engine).
 *
 * Pipeline:
 *   image -> downscale -> face detection (balanced+deep) -> OCR (deep only)
 *   -> text engine on OCR lines -> region heuristics -> pad boxes -> fill -> blob
 */
export async function redactImage(
  bitmap: ImageBitmap,
  canvas: CanvasAdapter,
  options: ImageRedactOptions = {},
  adapters: {
    faceDetector?: FaceDetectorAdapter;
    ocr?: OcrAdapter;
  } = {},
): Promise<ImageRedactResult> {
  const startMs = nowMs();
  const tier: Tier = options.tier ?? 'balanced';
  const fill = options.fill ?? 'solid';
  const padPx = options.padPx ?? 6;
  const maxLongSide = options.maxLongSide ?? 1600;
  const { signal, onProgress } = options;

  checkAbort(signal);
  onProgress?.('downscale', 0);

  const scale = downscaleToCanvas(bitmap, canvas, maxLongSide);
  const w = canvas.width;
  const h = canvas.height;

  const allBoxes: ImageBox[] = [];

  // Face detection: balanced and deep tiers.
  if ((tier === 'balanced' || tier === 'deep') && adapters.faceDetector) {
    checkAbort(signal);
    onProgress?.('faces', 0.1);
    const faceBoxes = await detectFaces(bitmap, adapters.faceDetector);
    allBoxes.push(...faceBoxes.map((b) => scaleBox(b, scale)));
    onProgress?.('faces', 0.3);
  }

  // OCR + text engine: deep tier only.
  if (tier === 'deep' && adapters.ocr) {
    checkAbort(signal);
    onProgress?.('ocr', 0.3);
    const { boxes: textBoxes, lines } = await ocrAndDetect(bitmap, adapters.ocr, options.scanOptions);
    const scaledTextBoxes = textBoxes.map((b) => scaleBox(b, scale));
    allBoxes.push(...scaledTextBoxes);
    onProgress?.('ocr', 0.7);

    // Region heuristics on OCR results.
    const regionBoxes = detectCardRegions(scaledTextBoxes, lines, w, h);
    allBoxes.push(...regionBoxes);
  }

  checkAbort(signal);
  onProgress?.('redact', 0.8);

  applyRedactFill(canvas, allBoxes, fill, padPx);

  onProgress?.('encode', 0.9);
  const blob = await canvas.toBlob('image/png');
  const durationMs = nowMs() - startMs;

  // Build audit record with source: 'image'. No raw PII—only box metadata.
  const auditMeta: AuditMeta = {
    source: 'image',
    mode: tier,
    maskStyle: 'full',
    durationMs,
  };

  // Build pseudo-findings for the audit from boxes.
  const pseudoFindings = allBoxes
    .filter((b) => b.entityType && b.entityType !== 'FACE')
    .map((b, i) => ({
      type: b.entityType as Exclude<typeof b.entityType, 'FACE' | undefined>,
      start: i,
      end: i + 1,
      confidence: b.confidence,
      validator: `image-${b.label}`,
      severity: 'high' as const,
    }));

  const audit = await buildAuditRecord(pseudoFindings, auditMeta);

  // Add face count to audit summary manually.
  const faceCount = allBoxes.filter((b) => b.label === 'face').length;
  if (faceCount > 0) {
    (audit.summary as Record<string, number>)['FACE'] = faceCount;
  }

  onProgress?.('done', 1);

  return { blob, boxes: allBoxes, audit, width: w, height: h };
}
