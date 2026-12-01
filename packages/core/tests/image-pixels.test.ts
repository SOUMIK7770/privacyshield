import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';
import {
  computeVerhoeffCheckDigit,
  redactImage,
  type CanvasAdapter,
  type FaceDetectorAdapter,
  type OcrAdapter,
  type OcrLine,
} from '../src/index.js';

function createPixelCanvas(width: number, height: number): {
  canvas: CanvasAdapter;
  setPixel: (x: number, y: number, r: number, g: number, b: number, a?: number) => void;
  getPixel: (x: number, y: number) => [number, number, number, number];
} {
  const buf = new Uint8ClampedArray(width * height * 4);
  // Fill with distinctive alternating pattern so both solid and pixelate produce measurable changes
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const isEven = (x + y) % 2 === 0;
      buf[idx] = isEven ? 220 : 40;
      buf[idx + 1] = isEven ? 120 : 200;
      buf[idx + 2] = isEven ? 60 : 180;
      buf[idx + 3] = 255;
    }
  }

  const canvas: CanvasAdapter = {
    get width() {
      return width;
    },
    get height() {
      return height;
    },
    drawImage: vi.fn(),
    getImageData(x: number, y: number, w: number, h: number) {
      const out = new Uint8ClampedArray(w * h * 4);
      for (let row = 0; row < h; row++) {
        for (let col = 0; col < w; col++) {
          const srcIdx = ((y + row) * width + (x + col)) * 4;
          const dstIdx = (row * w + col) * 4;
          out[dstIdx] = buf[srcIdx] ?? 0;
          out[dstIdx + 1] = buf[srcIdx + 1] ?? 0;
          out[dstIdx + 2] = buf[srcIdx + 2] ?? 0;
          out[dstIdx + 3] = buf[srcIdx + 3] ?? 255;
        }
      }
      return { data: out, width: w, height: h };
    },
    putImageData(
      imgData: { data: Uint8ClampedArray; width: number; height: number },
      x: number,
      y: number,
    ) {
      const { data, width: w, height: h } = imgData;
      for (let row = 0; row < h; row++) {
        for (let col = 0; col < w; col++) {
          const srcIdx = (row * w + col) * 4;
          const dstIdx = ((y + row) * width + (x + col)) * 4;
          buf[dstIdx] = data[srcIdx] ?? 0;
          buf[dstIdx + 1] = data[srcIdx + 1] ?? 0;
          buf[dstIdx + 2] = data[srcIdx + 2] ?? 0;
          buf[dstIdx + 3] = data[srcIdx + 3] ?? 255;
        }
      }
    },
    fillRect(x: number, y: number, w: number, h: number, color: string) {
      const r = parseInt(color.slice(1, 3), 16);
      const g = parseInt(color.slice(3, 5), 16);
      const b = parseInt(color.slice(5, 7), 16);
      for (let row = Math.max(0, y); row < Math.min(y + h, height); row++) {
        for (let col = Math.max(0, x); col < Math.min(x + w, width); col++) {
          const idx = (row * width + col) * 4;
          buf[idx] = r;
          buf[idx + 1] = g;
          buf[idx + 2] = b;
          buf[idx + 3] = 255;
        }
      }
    },
    async toBlob(type = 'image/png') {
      return new Blob([buf.slice()], { type });
    },
  };

  return {
    canvas,
    setPixel(x, y, r, g, b, a = 255) {
      const idx = (y * width + x) * 4;
      buf[idx] = r;
      buf[idx + 1] = g;
      buf[idx + 2] = b;
      buf[idx + 3] = a;
    },
    getPixel(x, y) {
      const idx = (y * width + x) * 4;
      return [buf[idx] ?? 0, buf[idx + 1] ?? 0, buf[idx + 2] ?? 0, buf[idx + 3] ?? 255];
    },
  };
}

function createMockBitmap(width = 400, height = 300): ImageBitmap {
  return { width, height, close: vi.fn() } as unknown as ImageBitmap;
}

describe('image redaction — pixel-level verification', () => {
  it('solid fill overwrites all pixels inside face & OCR boxes in final blob', async () => {
    const W = 400;
    const H = 300;
    const { canvas } = createPixelCanvas(W, H);
    const fakeAadhaar = `23456789012${computeVerhoeffCheckDigit('23456789012')}`;

    const mockFace: FaceDetectorAdapter = {
      async detect() {
        return [{ x: 40, y: 40, width: 60, height: 60 }];
      },
      dispose: vi.fn(),
    };

    const mockOcr: OcrAdapter = {
      async recognize() {
        return [
          {
            text: `Aadhaar ${fakeAadhaar}`,
            box: { x: 150, y: 180, width: 180, height: 30 },
            words: [
              { text: 'Aadhaar', box: { x: 150, y: 180, width: 60, height: 30 }, confidence: 0.95 },
              { text: fakeAadhaar, box: { x: 220, y: 180, width: 110, height: 30 }, confidence: 0.96 },
            ],
          },
        ];
      },
      dispose: vi.fn(),
    };

    const res = await redactImage(
      createMockBitmap(W, H),
      canvas,
      { tier: 'deep', fill: 'solid', padPx: 6 },
      { faceDetector: mockFace, ocr: mockOcr },
    );

    const outBytes = new Uint8Array(await res.blob.arrayBuffer());
    const readOutPixel = (x: number, y: number) => {
      const idx = (y * W + x) * 4;
      return [outBytes[idx], outBytes[idx + 1], outBytes[idx + 2], outBytes[idx + 3]];
    };

    // Inside face box (40..100, 40..100): must be solid #1e1e1e = [30, 30, 30, 255]
    expect(readOutPixel(70, 70)).toEqual([0x1e, 0x1e, 0x1e, 255]);
    // Inside padded region (34..106, 34..106): also solid
    expect(readOutPixel(35, 35)).toEqual([0x1e, 0x1e, 0x1e, 255]);
    // Inside OCR PII word box (220..330, 180..210): solid
    expect(readOutPixel(250, 195)).toEqual([0x1e, 0x1e, 0x1e, 255]);
    // Outside all boxes (e.g. 10, 10): untouched original pattern
    expect(readOutPixel(10, 10)).toEqual([220, 120, 60, 255]);
    expect(readOutPixel(11, 10)).toEqual([40, 200, 180, 255]);
  });

  it('pixelate fill replaces original checkerboard pixels inside box with block-averaged colour', async () => {
    const W = 200;
    const H = 200;
    const { canvas } = createPixelCanvas(W, H);
    const mockFace: FaceDetectorAdapter = {
      async detect() {
        return [{ x: 40, y: 40, width: 40, height: 40 }];
      },
      dispose: vi.fn(),
    };

    const res = await redactImage(
      createMockBitmap(W, H),
      canvas,
      { tier: 'balanced', fill: 'pixelate', padPx: 0 },
      { faceDetector: mockFace },
    );

    const outBytes = new Uint8Array(await res.blob.arrayBuffer());
    const readOutPixel = (x: number, y: number) => {
      const idx = (y * W + x) * 4;
      return [outBytes[idx], outBytes[idx + 1], outBytes[idx + 2]];
    };

    // Checkerboard averaged over 8x8 blocks becomes ~[130, 160, 120] instead of [220,120,60] / [40,200,180]
    const p1 = readOutPixel(48, 48);
    const p2 = readOutPixel(49, 48);
    expect(p1).not.toEqual([220, 120, 60]);
    expect(p2).not.toEqual([40, 200, 180]);
    expect(p1).toEqual(p2);

    // Outside box remains untouched
    expect(readOutPixel(10, 10)).toEqual([220, 120, 60]);
  });

  it('scales face/OCR boxes from original bitmap coordinates to downscaled canvas coordinates (BUG-01)', async () => {
    const ORIG_W = 3200;
    const ORIG_H = 2400;
    const CANVAS_W = 1600;
    const CANVAS_H = 1200;
    const { canvas } = createPixelCanvas(CANVAS_W, CANVAS_H);

    const mockFace: FaceDetectorAdapter = {
      async detect() {
        // Face detected on original 3200x2400 bitmap at (800, 600, 200x200)
        return [{ x: 800, y: 600, width: 200, height: 200 }];
      },
      dispose: vi.fn(),
    };

    const res = await redactImage(
      createMockBitmap(ORIG_W, ORIG_H),
      canvas,
      { tier: 'balanced', fill: 'solid', padPx: 0, maxLongSide: 1600 },
      { faceDetector: mockFace },
    );

    expect(res.boxes[0]).toMatchObject({ x: 400, y: 300, width: 100, height: 100 });
    const outBytes = new Uint8Array(await res.blob.arrayBuffer());
    const readOutPixel = (x: number, y: number) => {
      const idx = (y * CANVAS_W + x) * 4;
      return [outBytes[idx], outBytes[idx + 1], outBytes[idx + 2]];
    };
    // Scaled center (450, 350) is redacted; unscaled (850, 650) is untouched
    expect(readOutPixel(450, 350)).toEqual([0x1e, 0x1e, 0x1e]);
    expect(readOutPixel(850, 650)).not.toEqual([0x1e, 0x1e, 0x1e]);
  });

  it('loads real local eng.traineddata via tesseract.js, redacts OCR PII pixels, and strips EXIF', async () => {
    const __filename = fileURLToPath(import.meta.url);
    const langPath = join(__filename, '..', '..', 'models', 'tesseract');
    if (!existsSync(join(langPath, 'eng.traineddata'))) {
      throw new Error(`Missing real model at ${langPath}/eng.traineddata`);
    }

    // Minimal 5x7 uppercase bitmap font for "PAN ABCPE1234F"
    const FONT: Record<string, string[]> = {
      P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
      A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
      N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
      B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
      C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'],
      E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
      F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
      '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
      '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
      '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
      '4': ['10001', '10001', '10001', '11111', '00001', '00001', '00001'],
      ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
    };

    const W = 520;
    const H = 120;
    const scalePx = 4;
    const { canvas, setPixel } = createPixelCanvas(W, H);
    // White background so OCR reads dark text cleanly
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        setPixel(x, y, 255, 255, 255);
      }
    }
    const text = 'PAN ABCPE2224F';
    let cursorX = 30;
    const startY = 42;
    for (const ch of text) {
      const glyph = FONT[ch] ?? FONT[' ']!;
      for (let gy = 0; gy < 7; gy++) {
        for (let gx = 0; gx < 5; gx++) {
          if (glyph[gy]![gx] === '1') {
            for (let sy = 0; sy < scalePx; sy++) {
              for (let sx = 0; sx < scalePx; sx++) {
                setPixel(cursorX + gx * scalePx + sx, startY + gy * scalePx + sy, 0, 0, 0);
              }
            }
          }
        }
      }
      cursorX += 7 * scalePx;
    }

    // Encode RGBA buffer to minimal valid PNG with zlib
    const rgba = canvas.getImageData(0, 0, W, H).data;
    const rawScanlines = Buffer.alloc(H * (1 + W * 4));
    for (let y = 0; y < H; y++) {
      rawScanlines[y * (1 + W * 4)] = 0; // filter None
      Buffer.from(rgba.buffer, rgba.byteOffset + y * W * 4, W * 4).copy(
        rawScanlines,
        y * (1 + W * 4) + 1,
      );
    }
    const crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
    const crc32 = (buf: Buffer) => {
      let c = 0xffffffff;
      for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8);
      return (c ^ 0xffffffff) >>> 0;
    };
    const chunk = (type: string, data: Buffer) => {
      const len = Buffer.alloc(4);
      len.writeUInt32BE(data.length, 0);
      const t = Buffer.from(type, 'ascii');
      const crc = Buffer.alloc(4);
      crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
      return Buffer.concat([len, t, data, crc]);
    };
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(W, 0);
    ihdr.writeUInt32BE(H, 4);
    ihdr[8] = 8;
    ihdr[9] = 6;
    const pngBuffer = Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk('IHDR', ihdr),
      chunk('IDAT', deflateSync(rawScanlines)),
      chunk('IEND', Buffer.alloc(0)),
    ]);

    const Tesseract = await import('tesseract.js');
    const worker = await Tesseract.createWorker('eng', Tesseract.OEM.LSTM_ONLY, {
      langPath,
      gzip: false,
      cacheMethod: 'none',
    });

    const realOcrAdapter: OcrAdapter = {
      async recognize(): Promise<OcrLine[]> {
        const result = await worker.recognize(pngBuffer, {}, { blocks: true });
        const lines: OcrLine[] = [];
        for (const b of result.data.blocks ?? []) {
          for (const p of b.paragraphs ?? []) {
            for (const l of p.lines ?? []) {
              lines.push({
                text: l.text,
                words: (l.words ?? []).map((w) => ({
                  text: w.text,
                  box: {
                    x: w.bbox.x0,
                    y: w.bbox.y0,
                    width: w.bbox.x1 - w.bbox.x0,
                    height: w.bbox.y1 - w.bbox.y0,
                  },
                  confidence: w.confidence / 100,
                })),
                box: {
                  x: l.bbox.x0,
                  y: l.bbox.y0,
                  width: l.bbox.x1 - l.bbox.x0,
                  height: l.bbox.y1 - l.bbox.y0,
                },
              });
            }
          }
        }
        return lines;
      },
      dispose: () => {
        void worker.terminate();
      },
    };

    try {
      const res = await redactImage(
        createMockBitmap(W, H),
        canvas,
        { tier: 'deep', fill: 'solid', padPx: 6 },
        { ocr: realOcrAdapter },
      );

      expect(res.boxes.some((b) => b.entityType === 'PAN')).toBe(true);
      const panBox = res.boxes.find((b) => b.entityType === 'PAN')!;
      const outBytes = new Uint8Array(await res.blob.arrayBuffer());
      const cx = Math.round(panBox.x + panBox.width / 2);
      const cy = Math.round(panBox.y + panBox.height / 2);
      const idx = (cy * W + cx) * 4;
      expect([outBytes[idx], outBytes[idx + 1], outBytes[idx + 2]]).toEqual([0x1e, 0x1e, 0x1e]);
      // Output buffer has no EXIF header
      expect(Buffer.from(outBytes).includes(Buffer.from('Exif\0\0'))).toBe(false);
    } finally {
      realOcrAdapter.dispose();
    }
  }, 30_000);
});

