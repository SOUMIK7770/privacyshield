import type { ImageBox, OcrLine } from './types.js';

/**
 * Card-like region heuristic: looks for clusters of OCR words arranged in a
 * rectangular pattern typical of ID cards (compact bounding box with multiple
 * PII text boxes inside).
 */
export function detectCardRegions(
  textBoxes: readonly ImageBox[],
  lines: readonly OcrLine[],
  imageWidth: number,
  imageHeight: number,
): ImageBox[] {
  if (textBoxes.length < 2) return [];

  // Find the bounding rectangle of all PII text boxes.
  let minX = imageWidth;
  let minY = imageHeight;
  let maxX = 0;
  let maxY = 0;

  for (const box of textBoxes) {
    minX = Math.min(minX, box.x);
    minY = Math.min(minY, box.y);
    maxX = Math.max(maxX, box.x + box.width);
    maxY = Math.max(maxY, box.y + box.height);
  }

  const clusterW = maxX - minX;
  const clusterH = maxY - minY;

  // If the cluster is roughly card-shaped (aspect ratio 1.2-2.0:1) and covers
  // a reasonable fraction of the image, mark the entire region.
  const aspect = clusterW / Math.max(clusterH, 1);
  if (aspect >= 1.1 && aspect <= 3.5 && clusterW > imageWidth * 0.25) {
    const pad = 10;
    return [
      {
        x: Math.max(0, minX - pad),
        y: Math.max(0, minY - pad),
        width: Math.min(imageWidth, clusterW + pad * 2),
        height: Math.min(imageHeight, clusterH + pad * 2),
        label: 'region',
        confidence: 0.7,
      },
    ];
  }

  return [];
}
