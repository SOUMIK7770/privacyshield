import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { redact, toJson } from '@privacyshield/core';

const fileArg = process.argv[2];
if (!fileArg) {
  console.error('Usage: node eval/cli.ts <path-to-text-file>');
  process.exit(1);
}

const fullPath = resolve(process.cwd(), fileArg);
const content = readFileSync(fullPath, 'utf8');
const result = await redact(content, { maskStyle: 'partial', mode: 'fast', source: 'text' });

console.log('=== SANITIZED TEXT ===');
console.log(result.sanitized);
console.log('\n=== AUDIT SUMMARY ===');
console.log(toJson(result.audit));
