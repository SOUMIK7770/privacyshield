import { redact, scan, type Finding, type RedactOptions, type RedactResult, type ScanOptions } from '@privacyshield/core';

export type WorkerRequest =
  | { id: string; kind: 'scan'; text: string; options?: ScanOptions }
  | { id: string; kind: 'redact'; text: string; options?: RedactOptions };

export type WorkerResponse =
  | { id: string; kind: 'scan'; findings: Finding[] }
  | { id: string; kind: 'redact'; result: RedactResult }
  | { id: string; kind: 'error'; message: string };

self.addEventListener('message', async (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;
  try {
    if (msg.kind === 'scan') {
      const findings = scan(msg.text, msg.options);
      self.postMessage({ id: msg.id, kind: 'scan', findings } satisfies WorkerResponse);
      return;
    }
    const result = await redact(msg.text, msg.options);
    self.postMessage({ id: msg.id, kind: 'redact', result } satisfies WorkerResponse);
  } catch (err) {
    self.postMessage({
      id: msg.id,
      kind: 'error',
      message: err instanceof Error ? err.message : 'Worker scan failed',
    } satisfies WorkerResponse);
  }
});
