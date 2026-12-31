import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { Api, ApiFailure } from '../../core/api';

export interface ImageSearchHit {
  slug: string;
  name: string;
  name_bn?: string | null;
  image_url: string | null;
  price: string | null;
  score: number;
}

/** Friendly text for photos that cannot be searched with. */
export const PHOTO_PROBLEMS = {
  type: 'Please choose a JPEG, PNG or WebP photo.',
  size: 'That photo is too large. Please choose one under 20 MB.',
  unreadable: 'We could not read that photo. Please try a different one.',
} as const;

/** Friendly text for the failures the image-search endpoint can return. */
export function imageSearchError(err: unknown): string {
  const status = err instanceof ApiFailure ? err.status : 0;
  if (status === 429) return 'Too many photo searches. Please wait a minute and try again.';
  if (status === 415) return 'That image format is not supported. Use a JPEG, PNG or WebP photo.';
  if (status === 413) return 'That photo is too large. Try a smaller one or crop it.';
  if (status === 0) return 'Network error. Check your connection and try again.';
  return 'Photo search is unavailable right now. Please try again later.';
}

/** Open/closed state of the dialog plus the upload call. */
@Injectable({ providedIn: 'root' })
export class ImageSearchStore {
  private readonly api = inject(Api);
  readonly open = signal(false);

  show(): void {
    this.open.set(true);
  }

  close(): void {
    this.open.set(false);
  }

  async search(image: Blob): Promise<ImageSearchHit[]> {
    const form = new FormData();
    form.append('file', image, 'search.jpg');
    return firstValueFrom(this.api.post<ImageSearchHit[]>('/search/image', form));
  }
}
