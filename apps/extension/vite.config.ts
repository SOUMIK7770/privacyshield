import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import { crx } from '@crxjs/vite-plugin';
import manifest from './manifest.json' with { type: 'json' };

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootNodeModules = resolve(__dirname, '../../node_modules');
const coreModelsDir = resolve(__dirname, '../../packages/core/models');

function copyDirFiles(srcDir: string, destDir: string, filter?: (name: string) => boolean): void {
  if (!existsSync(srcDir)) return;
  mkdirSync(destDir, { recursive: true });
  for (const entry of readdirSync(srcDir)) {
    if (filter && !filter(entry)) continue;
    const src = join(srcDir, entry);
    const dest = join(destDir, entry);
    copyFileSync(src, dest);
  }
}

function copyLocalModelsPlugin(): Plugin {
  return {
    name: 'privacyshield-copy-local-models',
    closeBundle() {
      const distModels = resolve(__dirname, 'dist/models');
      // 1. MediaPipe Tasks Vision WASM runtime (ES-module variant only; saves ~14.3 MB)
      copyDirFiles(
        join(rootNodeModules, '@mediapipe/tasks-vision/wasm'),
        join(distModels, 'wasm'),
        (f) => f.startsWith('vision_wasm_module_internal.'),
      );
      // 2. Tesseract.js worker & core WASM
      copyDirFiles(
        join(rootNodeModules, 'tesseract.js/dist'),
        join(distModels, 'tesseract'),
        (f) => f === 'worker.min.js',
      );
      copyDirFiles(
        join(rootNodeModules, 'tesseract.js-core'),
        join(distModels, 'tesseract'),
        (f) => f.startsWith('tesseract-core-simd-lstm.') || f.startsWith('tesseract-core-lstm.'),
      );
      // 3. Locally bundled model weights (BlazeFace tflite & Tesseract eng.traineddata)
      if (existsSync(join(coreModelsDir, 'blaze_face_short_range.tflite'))) {
        copyFileSync(
          join(coreModelsDir, 'blaze_face_short_range.tflite'),
          join(distModels, 'blaze_face_short_range.tflite'),
        );
      }
      if (existsSync(join(coreModelsDir, 'tesseract/eng.traineddata'))) {
        mkdirSync(join(distModels, 'tesseract'), { recursive: true });
        copyFileSync(
          join(coreModelsDir, 'tesseract/eng.traineddata'),
          join(distModels, 'tesseract/eng.traineddata'),
        );
      }

      // Strip hardcoded default CDN fallback strings from bundled JS so offline-only is enforced.
      const stripCdnInDir = (dir: string) => {
        if (!existsSync(dir)) return;
        for (const entry of readdirSync(dir)) {
          const full = join(dir, entry);
          if (statSync(full).isDirectory()) {
            stripCdnInDir(full);
          } else if (entry.endsWith('.js')) {
            const raw = readFileSync(full, 'utf8');
            if (/https?:\/\/(?:cdn\.jsdelivr\.net|odml\.pa\.googleapis\.com)/i.test(raw)) {
              const cleaned = raw.replace(/https?:\/\/(?:cdn\.jsdelivr\.net|odml\.pa\.googleapis\.com)[^"'`\s)]*/gi, '');
              writeFileSync(full, cleaned, 'utf8');
            }
          }
        }
      };
      stripCdnInDir(resolve(__dirname, 'dist'));
    },
  };
}

export default defineConfig({
  plugins: [crx({ manifest }), copyLocalModelsPlugin()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        dashboard: resolve(__dirname, 'src/dashboard/index.html'),
      },
    },
  },
});
