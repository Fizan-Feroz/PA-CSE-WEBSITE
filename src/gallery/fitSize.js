// Aspect-preserving fit helper for gallery image sizing.
// Contract: returns integer {width, height}, never upscales (the output
// never exceeds the source dimensions), keeps the aspect ratio as closely
// as integer rounding allows, and every dimension is at least 1.

export function fitSize(width, height, max) {
  if (typeof width !== 'number' || !Number.isFinite(width) || width <= 0) {
    throw new TypeError('fitSize: width must be a positive finite number');
  }
  if (typeof height !== 'number' || !Number.isFinite(height) || height <= 0) {
    throw new TypeError('fitSize: height must be a positive finite number');
  }
  if (typeof max !== 'number' || !Number.isFinite(max) || max <= 0) {
    throw new TypeError('fitSize: max must be a positive finite number');
  }

  // Scale that brings the bounding box down to `max`; never upscale.
  const scale = Math.min(max / width, max / height, 1);

  let outWidth = Math.max(1, Math.round(width * scale));
  let outHeight = Math.max(1, Math.round(height * scale));

  // Never upscale: the result cannot exceed the source's integer ceiling.
  const sourceMaxWidth = Math.max(1, Math.floor(width));
  const sourceMaxHeight = Math.max(1, Math.floor(height));
  outWidth = Math.min(outWidth, sourceMaxWidth);
  outHeight = Math.min(outHeight, sourceMaxHeight);

  // And it must fit within `max`.
  const maxSide = Math.max(1, Math.floor(max));
  outWidth = Math.min(outWidth, maxSide);
  outHeight = Math.min(outHeight, maxSide);

  return { width: outWidth, height: outHeight };
}
