import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { Api, ApiFailure } from '../../core/api';
import { Message } from '../../core/i18n/message';
import { SEARCH_PROBLEMS, SEARCH_UNAVAILABLE } from './image-search.text';

export interface ImageSearchHit {
  slug: string;
  name: string;
  name_bn?: string | null;
  image_url: string | null;
  price: string | null;
  score: number;
}

/** What to tell the shopper when the search itself failed. */
export function imageSearchError(err: unknown): Message {
  const status = err instanceof ApiFailure ? err.status : 0;
  return SEARCH_PROBLEMS[status] ?? SEARCH_UNAVAILABLE;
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
