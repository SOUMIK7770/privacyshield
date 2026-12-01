import type { Box, CanvasAdapter, ImageBox, ImageRedactFill } from './types.js';

const SOLID_COLOR = '#1e1e1e';
const PIXELATE_BLOCK = 8;

function padBox(box: Box, pad: number, maxW: number, maxH: number): Box {
  const x = Math.max(0, box.x - pad);
  const y = Math.max(0, box.y - pad);
  return {
    x,
    y,
    width: Math.min(maxW - x, box.width + pad * 2),
    height: Math.min(maxH - y, box.height + pad * 2),
  };
}

function pixelateRegion(canvas: CanvasAdapter, box: Box): void {
  const imgData = canvas.getImageData(box.x, box.y, box.width, box.height);
  const { data, width, height } = imgData;
  const block = PIXELATE_BLOCK;

  for (let by = 0; by < height; by += block) {
    for (let bx = 0; bx < width; bx += block) {
      const bw = Math.min(block, width - bx);
      const bh = Math.min(block, height - by);
      let r = 0, g = 0, b = 0, count = 0;

      for (let dy = 0; dy < bh; dy++) {
        for (let dx = 0; dx < bw; dx++) {
          const idx = ((by + dy) * width + (bx + dx)) * 4;
          r += data[idx] ?? 0;
          g += data[idx + 1] ?? 0;
          b += data[idx + 2] ?? 0;
          count++;
        }
      }

      r = Math.round(r / count);
      g = Math.round(g / count);
      b = Math.round(b / count);

      for (let dy = 0; dy < bh; dy++) {
        for (let dx = 0; dx < bw; dx++) {
          const idx = ((by + dy) * width + (bx + dx)) * 4;
          data[idx] = r;
          data[idx + 1] = g;
          data[idx + 2] = b;
        }
      }
    }
  }

  canvas.putImageData(imgData, box.x, box.y);
}

function blurRegion(canvas: CanvasAdapter, box: Box): void {
  // Box blur approximation (3-pass for near-Gaussian, using a single-pass here for speed)
  const imgData = canvas.getImageData(box.x, box.y, box.width, box.height);
  const { data, width, height } = imgData;
  const radius = 6;
  const copy = new Uint8ClampedArray(data);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let r = 0, g = 0, b = 0, count = 0;
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          const ny = y + dy;
          const nx = x + dx;
          if (ny >= 0 && ny < height && nx >= 0 && nx < width) {
            const idx = (ny * width + nx) * 4;
            r += copy[idx] ?? 0;
            g += copy[idx + 1] ?? 0;
            b += copy[idx + 2] ?? 0;
            count++;
          }
        }
      }
      const idx = (y * width + x) * 4;
      data[idx] = Math.round(r / count);
      data[idx + 1] = Math.round(g / count);
      data[idx + 2] = Math.round(b / count);
    }
  }

  canvas.putImageData(imgData, box.x, box.y);
}

/**
 * Applies redaction fill to all boxes on the canvas.
 * Default is SOLID because Gaussian blur is partially reversible.
 */
export function applyRedactFill(
  canvas: CanvasAdapter,
  boxes: readonly ImageBox[],
  fill: ImageRedactFill = 'solid',
  padPx = 6,
): void {
  const maxW = canvas.width;
  const maxH = canvas.height;

  for (const box of boxes) {
    const padded = padBox(box, padPx, maxW, maxH);
    if (padded.width <= 0 || padded.height <= 0) continue;

    switch (fill) {
      case 'solid':
        canvas.fillRect(padded.x, padded.y, padded.width, padded.height, SOLID_COLOR);
        break;
      case 'pixelate':
        pixelateRegion(canvas, padded);
        break;
      case 'blur':
        blurRegion(canvas, padded);
        break;
    }
  }
}
