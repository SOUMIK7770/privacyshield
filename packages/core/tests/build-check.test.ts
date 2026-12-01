import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const __filename = fileURLToPath(import.meta.url);
const ROOT = join(__filename, '..', '..', '..', '..');

const DIST_DIRS = [
  join(ROOT, 'apps/extension/dist'),
  join(ROOT, 'apps/pwa/dist'),
];

const TEXT_EXTS = new Set(['.js', '.mjs', '.html', '.css', '.json', '.webmanifest']);
const URL_RE = /https?:\/\/[^\s"'`)<>\\]+/gi;

const BLOCKED_HOSTS = [
  'cdn.jsdelivr.net',
  'unpkg.com',
  'cdnjs.cloudflare.com',
  'storage.googleapis.com',
  'tfhub.dev',
  'tessdata.projectnaptha.com',
  'huggingface.co',
  'google-analytics.com',
  'googletagmanager.com',
  'mixpanel.com',
  'segment.io',
  'sentry.io',
  'odml.pa.googleapis.com',
];

function walkTextFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      out.push(...walkTextFiles(full));
    } else if (TEXT_EXTS.has(extname(full))) {
      out.push(full);
    }
  }
  return out;
}

describe('dist build URL audit', () => {
  it('dist folders exist and contain built entry points', () => {
    expect(existsSync(join(DIST_DIRS[0]!, 'manifest.json'))).toBe(true);
    expect(existsSync(join(DIST_DIRS[1]!, 'index.html'))).toBe(true);
  });

  it('zero blocked CDN, model, or analytics URLs in built dist folders', () => {
    const violations: string[] = [];

    for (const distDir of DIST_DIRS) {
      for (const file of walkTextFiles(distDir)) {
        const content = readFileSync(file, 'utf8');
        for (const match of content.matchAll(URL_RE)) {
          const urlStr = match[0];
          const lower = urlStr.toLowerCase();
          if (BLOCKED_HOSTS.some((h) => lower.includes(h))) {
            violations.push(`${file.replace(ROOT, '')}: ${urlStr}`);
          }
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it('extension manifest CSP has no unsafe-eval or remote URLs and no <all_urls>', () => {
    const manifest = JSON.parse(
      readFileSync(join(DIST_DIRS[0]!, 'manifest.json'), 'utf8'),
    ) as {
      content_security_policy?: { extension_pages?: string };
      host_permissions?: string[];
    };
    const csp = manifest.content_security_policy?.extension_pages ?? '';
    expect(csp).not.toContain("'unsafe-eval'");
    expect(csp).not.toMatch(/https?:\/\//);

    const hosts = manifest.host_permissions ?? [];
    expect(hosts).not.toContain('<all_urls>');
    expect(hosts).not.toContain('*://*/*');
  });

  it('bundles blaze_face_short_range.tflite and eng.traineddata in both dist/models and precache/WAR', () => {
    for (const distDir of DIST_DIRS) {
      const tflite = join(distDir, 'models/blaze_face_short_range.tflite');
      const traineddata = join(distDir, 'models/tesseract/eng.traineddata');
      expect(existsSync(tflite), `Missing ${tflite}`).toBe(true);
      expect(existsSync(traineddata), `Missing ${traineddata}`).toBe(true);
      expect(statSync(tflite).size).toBeGreaterThan(150_000);
      expect(statSync(traineddata).size).toBeGreaterThan(2_000_000);
    }

    const precache = JSON.parse(
      readFileSync(join(DIST_DIRS[1]!, 'precache-manifest.json'), 'utf8'),
    ) as string[];
    expect(precache).toContain('/models/blaze_face_short_range.tflite');
    expect(precache).toContain('/models/tesseract/eng.traineddata');

    const extManifest = JSON.parse(
      readFileSync(join(DIST_DIRS[0]!, 'manifest.json'), 'utf8'),
    ) as {
      web_accessible_resources?: Array<{ resources?: string[] }>;
    };
    const warResources = (extManifest.web_accessible_resources ?? []).flatMap((w) => w.resources ?? []);
    expect(warResources.some((r) => r.startsWith('models/'))).toBe(true);
  });
});

