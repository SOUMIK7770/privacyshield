import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeVerhoeffCheckDigit } from '@privacyshield/core';

const __dirname = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(__dirname);
mkdirSync(outDir, { recursive: true });

const payload = '23456789012';
const fakeAadhaar = `${payload}${computeVerhoeffCheckDigit(payload)}`;
const formattedAadhaar = `${fakeAadhaar.slice(0, 4)} ${fakeAadhaar.slice(4, 8)} ${fakeAadhaar.slice(8, 12)}`;

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500" viewBox="0 0 800 500">
  <rect width="800" height="500" fill="#f8fafc" rx="20" stroke="#cbd5e1" stroke-width="4"/>
  <rect x="0" y="0" width="800" height="72" fill="#0f172a"/>
  <text x="32" y="46" font-family="sans-serif" font-size="26" font-weight="bold" fill="#f8fafc">SYNTHETIC TEST ID CARD (FAKE)</text>
  <!-- Face placeholder -->
  <rect x="44" y="110" width="180" height="220" rx="12" fill="#e2e8f0" stroke="#94a3b8" stroke-width="2"/>
  <circle cx="134" cy="185" r="46" fill="#cbd5e1"/>
  <path d="M74 300 C74 250, 194 250, 194 300 Z" fill="#cbd5e1"/>
  <!-- Fake PII fields -->
  <text x="260" y="150" font-family="sans-serif" font-size="22" fill="#334155">Name: Demo Test User</text>
  <text x="260" y="200" font-family="sans-serif" font-size="22" fill="#334155">DOB: 15/08/1995</text>
  <text x="260" y="250" font-family="monospace" font-size="28" font-weight="bold" fill="#0f172a">Aadhaar: ${formattedAadhaar}</text>
  <text x="260" y="300" font-family="monospace" font-size="22" fill="#334155">PAN: ABCPE1234F</text>
</svg>
`;

const outPath = resolve(outDir, 'synthetic-id.svg');
writeFileSync(outPath, svg, 'utf8');
console.log(`Generated synthetic ID image: ${outPath} (Aadhaar: ${formattedAadhaar})`);
