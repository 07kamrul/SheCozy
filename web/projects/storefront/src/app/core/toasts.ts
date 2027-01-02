import { Injectable, inject, signal } from '@angular/core';

import { I18nStore } from './i18n.store';
import { Message } from './i18n/message';

export interface Toast {
  id: number;
  kind: 'success' | 'error' | 'info';
  text: string;
}

const TOAST_MS = 3500;

@Injectable({ providedIn: 'root' })
export class Toasts {
  private readonly i18n = inject(I18nStore);
  private nextId = 1;
  private readonly _items = signal<Toast[]>([]);
  readonly items = this._items.asReadonly();

  success(text: string | Message): void {
    this.push('success', text);
  }

  error(text: string | Message): void {
    this.push('error', text);
  }

  info(text: string | Message): void {
    this.push('info', text);
  }

  dismiss(id: number): void {
    this._items.update((list) => list.filter((t) => t.id !== id));
  }

  private push(kind: Toast['kind'], words: string | Message): void {
    const id = this.nextId++;
    const text = this.i18n.say(words);
    this._items.update((list) => [...list.slice(-2), { id, kind, text }]);
    setTimeout(() => this.dismiss(id), TOAST_MS);
  }
}
