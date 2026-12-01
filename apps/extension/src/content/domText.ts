/**
 * Reads the current text from a textarea, input, or contenteditable element.
 * Preserves line breaks between <p> / <div> blocks in ProseMirror/contenteditable.
 */
export function readElementText(el: HTMLElement): string {
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) {
    return el.value;
  }
  if (typeof el.innerText === 'string') {
    return el.innerText;
  }
  // Fallback (e.g. jsdom where innerText may be undefined): join block children with newlines
  const blocks = el.querySelectorAll('p, div, li');
  if (blocks.length > 0) {
    return Array.from(blocks)
      .map((b) => b.textContent ?? '')
      .join('\n');
  }
  return el.textContent ?? '';
}

/**
 * Returns true if the editor has child nodes with non-empty textContent
 * that readElementText() could not extract.
 */
export function isElementUnreadable(el: HTMLElement): boolean {
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) {
    return false;
  }
  return readElementText(el).trim().length === 0 && el.childNodes.length > 0 && (el.textContent ?? '').trim().length > 0;
}

/**
 * Writes text back into a React-controlled input/textarea (via native value setter
 * + input event) or a contenteditable element (via execCommand('insertText') with
 * InputEvent fallback). Returns true if write-back verification succeeded.
 */
export function writeElementText(el: HTMLElement, text: string): boolean {
  if (el instanceof HTMLTextAreaElement) {
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
    if (setter) {
      setter.call(el, text);
    } else {
      el.value = text;
    }
    el.dispatchEvent(new Event('input', { bubbles: true }));
    return el.value === text;
  }

  if (el instanceof HTMLInputElement) {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    if (setter) {
      setter.call(el, text);
    } else {
      el.value = text;
    }
    el.dispatchEvent(new Event('input', { bubbles: true }));
    return el.value === text;
  }

  // Contenteditable path (ProseMirror / rich-textarea)
  el.focus();
  const selection = el.ownerDocument.getSelection();
  if (selection) {
    const range = el.ownerDocument.createRange();
    range.selectNodeContents(el);
    selection.removeAllRanges();
    selection.addRange(range);
  }

  let inserted = false;
  if (typeof el.ownerDocument.execCommand === 'function') {
    try {
      inserted = el.ownerDocument.execCommand('insertText', false, text);
    } catch {
      inserted = false;
    }
  }

  if (!inserted || readElementText(el).trim() !== text.trim()) {
    el.textContent = text;
    el.dispatchEvent(
      new InputEvent('input', {
        bubbles: true,
        inputType: 'insertText',
        data: text,
      }),
    );
  }

  return readElementText(el).trim() === text.trim();
}
