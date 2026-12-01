// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { redact } from '@privacyshield/core';
import { scanAndReplaceBody } from '../src/network/bodyWalker.js';

async function coreScanner(text: string) {
  const res = await redact(text, { maskStyle: 'partial', mode: 'fast' });
  return {
    sanitized: res.sanitized,
    summary: res.audit.summary,
    count: res.findings.length,
  };
}

describe('scanAndReplaceBody — extended', () => {
  it('masks deeply nested JSON objects and arrays', async () => {
    const payload = JSON.stringify({
      request: {
        user: {
          profile: { id: 'ABCPE1234F', email: 'deep@example.org' },
        },
        messages: [
          { role: 'system', content: 'Be helpful.' },
          { role: 'user', content: 'Contact pii@testdomain.com' },
        ],
      },
    });

    const result = await scanAndReplaceBody(payload, coreScanner);
    expect(result.modified).toBe(true);
    expect(result.totalMasked).toBe(3);

    const parsed = JSON.parse(result.body as string) as {
      request: {
        user: { profile: { id: string; email: string } };
        messages: Array<{ content: string }>;
      };
    };
    expect(parsed.request.user.profile.id).not.toContain('ABCPE1234F');
    expect(parsed.request.user.profile.email).not.toContain('deep@example.org');
    expect(parsed.request.messages[0]?.content).toBe('Be helpful.');
    expect(parsed.request.messages[1]?.content).not.toContain('pii@testdomain.com');
  });

  it('falls back to plain-text scan on strings that look like JSON but are invalid', async () => {
    const malformed = '{ My PAN is ABCPE1234F and email pii@test.com (not valid json';
    const result = await scanAndReplaceBody(malformed, coreScanner);
    expect(result.modified).toBe(true);
    expect(result.body as string).not.toContain('ABCPE1234F');
    expect(result.body as string).not.toContain('pii@test.com');
  });

  it('masks multiple URLSearchParams values while preserving clean keys', async () => {
    const params = new URLSearchParams({
      email: 'scan@example.com',
      pan: 'ABCPE1234F',
      note: 'nothing sensitive',
    });

    const result = await scanAndReplaceBody(params, coreScanner);
    expect(result.modified).toBe(true);
    const out = result.body as URLSearchParams;
    expect(out.get('email')).not.toContain('scan@example.com');
    expect(out.get('pan')).not.toContain('ABCPE1234F');
    expect(out.get('note')).toBe('nothing sensitive');
  });

  it('preserves binary Blob entries in FormData without scanning them as text', async () => {
    const fd = new FormData();
    fd.append('prompt', 'My email is blob@test.com');
    const binaryBlob = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: 'image/png' });
    fd.append('image', binaryBlob, 'photo.png');

    const result = await scanAndReplaceBody(fd, coreScanner);
    expect(result.modified).toBe(true);
    const outFd = result.body as FormData;
    expect(outFd.get('prompt')).not.toContain('blob@test.com');
    expect(outFd.get('image')).toBeInstanceOf(Blob);
  });
});

