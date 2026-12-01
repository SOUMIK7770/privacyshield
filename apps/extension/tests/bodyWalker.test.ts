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

describe('scanAndReplaceBody', () => {
  it('recursively masks string leaves in JSON bodies', async () => {
    const payload = JSON.stringify({
      model: 'gpt-4o',
      messages: [
        { role: 'user', content: 'My PAN is ABCPE1234F and email is test@example.org' },
      ],
    });

    const result = await scanAndReplaceBody(payload, coreScanner);
    expect(result.modified).toBe(true);
    expect(result.totalMasked).toBe(2);
    expect(result.summary.PAN).toBe(1);
    expect(result.summary.EMAIL).toBe(1);

    const parsed = JSON.parse(result.body as string) as {
      messages: Array<{ content: string }>;
    };
    expect(parsed.messages[0]?.content).not.toContain('ABCPE1234F');
    expect(parsed.messages[0]?.content).not.toContain('test@example.org');
  });

  it('masks FormData text fields while preserving non-text entries', async () => {
    const fd = new FormData();
    fd.append('prompt', 'Key is AKIAIOSFODNN7EXAMPLE');
    fd.append('note', 'hello world');

    const result = await scanAndReplaceBody(fd, coreScanner);
    expect(result.modified).toBe(true);
    expect(result.totalMasked).toBe(1);
    expect(result.summary.SECRET).toBe(1);

    const outFd = result.body as FormData;
    expect(outFd.get('prompt')).not.toContain('AKIAIOSFODNN7EXAMPLE');
    expect(outFd.get('note')).toBe('hello world');
  });

  it('masks URLSearchParams values', async () => {
    const params = new URLSearchParams({ q: 'Email alice@example.com' });
    const result = await scanAndReplaceBody(params, coreScanner);
    expect(result.modified).toBe(true);
    expect((result.body as URLSearchParams).get('q')).not.toContain('alice@example.com');
  });
});
