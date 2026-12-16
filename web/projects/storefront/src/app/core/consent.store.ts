import { Injectable, afterNextRender, computed, inject, signal } from '@angular/core';

import { BrowserStorage } from './storage';

export const CONSENT_KEY = 'sc_consent';
export type ConsentState = 'unknown' | 'accepted' | 'declined';

/** Cookie/analytics consent, persisted in localStorage. Read after first render (SSR-safe). */
@Injectable({ providedIn: 'root' })
export class ConsentStore {
  private readonly storage = inject(BrowserStorage);
  private readonly _state = signal<ConsentState>('unknown');
  private readonly _loaded = signal(false);
  private readonly _reopened = signal(false);

  readonly state = this._state.asReadonly();
  readonly accepted = computed(() => this._state() === 'accepted');
  /** Show the banner only after the stored choice has been read in the browser. */
  readonly needsChoice = computed(() => this._loaded() && this._state() === 'unknown');
  /** The banner is visible: first visit, or the visitor reopened it from "Cookie settings". */
  readonly choosing = computed(() => this.needsChoice() || this._reopened());

  constructor() {
    afterNextRender(() => {
      const saved = this.storage.get(CONSENT_KEY);
      if (saved === 'accepted' || saved === 'declined') this._state.set(saved);
      this._loaded.set(true);
    });
  }

  accept(): void {
    this.choose('accepted');
  }

  decline(): void {
    this.choose('declined');
  }

  /** Lets the visitor change or withdraw a previous choice. */
  reopen(): void {
    this._reopened.set(true);
  }

  private choose(state: ConsentState): void {
    this._reopened.set(false);
    this._state.set(state);
    this.storage.set(CONSENT_KEY, state);
  }
}
