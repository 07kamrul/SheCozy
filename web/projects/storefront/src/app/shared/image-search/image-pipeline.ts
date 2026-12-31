import {
  JPEG_QUALITY,
  MAX_DIMENSION,
  MAX_UPLOAD_BYTES,
  Rect,
  fitWithin,
  fullCrop,
} from './image-math';

const RETRY_QUALITIES = [JPEG_QUALITY, 0.7, 0.55, 0.4] as const;

/** Browser-only helpers: decode a file, downscale it, crop it and encode a JPEG under 3MB. */
export async function decodeToCanvas(file: Blob): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(file);
  try {
    const size = fitWithin({ w: bitmap.width, h: bitmap.height }, MAX_DIMENSION);
    const canvas = document.createElement('canvas');
    canvas.width = size.w;
    canvas.height = size.h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas is not available');
    ctx.drawImage(bitmap, 0, 0, size.w, size.h);
    return canvas;
  } finally {
    bitmap.close();
  }
}

function toJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Encoding failed'))),
      'image/jpeg',
      quality,
    ),
  );
}

export async function cropToJpeg(source: HTMLCanvasElement, crop: Rect): Promise<Blob> {
  const out = document.createElement('canvas');
  out.width = Math.max(1, Math.round(crop.w));
  out.height = Math.max(1, Math.round(crop.h));
  const ctx = out.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available');
  ctx.drawImage(source, crop.x, crop.y, crop.w, crop.h, 0, 0, out.width, out.height);
  let blob = await toJpeg(out, RETRY_QUALITIES[0]);
  for (const quality of RETRY_QUALITIES.slice(1)) {
    if (blob.size <= MAX_UPLOAD_BYTES) break;
    blob = await toJpeg(out, quality);
  }
  return blob;
}

/** A whole photo made small enough for the server, which refuses what most phones take. */
export async function shrinkToJpeg(file: Blob): Promise<Blob> {
  const canvas = await decodeToCanvas(file);
  return cropToJpeg(canvas, fullCrop({ w: canvas.width, h: canvas.height }));
}
