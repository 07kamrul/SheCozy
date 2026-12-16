import { Injectable, afterNextRender, inject, signal } from '@angular/core';

import { parseIds, pushRecent } from './id-list';
import { BrowserStorage } from './storage';

export const RECENT_KEY = 'sc_recent';
export const RECENT_MAX = 12;

/** Last viewed product ids (newest first). Read after first render so SSR HTML matches hydration. */
@Injectable({ providedIn: 'root' })
export class RecentlyViewedStore {
  private readonly storage = inject(BrowserStorage);
  private readonly _ids = signal<readonly number[]>([]);
  readonly ids = this._ids.asReadonly();
  private loaded = false;

  constructor() {
    afterNextRender(() => this.load());
  }

  record(productId: number): void {
    this.load();
    const next = pushRecent(this._ids(), productId, RECENT_MAX);
    this._ids.set(next);
    this.storage.set(RECENT_KEY, JSON.stringify(next));
  }

  private load(): void {
    if (this.loaded) return;
    this.loaded = true;
    const stored = parseIds(this.storage.get(RECENT_KEY)).slice(0, RECENT_MAX);
    // Keep anything recorded before the first read finished.
    this._ids.update((current) => [...current, ...stored.filter((id) => !current.includes(id))].slice(0, RECENT_MAX));
  }
}
