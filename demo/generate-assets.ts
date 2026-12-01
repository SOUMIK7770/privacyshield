import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeVerhoeffCheckDigit } from '@privacyshield/core';

const __dirname = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(__dirname, 'assets');
mkdirSync(outDir, { recursive: true });

const p11 = '23456789012';
const aadhaar = `${p11}${computeVerhoeffCheckDigit(p11)}`;
const formatted = `${aadhaar.slice(0, 4)} ${aadhaar.slice(4, 8)} ${aadhaar.slice(8)}`;

// If a real face photo is placed at demo/assets/face-photo.jpg or .png, embed it;
// otherwise fall back to a placeholder silhouette.
const jpgPath = resolve(outDir, 'face-photo.jpg');
const pngPath = resolve(outDir, 'face-photo.png');
let photoMarkup = `  <circle cx="116" cy="168" r="42" fill="#94a3b8"/>
  <path d="M58 274 C58 228, 174 228, 174 274 Z" fill="#94a3b8"/>`;

if (existsSync(jpgPath)) {
  const b64 = readFileSync(jpgPath).toString('base64');
  photoMarkup = `  <image x="36" y="96" width="160" height="200" preserveAspectRatio="xMidYMid slice" href="data:image/jpeg;base64,${b64}"/>`;
} else if (existsSync(pngPath)) {
  const b64 = readFileSync(pngPath).toString('base64');
  photoMarkup = `  <image x="36" y="96" width="160" height="200" preserveAspectRatio="xMidYMid slice" href="data:image/png;base64,${b64}"/>`;
}

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="460" viewBox="0 0 800 460">
  <rect width="800" height="460" fill="#f8fafc" rx="18" stroke="#94a3b8" stroke-width="3"/>
  <rect width="800" height="64" fill="#0f172a"/>
  <text x="28" y="42" font-family="sans-serif" font-size="22" font-weight="bold" fill="#38bdf8">SYNTHETIC DEMO ID (FAKE)</text>
  <rect x="36" y="96" width="160" height="200" rx="12" fill="#e2e8f0" stroke="#94a3b8" stroke-width="2"/>
${photoMarkup}
  <text x="232" y="136" font-family="sans-serif" font-size="22" fill="#0f172a">Name: Dr. Rajesh Sharma</text>
  <text x="232" y="182" font-family="sans-serif" font-size="20" fill="#334155">DOB: 15/08/1995</text>
  <text x="232" y="232" font-family="monospace" font-size="26" font-weight="bold" fill="#0f172a">Aadhaar: ${formatted}</text>
  <text x="232" y="280" font-family="monospace" font-size="22" fill="#334155">PAN: ABCPE1234F</text>
  <text x="232" y="330" font-family="sans-serif" font-size="18" fill="#475569">Flat 402, MG Road, PIN 560001</text>
</svg>
`;

const outPath = resolve(outDir, 'demo-id-card.svg');
writeFileSync(outPath, svg, 'utf8');
console.log(`Generated ${outPath}`);
