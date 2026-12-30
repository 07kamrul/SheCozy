/** The server keeps no more pixels than this on the longest side. */
const MAX_SIDE = 1600;
const SMALL_ENOUGH_BYTES = 1_000_000;
const JPEG_QUALITY = 0.92;

export interface Size {
  width: number;
  height: number;
}

/** The size of a picture after scaling it down, never up, until both sides are at most `max`. */
export function fitWithin(width: number, height: number, max: number): Size {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

/**
 * Makes a large phone photo small before it is sent, so that many photos upload quickly on mobile data.
 * Other files are returned as they are.
 */
export async function shrinkPhoto(file: File): Promise<File> {
  if (file.type !== 'image/jpeg' || file.size <= SMALL_ENOUGH_BYTES) return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const { width, height } = fitWithin(bitmap.width, bitmap.height, MAX_SIDE);
    const canvas = Object.assign(document.createElement('canvas'), { width, height });
    const context = canvas.getContext('2d');
    if (!context) return file;
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY),
    );
    return blob ? new File([blob], file.name, { type: blob.type }) : file;
  } catch {
    return file; // the browser cannot read it, so let the server say what is wrong with it
  }
}
