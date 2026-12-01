// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { readElementText, writeElementText } from '../src/content/domText.js';

describe('domText helper', () => {
  it('writes to React-controlled textarea via native setter and dispatches input event', () => {
    const textarea = document.createElement('textarea');
    document.body.appendChild(textarea);

    const onInput = vi.fn();
    textarea.addEventListener('input', onInput);

    writeElementText(textarea, 'masked [AADHAAR]');
    expect(readElementText(textarea)).toBe('masked [AADHAAR]');
    expect(onInput).toHaveBeenCalledTimes(1);
  });

  it('writes to input element and dispatches input event', () => {
    const input = document.createElement('input');
    input.type = 'text';
    document.body.appendChild(input);

    const onInput = vi.fn();
    input.addEventListener('input', onInput);

    writeElementText(input, 'masked [EMAIL]');
    expect(readElementText(input)).toBe('masked [EMAIL]');
    expect(onInput).toHaveBeenCalledTimes(1);
  });

  it('writes to contenteditable element and dispatches input event when execCommand is unavailable', () => {
    const div = document.createElement('div');
    div.setAttribute('contenteditable', 'true');
    document.body.appendChild(div);

    const onInput = vi.fn();
    div.addEventListener('input', onInput);

    writeElementText(div, 'masked [PAN]');
    expect(div.textContent).toBe('masked [PAN]');
    expect(onInput).toHaveBeenCalledTimes(1);
  });
});
