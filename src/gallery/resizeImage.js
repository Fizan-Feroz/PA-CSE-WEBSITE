// Browser image resize: decode a File/Blob with createImageBitmap, fit it
// into `max` with the shared fitSize helper, and re-encode as JPEG.

import { fitSize } from './fitSize.js';

export async function resizeImage(file, max = 1600, quality = 0.82) {
  if (!(file instanceof Blob)) {
    throw new TypeError('resizeImage: file must be a Blob');
  }
  if (typeof max !== 'number' || !Number.isFinite(max) || max <= 0) {
    throw new TypeError('resizeImage: max must be a positive finite number');
  }
  if (typeof quality !== 'number' || !Number.isFinite(quality) || quality < 0 || quality > 1) {
    throw new TypeError('resizeImage: quality must be a number between 0 and 1');
  }

  // Non-image files make createImageBitmap reject.
  const bitmap = await createImageBitmap(file);
  try {
    const { width, height } = fitSize(bitmap.width, bitmap.height, max);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('resizeImage: 2d canvas context unavailable');
    }
    ctx.drawImage(bitmap, 0, 0, width, height);
    return { dataUrl: canvas.toDataURL('image/jpeg', quality), width, height };
  } finally {
    if (typeof bitmap.close === 'function') {
      bitmap.close();
    }
  }
}
