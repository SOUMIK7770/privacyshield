import type { Finding, RedactOptions, RedactResult, ScanOptions } from '@privacyshield/core';
import type { WorkerRequest, WorkerResponse } from '../workers/scan.worker.js';

let sharedWorker: Worker | null = null;
let seq = 0;

function getWorker(): Worker {
  if (!sharedWorker) {
    sharedWorker = new Worker(new URL('../workers/scan.worker.ts', import.meta.url), {
      type: 'module',
    });
  }
  return sharedWorker;
}

function callWorker(req: Omit<WorkerRequest, 'id'>): Promise<WorkerResponse> {
  const worker = getWorker();
  const id = String(++seq);
  return new Promise((resolve, reject) => {
    const onMessage = (event: MessageEvent<WorkerResponse>) => {
      if (event.data.id !== id) return;
      worker.removeEventListener('message', onMessage);
      if (event.data.kind === 'error') {
        reject(new Error(event.data.message));
      } else {
        resolve(event.data);
      }
    };
    worker.addEventListener('message', onMessage);
    worker.postMessage({ ...req, id } as WorkerRequest);
  });
}

export async function scanInWorker(text: string, options?: ScanOptions): Promise<Finding[]> {
  const res = await callWorker(options ? { kind: 'scan', text, options } : { kind: 'scan', text });
  if (res.kind !== 'scan') throw new Error('Unexpected worker response');
  return res.findings;
}

export async function redactInWorker(text: string, options?: RedactOptions): Promise<RedactResult> {
  const res = await callWorker(
    options ? { kind: 'redact', text, options } : { kind: 'redact', text },
  );
  if (res.kind !== 'redact') throw new Error('Unexpected worker response');
  return res.result;
}
