import { redact, type RedactOptions, type RedactResult } from '@privacyshield/core';

export interface TextWorkerRequest {
  id: string;
  text: string;
  options?: RedactOptions;
}

export type TextWorkerResponse =
  | { id: string; ok: true; result: RedactResult }
  | { id: string; ok: false; error: string };

self.addEventListener('message', async (event: MessageEvent<TextWorkerRequest>) => {
  const { id, text, options } = event.data;
  try {
    const result = await redact(text, options);
    self.postMessage({ id, ok: true, result } satisfies TextWorkerResponse);
  } catch (err) {
    self.postMessage({
      id,
      ok: false,
      error: err instanceof Error ? err.message : 'Text worker error',
    } satisfies TextWorkerResponse);
  }
});
