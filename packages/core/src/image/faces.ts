import type { Box, FaceDetectorAdapter, ImageBox } from './types.js';

/**
 * Runs face detection through the injected adapter and returns ImageBox[] with label 'face'.
 * Core stays DOM-free—the adapter is created by the host (extension/PWA).
 */
export async function detectFaces(
  bitmap: ImageBitmap,
  adapter: FaceDetectorAdapter,
): Promise<ImageBox[]> {
  const rawBoxes: Box[] = await adapter.detect(bitmap);

  return rawBoxes.map((box) => ({
    ...box,
    label: 'face' as const,
    entityType: 'FACE' as const,
    confidence: 0.9,
  }));
}
