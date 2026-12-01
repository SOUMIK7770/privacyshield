import type { Box, CanvasAdapter, FaceDetectorAdapter, OcrAdapter, OcrLine } from '@privacyshield/core';

/**
 * Creates a CanvasAdapter wrapping a real OffscreenCanvas or HTMLCanvasElement 2D context.
 */
export function createCanvasAdapter(
  canvas: OffscreenCanvas | HTMLCanvasElement,
  width: number,
  height: number,
): CanvasAdapter {
  if (canvas instanceof OffscreenCanvas) {
    canvas.width = width;
    canvas.height = height;
  } else {
    canvas.width = width;
    canvas.height = height;
  }

  const ctx = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;
  if (!ctx) throw new Error('Failed to get 2d context');

  return {
    get width() { return canvas.width; },
    get height() { return canvas.height; },

    drawImage(source: ImageBitmap | Blob, dx: number, dy: number, dw: number, dh: number) {
      (ctx as CanvasRenderingContext2D).drawImage(source as unknown as CanvasImageSource, dx, dy, dw, dh);
    },

    getImageData(x: number, y: number, w: number, h: number) {
      const imgData = ctx.getImageData(x, y, w, h);
      return { data: imgData.data, width: imgData.width, height: imgData.height };
    },

    putImageData(data: { data: Uint8ClampedArray; width: number; height: number }, x: number, y: number) {
      const imgData = new ImageData(new Uint8ClampedArray(data.data), data.width, data.height);
      ctx.putImageData(imgData, x, y);
    },

    fillRect(x: number, y: number, w: number, h: number, color: string) {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w, h);
    },

    async toBlob(type = 'image/png', quality = 0.92): Promise<Blob> {
      if (canvas instanceof OffscreenCanvas) {
        return canvas.convertToBlob({ type, quality });
      }
      return new Promise<Blob>((resolve, reject) => {
        (canvas as HTMLCanvasElement).toBlob(
          (blob) => blob ? resolve(blob) : reject(new Error('toBlob failed')),
          type,
          quality,
        );
      });
    },
  };
}

/**
 * Creates a FaceDetectorAdapter wrapping @mediapipe/tasks-vision.
 * Models are bundled locally—no network requests.
 */
export async function createMediaPipeFaceDetector(
  modelAssetPath: string,
  wasmLoaderPath: string,
): Promise<FaceDetectorAdapter> {
  const vision = await import('@mediapipe/tasks-vision');
  const { FaceDetector, FilesetResolver } = vision;

  const fileset = await FilesetResolver.forVisionTasks(wasmLoaderPath);
  const detector = await FaceDetector.createFromOptions(fileset, {
    baseOptions: { modelAssetPath },
    runningMode: 'IMAGE',
    minDetectionConfidence: 0.5,
  });

  return {
    async detect(bitmap: ImageBitmap): Promise<Box[]> {
      // MediaPipe expects HTMLImageElement or canvas; convert bitmap to canvas.
      const c = new OffscreenCanvas(bitmap.width, bitmap.height);
      const cx = c.getContext('2d')!;
      cx.drawImage(bitmap, 0, 0);

      // FaceDetector.detect() may need a canvas element in some envs.
      // We pass the OffscreenCanvas; MediaPipe Tasks >= 0.10.14 supports it.
      const result = detector.detect(c as unknown as HTMLCanvasElement);

      return (result.detections ?? []).map((d) => {
        const bb = d.boundingBox;
        return {
          x: bb?.originX ?? 0,
          y: bb?.originY ?? 0,
          width: bb?.width ?? 0,
          height: bb?.height ?? 0,
        };
      });
    },

    dispose() {
      detector.close();
    },
  };
}

/**
 * Creates an OcrAdapter wrapping tesseract.js.
 * Worker, WASM core, and eng.traineddata are bundled locally.
 */
export async function createTesseractOcrAdapter(
  workerPath: string,
  corePath: string,
  langPath: string,
): Promise<OcrAdapter> {
  const Tesseract = await import('tesseract.js');

  const worker = await Tesseract.createWorker('eng', Tesseract.OEM.LSTM_ONLY, {
    workerPath,
    corePath,
    langPath,
    gzip: false,
    cacheMethod: 'none', // No network, all local.
  });

  return {
    async recognize(bitmap: ImageBitmap): Promise<OcrLine[]> {
      const c = new OffscreenCanvas(bitmap.width, bitmap.height);
      const cx = c.getContext('2d')!;
      cx.drawImage(bitmap, 0, 0);
      const blob = await c.convertToBlob({ type: 'image/png' });
      const buffer = await blob.arrayBuffer();

      const result = await worker.recognize(new Uint8Array(buffer), {}, { blocks: true });
      const ocrLines: OcrLine[] = [];

      for (const block of result.data.blocks ?? []) {
        for (const paragraph of block.paragraphs ?? []) {
          for (const line of paragraph.lines ?? []) {
            const words = (line.words ?? []).map((w) => ({
              text: w.text,
              box: {
                x: w.bbox.x0,
                y: w.bbox.y0,
                width: w.bbox.x1 - w.bbox.x0,
                height: w.bbox.y1 - w.bbox.y0,
              },
              confidence: w.confidence / 100,
            }));

            ocrLines.push({
              text: line.text,
              words,
              box: {
                x: line.bbox.x0,
                y: line.bbox.y0,
                width: line.bbox.x1 - line.bbox.x0,
                height: line.bbox.y1 - line.bbox.y0,
              },
            });
          }
        }
      }

      return ocrLines;
    },

    dispose() {
      void worker.terminate();
    },
  };
}
