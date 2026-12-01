/**
 * Ambient type declarations for Web APIs used by the image module.
 * These APIs exist in both browser main threads and Workers (via OffscreenCanvas),
 * so we declare them here rather than pulling in the full DOM lib.
 * Core never imports `document`, `window`, or `chrome.*`.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

declare global {
  interface ImageBitmap {
    readonly width: number;
    readonly height: number;
    close(): void;
  }

  interface Blob {
    readonly size: number;
    readonly type: string;
    arrayBuffer(): Promise<ArrayBuffer>;
    text(): Promise<string>;
    slice(start?: number, end?: number, contentType?: string): Blob;
  }

  interface AbortSignal {
    readonly aborted: boolean;
    addEventListener(type: string, listener: (...args: any[]) => void): void;
    removeEventListener(type: string, listener: (...args: any[]) => void): void;
  }

  class DOMException extends Error {
    constructor(message?: string, name?: string);
  }
}

export {};
