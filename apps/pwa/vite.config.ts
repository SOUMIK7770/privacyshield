import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootNodeModules = resolve(__dirname, '../../node_modules');
const coreModelsDir = resolve(__dirname, '../../packages/core/models');

function copyDirFiles(srcDir: string, destDir: string, filter?: (name: string) => boolean): void {
  if (!existsSync(srcDir)) return;
  mkdirSync(destDir, { recursive: true });
  for (const entry of readdirSync(srcDir)) {
    if (filter && !filter(entry)) continue;
    copyFileSync(join(srcDir, entry), join(destDir, entry));
  }
}

function collectFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      collectFiles(full, out);
    } else {
      out.push(full);
    }
  }
  return out;
}

function pwaAssetsPlugin(): Plugin {
  return {
    name: 'privacyshield-pwa-assets',
    closeBundle() {
      const distDir = resolve(__dirname, 'dist');
      const distModels = join(distDir, 'models');
      copyDirFiles(
        join(rootNodeModules, '@mediapipe/tasks-vision/wasm'),
        join(distModels, 'wasm'),
        (f) => f.startsWith('vision_wasm_module_internal.'),
      );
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

      // Strip hardcoded CDN fallback strings from bundled JS.
      for (const file of collectFiles(distDir)) {
        if (file.endsWith('.js')) {
          const raw = readFileSync(file, 'utf8');
          if (/https?:\/\/(?:cdn\.jsdelivr\.net|odml\.pa\.googleapis\.com)/i.test(raw)) {
            writeFileSync(
              file,
              raw.replace(/https?:\/\/(?:cdn\.jsdelivr\.net|odml\.pa\.googleapis\.com)[^"'`\s)]*/gi, ''),
              'utf8',
            );
          }
        }
      }

      // Generate precache-manifest.json for offline Service Worker.
      const urls = collectFiles(distDir)
        .map((f) => '/' + relative(distDir, f).replace(/\\/g, '/'))
        .filter((u) => u !== '/sw.js' && u !== '/precache-manifest.json');
      writeFileSync(join(distDir, 'precache-manifest.json'), JSON.stringify(urls, null, 2), 'utf8');
    },
  };
}

export default defineConfig({
  plugins: [pwaAssetsPlugin()],
  worker: {
    format: 'es',
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
