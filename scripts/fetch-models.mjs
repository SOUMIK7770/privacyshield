/* global fetch */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const MODELS_DIR = join(ROOT, 'packages/core/models');

const MODELS = [
  {
    name: 'MediaPipe BlazeFace (short-range)',
    url: 'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite',
    dest: join(MODELS_DIR, 'blaze_face_short_range.tflite'),
    minBytes: 150_000,
    maxBytes: 1_500_000,
  },
  {
    name: 'Tesseract English (tessdata_fast)',
    url: 'https://github.com/tesseract-ocr/tessdata_fast/raw/main/eng.traineddata',
    dest: join(MODELS_DIR, 'tesseract/eng.traineddata'),
    minBytes: 2_000_000,
    maxBytes: 10_000_000,
  },
];

function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

async function fetchOne(model) {
  if (existsSync(model.dest)) {
    const size = statSync(model.dest).size;
    if (size >= model.minBytes && size <= model.maxBytes) {
      const hash = sha256(readFileSync(model.dest));
      console.log(`[skip] ${model.name} already present (${(size / 1024).toFixed(1)} KB) SHA-256: ${hash}`);
      return;
    }
  }

  console.log(`[fetch] Downloading ${model.name} from ${model.url} ...`);
  const res = await fetch(model.url, { redirect: 'follow' });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} ${res.statusText} fetching ${model.url}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < model.minBytes || buf.length > model.maxBytes) {
    throw new Error(
      `Unexpected size for ${model.name}: ${buf.length} bytes (expected ${model.minBytes}..${model.maxBytes})`,
    );
  }

  mkdirSync(dirname(model.dest), { recursive: true });
  writeFileSync(model.dest, buf);
  console.log(
    `[ok] Saved ${model.dest} (${(buf.length / 1024).toFixed(1)} KB) SHA-256: ${sha256(buf)}`,
  );
}

async function main() {
  for (const model of MODELS) {
    await fetchOne(model);
  }
}

main().catch((err) => {
  console.error('\n[error] Failed to download models:', err instanceof Error ? err.message : err);
  console.error('If offline, manually download:');
  for (const m of MODELS) {
    console.error(`  - ${m.url} -> ${m.dest}`);
  }
  process.exit(1);
});
