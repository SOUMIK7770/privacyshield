// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { redact } from '@privacyshield/core';
import { isElementUnreadable, readElementText, writeElementText } from '../src/content/domText.js';
import { findPromptInputWithSelector, getSiteConfig } from '../src/content/sites.js';
import { scanAndReplaceBody } from '../src/network/bodyWalker.js';
import { DEFAULT_AI_DOMAINS, matchesAiDomain } from '../src/shared/aiDomains.js';

async function coreScanner(text: string) {
  const res = await redact(text, { maskStyle: 'partial', mode: 'fast' });
  return {
    sanitized: res.sanitized,
    summary: res.audit.summary,
    count: res.findings.length,
  };
}

describe('ChatGPT ProseMirror & network format', () => {
  it('picks visible ProseMirror contenteditable over hidden fallback textarea and preserves <p> newlines', () => {
    document.body.innerHTML = `
      <form>
        <textarea id="prompt-textarea" style="display:none"></textarea>
        <div class="ProseMirror" contenteditable="true" id="prompt-textarea">
          <p>Aadhaar 2345 6789 0124</p>
          <p>PAN ABCPE1234F</p>
        </div>
        <button data-testid="send-button" type="button">Send</button>
      </form>
    `;

    const site = getSiteConfig('chatgpt.com');
    expect(site).not.toBeNull();
    const found = findPromptInputWithSelector(site!);
    expect(found).not.toBeNull();
    expect(found!.el.tagName).toBe('DIV');
    expect(found!.el.classList.contains('ProseMirror')).toBe(true);

    const extracted = readElementText(found!.el);
    expect(extracted).toContain('Aadhaar 2345 6789 0124');
    expect(extracted).toContain('PAN ABCPE1234F');
    expect(extracted).toContain('\n');

    const ok = writeElementText(found!.el, 'Aadhaar XXXX XXXX 0124\nPAN XXXXX****F');
    expect(ok).toBe(true);
    expect(readElementText(found!.el)).toContain('XXXX XXXX 0124');
  });

  it('flags unreadable contenteditable when child nodes have text but readElementText is empty', () => {
    const div = document.createElement('div');
    div.setAttribute('contenteditable', 'true');
    const p = document.createElement('p');
    p.textContent = 'secret';
    div.appendChild(p);
    // Simulate a broken editor where innerText returns '' despite child textContent
    Object.defineProperty(div, 'innerText', { get: () => '', configurable: true });
    Object.defineProperty(div, 'querySelectorAll', { value: () => [], configurable: true });

    expect(isElementUnreadable(div)).toBe(true);
  });

  it('matches chatgpt.com/backend-api/ absolute and relative URLs and other AI endpoints', () => {
    expect(
      matchesAiDomain('https://chatgpt.com/backend-api/f/conversation', DEFAULT_AI_DOMAINS),
    ).toBe(true);
    expect(
      matchesAiDomain('https://chat.openai.com/backend-api/conversation', DEFAULT_AI_DOMAINS),
    ).toBe(true);
    expect(
      matchesAiDomain(
        '/backend-api/conversation',
        DEFAULT_AI_DOMAINS,
        'https://chatgpt.com/c/123',
      ),
    ).toBe(true);
    expect(
      matchesAiDomain('https://claude.ai/api/organizations/1/chat_conversations', DEFAULT_AI_DOMAINS),
    ).toBe(true);
    expect(
      matchesAiDomain('https://chatgpt.com/static/chunk.js', DEFAULT_AI_DOMAINS),
    ).toBe(false);
  });

  it('masks ChatGPT messages[].content.parts[] JSON payload with fake PII', async () => {
    const chatGptPayload = JSON.stringify({
      action: 'next',
      messages: [
        {
          id: 'msg-1',
          author: { role: 'user' },
          content: {
            content_type: 'text',
            parts: [
              'Aadhaar 2345 6789 0124, PAN ABCPE1234F, Card 4111111111111111, Email rajesh.sharma@example.org',
            ],
          },
        },
      ],
      model: 'auto',
    });

    const walked = await scanAndReplaceBody(chatGptPayload, coreScanner);
    expect(walked.modified).toBe(true);
    expect(walked.totalMasked).toBe(4);
    const bodyStr = walked.body as string;
    expect(bodyStr).not.toContain('2345 6789 0124');
    expect(bodyStr).not.toContain('ABCPE1234F');
    expect(bodyStr).not.toContain('4111111111111111');
    expect(bodyStr).not.toContain('rajesh.sharma@example.org');
  });
});
