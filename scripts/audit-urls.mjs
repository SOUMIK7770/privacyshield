import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';

const DIST_DIRS = [
  resolve(process.cwd(), 'apps/extension/dist'),
  resolve(process.cwd(), 'apps/pwa/dist'),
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

function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      walk(full, out);
    } else if (TEXT_EXTS.has(extname(full))) {
      out.push(full);
    }
  }
  return out;
}

const foundUrls = new Set();
const blockedHits = [];

for (const distDir of DIST_DIRS) {
  for (const file of walk(distDir)) {
    const content = readFileSync(file, 'utf8');
    for (const match of content.matchAll(URL_RE)) {
      const urlStr = match[0];
      foundUrls.add(urlStr);
      const lower = urlStr.toLowerCase();
      if (BLOCKED_HOSTS.some((h) => lower.includes(h))) {
        blockedHits.push(`${file}: ${urlStr}`);
      }
    }
  }
}

console.log(`Audited dist URLs (${foundUrls.size} unique):`);
for (const u of [...foundUrls].sort()) {
  console.log(' -', u);
}

if (blockedHits.length > 0) {
  console.error('\nBLOCKED CDN/model/analytics URLs detected:');
  for (const hit of blockedHits) console.error(' *', hit);
  process.exit(1);
}

console.log('\nOK: Zero blocked CDN/model/analytics URLs in dist.');
