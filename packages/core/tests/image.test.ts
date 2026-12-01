import { describe, expect, it, vi } from 'vitest';
import {
  applyRedactFill,
  computeVerhoeffCheckDigit,
  detectCardRegions,
  redactImage,
  type CanvasAdapter,
  type FaceDetectorAdapter,
  type OcrAdapter,
} from '../src/index.js';

function createMockCanvas(width = 800, height = 500): {
  canvas: CanvasAdapter;
  filledRects: Array<{ x: number; y: number; w: number; h: number; color: string }>;
  putCount: number;
} {
  const filledRects: Array<{ x: number; y: number; w: number; h: number; color: string }> = [];
  let putCount = 0;

  const canvas: CanvasAdapter = {
    width,
    height,
    drawImage: vi.fn(),
    getImageData(_x, _y, w, h) {
      return { data: new Uint8ClampedArray(w * h * 4).fill(128), width: w, height: h };
    },
    putImageData() {
      putCount++;
    },
    fillRect(x, y, w, h, color) {
      filledRects.push({ x, y, w, h, color });
    },
    async toBlob(type = 'image/png') {
      return new Blob(['mock-png'], { type });
    },
  };

  return {
    canvas,
    filledRects,
    get putCount() {
      return putCount;
    },
  };
}

function createMockBitmap(width = 800, height = 500): ImageBitmap {
  return { width, height, close: vi.fn() } as unknown as ImageBitmap;
}

describe('image redaction pipeline', () => {
  const fakeAadhaar = `23456789012${computeVerhoeffCheckDigit('23456789012')}`;

  const mockFaceAdapter: FaceDetectorAdapter = {
    async detect() {
      return [{ x: 40, y: 60, width: 120, height: 140 }];
    },
    dispose: vi.fn(),
  };

  const mockOcrAdapter: OcrAdapter = {
    async recognize() {
      return [
        {
          text: `Aadhaar ${fakeAadhaar}`,
          box: { x: 200, y: 120, width: 320, height: 30 },
          words: [
            { text: 'Aadhaar', box: { x: 200, y: 120, width: 100, height: 30 }, confidence: 0.95 },
            { text: fakeAadhaar, box: { x: 310, y: 120, width: 210, height: 30 }, confidence: 0.96 },
          ],
        },
        {
          text: 'Email user@example.org',
          box: { x: 200, y: 170, width: 280, height: 30 },
          words: [
            { text: 'Email', box: { x: 200, y: 170, width: 70, height: 30 }, confidence: 0.94 },
            { text: 'user@example.org', box: { x: 280, y: 170, width: 200, height: 30 }, confidence: 0.95 },
          ],
        },
      ];
    },
    dispose: vi.fn(),
  };

  it('redacts faces in balanced tier without running OCR', async () => {
    const mock = createMockCanvas();
    const stages: string[] = [];

    const res = await redactImage(
      createMockBitmap(),
      mock.canvas,
      { tier: 'balanced', fill: 'solid', onProgress: (s) => stages.push(s) },
      { faceDetector: mockFaceAdapter, ocr: mockOcrAdapter },
    );

    expect(res.boxes.some((b) => b.label === 'face')).toBe(true);
    expect(res.boxes.some((b) => b.label === 'text-pii')).toBe(false);
    expect(mock.filledRects.length).toBe(1);
    expect(res.audit.source).toBe('image');
    expect((res.audit.summary as Record<string, number>)['FACE']).toBe(1);
    expect(stages).toContain('faces');
    expect(stages).not.toContain('ocr');
  });

  it('redacts faces, OCR PII, and card region in deep tier', async () => {
    const mock = createMockCanvas();
    const res = await redactImage(
      createMockBitmap(),
      mock.canvas,
      { tier: 'deep', fill: 'solid', padPx: 6 },
      { faceDetector: mockFaceAdapter, ocr: mockOcrAdapter },
    );

    expect(res.boxes.some((b) => b.label === 'face')).toBe(true);
    expect(res.boxes.some((b) => b.entityType === 'AADHAAR')).toBe(true);
    expect(res.boxes.some((b) => b.entityType === 'EMAIL')).toBe(true);
    expect(res.boxes.some((b) => b.label === 'region')).toBe(true);
    expect(mock.filledRects.length).toBe(res.boxes.length);
  });

  it('supports pixelate and blur fills', () => {
    const mock = createMockCanvas(200, 200);
    const boxes = [{ x: 20, y: 20, width: 40, height: 40, label: 'face' as const, confidence: 0.9 }];
    applyRedactFill(mock.canvas, boxes, 'pixelate', 6);
    applyRedactFill(mock.canvas, boxes, 'blur', 6);
    expect(mock.putCount).toBe(2);
  });

  it('supports AbortSignal cancellation', async () => {
    const controller = new AbortController();
    controller.abort();
    const mock = createMockCanvas();

    await expect(
      redactImage(createMockBitmap(), mock.canvas, { signal: controller.signal }),
    ).rejects.toThrow(/aborted/i);
  });

  it('detects card-like region clusters', () => {
    const regions = detectCardRegions(
      [
        { x: 100, y: 100, width: 200, height: 30, label: 'text-pii', confidence: 0.9 },
        { x: 100, y: 180, width: 280, height: 30, label: 'text-pii', confidence: 0.9 },
      ],
      [],
      800,
      500,
    );
    expect(regions.length).toBe(1);
    expect(regions[0]?.label).toBe('region');
  });
});
