import type { SiteConfig } from './sites.js';
import { showImageFallbackBanner, showImageProgressBanner, showPasteBanner } from './ui.js';

const IMAGE_REDACT_TIMEOUT_MS = 15_000;
const bypassedInputs = new WeakSet<HTMLInputElement>();
const bypassedEvents = new WeakSet<Event>();

function dataUrlToFile(
  dataUrl: string,
  fileName: string,
  mimeType: string,
  lastModified: number,
): File {
  const parts = dataUrl.split(',');
  const header = parts[0] ?? '';
  const base64 = parts[1] ?? '';
  const mime = header.match(/:(.*?);/)?.[1] ?? mimeType ?? 'image/png';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new File([bytes], fileName, { type: mime, lastModified });
}

function dispatchSanitizedFile(
  file: File,
  targetEl: HTMLElement | null,
  sourceKind: 'paste' | 'drop' | 'input',
): void {
  if (sourceKind === 'input' && targetEl instanceof HTMLInputElement) {
    const dt = new DataTransfer();
    dt.items.add(file);
    targetEl.files = dt.files;
    bypassedInputs.add(targetEl);
    targetEl.dispatchEvent(new Event('input', { bubbles: true }));
    targetEl.dispatchEvent(new Event('change', { bubbles: true }));
  } else if (sourceKind === 'drop' && targetEl) {
    const dt = new DataTransfer();
    dt.items.add(file);
    const ev = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt });
    bypassedEvents.add(ev);
    targetEl.dispatchEvent(ev);
  } else if (sourceKind === 'paste' && targetEl) {
    const dt = new DataTransfer();
    dt.items.add(file);
    const ev = new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: dt });
    bypassedEvents.add(ev);
    targetEl.dispatchEvent(ev);
  }
}

/**
 * Intercepts image paste, drag-and-drop, and <input type="file"> changes on supported sites.
 * Redacts the image off-thread in the extension background first, then substitutes the sanitized file.
 */
export function setupImageInterception(_site: SiteConfig, isActive: () => boolean): void {
  // Image paste interception
  window.addEventListener(
    'paste',
    (event: ClipboardEvent) => {
      if (!isActive() || bypassedEvents.has(event)) return;
      const files = event.clipboardData?.files;
      if (!files || files.length === 0) return;

      const imageFile = Array.from(files).find((f) => f.type.startsWith('image/'));
      if (!imageFile) return;

      event.preventDefault();
      event.stopImmediatePropagation();
      void redactAndSubstitute(imageFile, event.target as HTMLElement | null, 'paste');
    },
    true,
  );

  // Drag-and-drop interception
  window.addEventListener(
    'drop',
    (event: DragEvent) => {
      if (!isActive() || bypassedEvents.has(event)) return;
      const files = event.dataTransfer?.files;
      if (!files || files.length === 0) return;

      const imageFile = Array.from(files).find((f) => f.type.startsWith('image/'));
      if (!imageFile) return;

      event.preventDefault();
      event.stopImmediatePropagation();
      void redactAndSubstitute(imageFile, event.target as HTMLElement | null, 'drop');
    },
    true,
  );

  // File input change interception (works for dynamically created hidden inputs too)
  window.addEventListener(
    'change',
    (event: Event) => {
      if (!isActive()) return;
      const input = event.target;
      if (!(input instanceof HTMLInputElement) || input.type !== 'file') return;
      if (bypassedInputs.has(input)) {
        bypassedInputs.delete(input);
        return;
      }

      const imageFile = Array.from(input.files ?? []).find((f) => f.type.startsWith('image/'));
      if (!imageFile) return;

      event.preventDefault();
      event.stopImmediatePropagation();
      void redactAndSubstitute(imageFile, input, 'input');
    },
    true,
  );
}

async function redactAndSubstitute(
  file: File,
  targetEl: HTMLElement | null,
  sourceKind: 'paste' | 'drop' | 'input',
): Promise<void> {
  const progress = showImageProgressBanner('PrivacyShield: Redacting image...');
  try {
    const arrayBuffer =
      typeof file.arrayBuffer === 'function'
        ? await file.arrayBuffer()
        : await new Promise<ArrayBuffer>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result as ArrayBuffer);
            reader.onerror = () => reject(new Error('FileReader arrayBuffer failed'));
            reader.readAsArrayBuffer(file);
          });
    const response = await Promise.race([
      chrome.runtime.sendMessage({
        type: 'REDACT_IMAGE',
        arrayBuffer,
        mimeType: file.type,
        fileName: file.name,
      }) as Promise<{ ok: boolean; boxCount?: number; dataUrl?: string; error?: string }>,
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Image redaction timed out (>15s)')), IMAGE_REDACT_TIMEOUT_MS),
      ),
    ]);

    progress.close();

    if (!response?.ok || !response.dataUrl) {
      throw new Error(response?.error ?? 'Image redaction failed');
    }

    const sanitizedFile = dataUrlToFile(
      response.dataUrl,
      file.name,
      'image/png',
      file.lastModified || Date.now(),
    );

    dispatchSanitizedFile(sanitizedFile, targetEl, sourceKind);

    const count = response.boxCount ?? 0;
    if (count > 0) {
      showPasteBanner(count, () => {
        dispatchSanitizedFile(file, targetEl, sourceKind);
      });
    }
  } catch (err) {
    progress.close();
    const reason = err instanceof Error ? err.message : 'Image redaction failed';
    showImageFallbackBanner(
      reason,
      () => dispatchSanitizedFile(file, targetEl, sourceKind),
      () => {
        if (sourceKind === 'input' && targetEl instanceof HTMLInputElement) {
          targetEl.value = '';
        }
      },
    );
  }
}