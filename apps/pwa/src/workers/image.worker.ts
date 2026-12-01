import {
  redactImage,
  type Box,
  type CanvasAdapter,
  type FaceDetectorAdapter,
  type ImageBox,
  type ImageRedactFill,
  type OcrAdapter,
  type OcrLine,
  type Tier,
} from '@privacyshield/core';

export interface PwaImageRequest {
  id: string;
  buffer: ArrayBuffer;
  mimeType: string;
  tier: Tier;
  fill: ImageRedactFill;
}

export type PwaImageResponse =
  | { id: string; ok: true; buffer: ArrayBuffer; boxes: ImageBox[]; auditJson: string }
  | { id: string; ok: false; error: string }
  | { id: string; progress: { stage: string; pct: number } };

let cachedFace: FaceDetectorAdapter | null = null;
let cachedOcr: OcrAdapter | null = null;

function createOffscreenAdapter(canvas: OffscreenCanvas): CanvasAdapter {
  const ctx = canvas.getContext('2d')!;
  return {
    get width() { return canvas.width; },
    get height() { return canvas.height; },
    drawImage(src, dx, dy, dw, dh) {
      ctx.drawImage(src as unknown as CanvasImageSource, dx, dy, dw, dh);
    },
    getImageData(x, y, w, h) {
      const d = ctx.getImageData(x, y, w, h);
      return { data: d.data, width: d.width, height: d.height };
    },
    putImageData(d, x, y) {
      ctx.putImageData(new ImageData(new Uint8ClampedArray(d.data), d.width, d.height), x, y);
    },
    fillRect(x, y, w, h, color) {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w, h);
    },
    toBlob(type = 'image/png', quality = 0.92) {
      return canvas.convertToBlob({ type, quality });
    },
  };
}

async function getFaceDetector(): Promise<FaceDetectorAdapter | undefined> {
  if (cachedFace) return cachedFace;
  try {
    const { FaceDetector, FilesetResolver } = await import('@mediapipe/tasks-vision');
    const fileset = await FilesetResolver.forVisionTasks('/models/wasm/');
    const detector = await FaceDetector.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: '/models/blaze_face_short_range.tflite' },
      runningMode: 'IMAGE',
      minDetectionConfidence: 0.5,
    });
    cachedFace = {
      async detect(bitmap: ImageBitmap): Promise<Box[]> {
        const c = new OffscreenCanvas(bitmap.width, bitmap.height);
        c.getContext('2d')!.drawImage(bitmap, 0, 0);
        const res = detector.detect(c as unknown as HTMLCanvasElement);
        return (res.detections ?? []).map((d) => ({
          x: d.boundingBox?.originX ?? 0,
          y: d.boundingBox?.originY ?? 0,
          width: d.boundingBox?.width ?? 0,
          height: d.boundingBox?.height ?? 0,
        }));
      },
      dispose: () => detector.close(),
    };
    return cachedFace;
  } catch {
    return undefined;
  }
}

async function getOcrAdapter(): Promise<OcrAdapter | undefined> {
  if (cachedOcr) return cachedOcr;
  try {
    const Tesseract = await import('tesseract.js');
    const worker = await Tesseract.createWorker('eng', Tesseract.OEM.LSTM_ONLY, {
      workerPath: '/models/tesseract/worker.min.js',
      corePath: '/models/tesseract/tesseract-core-simd-lstm.wasm.js',
      langPath: '/models/tesseract/',
      gzip: false,
      cacheMethod: 'none',
    });
    cachedOcr = {
      async recognize(bitmap: ImageBitmap): Promise<OcrLine[]> {
        const c = new OffscreenCanvas(bitmap.width, bitmap.height);
        c.getContext('2d')!.drawImage(bitmap, 0, 0);
        const blob = await c.convertToBlob({ type: 'image/png' });
        const result = await worker.recognize(new Uint8Array(await blob.arrayBuffer()), {}, { blocks: true });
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
      dispose: () => void worker.terminate(),
    };
    return cachedOcr;
  } catch {
    return undefined;
  }
}

self.addEventListener('message', async (event: MessageEvent<PwaImageRequest>) => {
  const { id, buffer, mimeType, tier, fill } = event.data;
  try {
    const blob = new Blob([buffer], { type: mimeType });
    const bitmap = await createImageBitmap(blob);
    const scale = Math.max(bitmap.width, bitmap.height) > 1600
      ? 1600 / Math.max(bitmap.width, bitmap.height)
      : 1;
    const canvas = new OffscreenCanvas(
      Math.round(bitmap.width * scale),
      Math.round(bitmap.height * scale),
    );
    const faceDetector = tier === 'balanced' || tier === 'deep' ? await getFaceDetector() : undefined;
    const ocr = tier === 'deep' ? await getOcrAdapter() : undefined;

    const result = await redactImage(
      bitmap,
      createOffscreenAdapter(canvas),
      {
        tier,
        fill,
        onProgress: (stage, pct) => {
          self.postMessage({ id, progress: { stage, pct } } satisfies PwaImageResponse);
        },
      },
      {
        ...(faceDetector ? { faceDetector } : {}),
        ...(ocr ? { ocr } : {}),
      },
    );

    const outBuffer = await result.blob.arrayBuffer();
    self.postMessage(
      {
        id,
        ok: true,
        buffer: outBuffer,
        boxes: result.boxes,
        auditJson: JSON.stringify(result.audit),
      } satisfies PwaImageResponse,
      [outBuffer] as unknown as WindowPostMessageOptions,
    );
  } catch (err) {
    self.postMessage({
      id,
      ok: false,
      error: err instanceof Error ? err.message : 'Image redaction failed',
    } satisfies PwaImageResponse);
  }
});
