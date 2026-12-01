import { computeVerhoeffCheckDigit, scan } from '@privacyshield/core';

function makeChunk(): string {
  const p11 = '23456789012';
  const aadhaar = `${p11}${computeVerhoeffCheckDigit(p11)}`;
  return `KYC Aadhaar ${aadhaar} PAN ABCPE1234F email demo@example.org key AKIAIOSFODNN7EXAMPLE. `;
}

function benchSize(label: string, targetBytes: number): number {
  const chunk = makeChunk();
  const text = chunk.repeat(Math.ceil(targetBytes / chunk.length)).slice(0, targetBytes);
  // Warmup
  scan(text);
  const start = performance.now();
  const findings = scan(text);
  const elapsed = Math.round((performance.now() - start) * 100) / 100;
  console.log(`${label.padEnd(14)} | ${String(elapsed).padStart(7)} ms | findings=${findings.length}`);
  return elapsed;
}

console.log('=== PrivacyShield Node Benchmark ===');
const t1k = benchSize('1 KB', 1024);
const t100k = benchSize('100 KB', 100 * 1024);
const t1m = benchSize('1 MB', 1024 * 1024);

const pathCases: Array<[string, string]> = [
  ['100KB digits', '9'.repeat(100_000)],
  ['100KB letters', 'a'.repeat(100_000)],
  ['100KB dashes', '1234-'.repeat(20_000)],
];

for (const [name, input] of pathCases) {
  const start = performance.now();
  scan(input);
  const ms = Math.round((performance.now() - start) * 100) / 100;
  console.log(`${name.padEnd(14)} | ${String(ms).padStart(7)} ms | pathological`);
}

console.log(`\nSummary: 1KB=${t1k}ms, 100KB=${t100k}ms, 1MB=${t1m}ms`);
