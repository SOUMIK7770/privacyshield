import { scan } from '../engine.js';
import type { Finding, ScanOptions } from '../types.js';
import type { ImageBox, OcrAdapter, OcrLine } from './types.js';

/**
 * Runs OCR through the injected adapter, groups words into lines, runs the core
 * text engine on each line, and maps findings back to word bounding boxes.
 */
export async function ocrAndDetect(
  bitmap: ImageBitmap,
  adapter: OcrAdapter,
  scanOptions?: ScanOptions,
): Promise<{ boxes: ImageBox[]; lines: OcrLine[] }> {
  const lines = await adapter.recognize(bitmap);
  const boxes: ImageBox[] = [];

  for (const line of lines) {
    if (!line.text.trim()) continue;

    const findings: Finding[] = scan(line.text, scanOptions);

    for (const finding of findings) {
      const wordBoxes = mapFindingToWordBoxes(line, finding);
      for (const wb of wordBoxes) {
        boxes.push({
          ...wb,
          label: 'text-pii',
          entityType: finding.type,
          confidence: finding.confidence,
        });
      }
    }
  }

  return { boxes, lines };
}

function mapFindingToWordBoxes(line: OcrLine, finding: Finding): Array<{ x: number; y: number; width: number; height: number }> {
  const result: Array<{ x: number; y: number; width: number; height: number }> = [];
  let charOffset = 0;

  for (const word of line.words) {
    const wordStart = charOffset;
    const wordEnd = charOffset + word.text.length;

    // Check if this word overlaps with the finding's character range.
    if (wordEnd > finding.start && wordStart < finding.end) {
      result.push({ ...word.box });
    }

    charOffset = wordEnd + 1; // +1 for the space separator
  }

  // If no word matched but finding is valid, use the full line box as fallback.
  if (result.length === 0) {
    result.push({ ...line.box });
  }

  return result;
}
