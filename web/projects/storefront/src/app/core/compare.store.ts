import { Injectable, afterNextRender, computed, inject, signal } from '@angular/core';

import { parseIds, toggleLimited } from './id-list';
import { BrowserStorage } from './storage';
import { Toasts } from './toasts';
import { I18nStore } from './i18n.store';

export const COMPARE_KEY = 'sc_compare';
export const COMPARE_MAX = 4;

/** Up to four products to compare side by side, kept in localStorage. */
@Injectable({ providedIn: 'root' })
export class CompareStore {
  private readonly storage = inject(BrowserStorage);
  private readonly toasts = inject(Toasts);
  private readonly i18n = inject(I18nStore);

  private readonly _ids = signal<readonly number[]>([]);
  readonly ids = this._ids.asReadonly();
  readonly count = computed(() => this._ids().length);
  private loaded = false;

  constructor() {
    afterNextRender(() => this.load());
  }

  has(productId: number): boolean {
    return this._ids().includes(productId);
  }

  toggle(productId: number): void {
    this.load();
    const { ids, full } = toggleLimited(this._ids(), productId, COMPARE_MAX);
    if (full) {
      this.toasts.info(this.i18n.t('compare.full'));
      return;
    }
    this.save(ids);
  }

  remove(productId: number): void {
    this.save(this._ids().filter((id) => id !== productId));
  }

  clear(): void {
    this.save([]);
  }

  /** Drops the products the shop no longer has. */
  keepOnly(existing: readonly number[]): void {
    const ids = this._ids().filter((id) => existing.includes(id));
    if (ids.length < this.count()) this.save(ids);
  }

  private save(ids: readonly number[]): void {
    this._ids.set(ids);
    this.storage.set(COMPARE_KEY, JSON.stringify(ids));
  }

  private load(): void {
    if (this.loaded) return;
    this.loaded = true;
    const stored = parseIds(this.storage.get(COMPARE_KEY)).slice(0, COMPARE_MAX);
    this._ids.update((current) => [...current, ...stored.filter((id) => !current.includes(id))].slice(0, COMPARE_MAX));
  }
}
