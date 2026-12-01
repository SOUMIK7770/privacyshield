import type { ImageRedactOptions } from '@privacyshield/core';
import { redactImageBlob } from '../image/redactService.js';

export interface ImageWorkerRequest {
  id: string;
  buffer: ArrayBuffer;
  mimeType: string;
  options?: ImageRedactOptions;
}

export type ImageWorkerResponse =
  | { id: string; ok: true; buffer: ArrayBuffer; boxCount: number }
  | { id: string; ok: false; error: string };

self.addEventListener('message', async (event: MessageEvent<ImageWorkerRequest>) => {
  const { id, buffer, mimeType, options } = event.data;
  try {
    const blob = new Blob([buffer], { type: mimeType });
    const result = await redactImageBlob(blob, options);
    const outBuffer = await result.blob.arrayBuffer();
    self.postMessage(
      { id, ok: true, buffer: outBuffer, boxCount: result.boxes.length } satisfies ImageWorkerResponse,
      [outBuffer] as unknown as WindowPostMessageOptions,
    );
  } catch (err) {
    self.postMessage({
      id,
      ok: false,
      error: err instanceof Error ? err.message : 'Image worker failed',
    } satisfies ImageWorkerResponse);
  }
});
