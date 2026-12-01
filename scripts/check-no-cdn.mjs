import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';

const distDir = resolve(process.cwd(), 'apps/extension/dist');
const TEXT_EXTS = new Set(['.js', '.mjs', '.html', '.css', '.json']);
const CDN_PATTERNS = [
  /https?:\/\/cdn\.jsdelivr\.net/i,
  /https?:\/\/unpkg\.com/i,
  /https?:\/\/storage\.googleapis\.com/i,
  /https?:\/\/tfhub\.dev/i,
  /https?:\/\/tessdata\.projectnaptha\.com/i,
];

function walk(dir, files = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      walk(full, files);
    } else if (TEXT_EXTS.has(extname(full))) {
      files.push(full);
    }
  }
  return files;
}

const hits = [];
for (const file of walk(distDir)) {
  const content = readFileSync(file, 'utf8');
  for (const re of CDN_PATTERNS) {
    const m = content.match(re);
    if (m) {
      hits.push(`${file}: matched ${m[0]}`);
    }
  }
}

if (hits.length > 0) {
  console.error('External CDN/model URLs found in dist:');
  for (const h of hits) console.error(' -', h);
  process.exit(1);
}

console.log('OK: No external model/CDN URLs found in apps/extension/dist');
