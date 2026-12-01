import type { ImageRedactOptions, ImageRedactResult } from '@privacyshield/core';
import { redactImage } from '@privacyshield/core';
import { createCanvasAdapter, createMediaPipeFaceDetector, createTesseractOcrAdapter } from './adapters.js';
import type { FaceDetectorAdapter, OcrAdapter } from '@privacyshield/core';

let cachedFaceDetector: FaceDetectorAdapter | null = null;
let cachedOcr: OcrAdapter | null = null;

function getModelUrl(filename: string): string {
  return chrome.runtime.getURL(`models/${filename}`);
}

async function getFaceDetector(): Promise<FaceDetectorAdapter> {
  if (!cachedFaceDetector) {
    cachedFaceDetector = await createMediaPipeFaceDetector(
      getModelUrl('blaze_face_short_range.tflite'),
      getModelUrl('wasm/'),
    );
  }
  return cachedFaceDetector;
}

async function getOcrAdapter(): Promise<OcrAdapter> {
  if (!cachedOcr) {
    cachedOcr = await createTesseractOcrAdapter(
      getModelUrl('tesseract/worker.min.js'),
      getModelUrl('tesseract/tesseract-core-simd-lstm.wasm.js'),
      getModelUrl('tesseract/'),
    );
  }
  return cachedOcr;
}

/**
 * High-level entry: redact an image Blob using locally bundled models.
 * Lazy-loads face detector (balanced+) and OCR (deep) on first use.
 */
export async function redactImageBlob(
  imageBlob: Blob,
  options: ImageRedactOptions = {},
): Promise<ImageRedactResult> {
  const bitmap = await createImageBitmap(imageBlob);
  const maxSide = options.maxLongSide ?? 1600;
  const longSide = Math.max(bitmap.width, bitmap.height);
  const scale = longSide > maxSide ? maxSide / longSide : 1;
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);

  const offscreen = new OffscreenCanvas(w, h);
  const canvas = createCanvasAdapter(offscreen, w, h);

  const tier = options.tier ?? 'balanced';
  const adapters: { faceDetector?: FaceDetectorAdapter; ocr?: OcrAdapter } = {};

  if (tier === 'balanced' || tier === 'deep') {
    try {
      adapters.faceDetector = await getFaceDetector();
    } catch (err) {
      console.warn('PrivacyShield: Face detector unavailable', err);
    }
  }

  if (tier === 'deep') {
    try {
      adapters.ocr = await getOcrAdapter();
    } catch (err) {
      console.warn('PrivacyShield: OCR unavailable', err);
    }
  }

  try {
    return await redactImage(bitmap, canvas, options, adapters);
  } finally {
    bitmap.close();
  }
}
