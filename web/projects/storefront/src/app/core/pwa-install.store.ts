import { DestroyRef, Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { DOCUMENT, isPlatformBrowser } from '@angular/common';

import { BrowserStorage } from './storage';

export const INSTALL_DISMISSED_KEY = 'sc_install_dismissed';
export const INSTALL_SNOOZE_MS = 14 * 24 * 60 * 60 * 1000;

/** The non-standard event Chromium fires when the PWA can be installed. */
export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/** Show the banner only when installable and not dismissed within the snooze window. */
export function shouldShowInstallPrompt(canInstall: boolean, dismissedAt: number | null, now: number): boolean {
  if (!canInstall) return false;
  return dismissedAt === null || now - dismissedAt >= INSTALL_SNOOZE_MS;
}

@Injectable({ providedIn: 'root' })
export class PwaInstallStore {
  private readonly storage = inject(BrowserStorage);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private deferred: BeforeInstallPromptEvent | null = null;

  private readonly _canInstall = signal(false);
  private readonly _dismissedAt = signal<number | null>(null);
  readonly canInstall = this._canInstall.asReadonly();
  readonly showBanner = computed(() => shouldShowInstallPrompt(this._canInstall(), this._dismissedAt(), Date.now()));

  constructor() {
    if (!this.isBrowser) return;
    const stored = Number(this.storage.get(INSTALL_DISMISSED_KEY));
    this._dismissedAt.set(Number.isFinite(stored) && stored > 0 ? stored : null);
    const win = inject(DOCUMENT).defaultView;
    if (!win) return;
    const onPrompt = (e: Event) => {
      e.preventDefault();
      this.deferred = e as BeforeInstallPromptEvent;
      this._canInstall.set(true);
    };
    const onInstalled = () => this.clearPrompt();
    win.addEventListener('beforeinstallprompt', onPrompt);
    win.addEventListener('appinstalled', onInstalled);
    inject(DestroyRef).onDestroy(() => {
      win.removeEventListener('beforeinstallprompt', onPrompt);
      win.removeEventListener('appinstalled', onInstalled);
    });
  }

  async install(): Promise<void> {
    const event = this.deferred;
    if (!event) return;
    await event.prompt();
    await event.userChoice;
    this.clearPrompt();
  }

  dismiss(): void {
    const now = Date.now();
    this._dismissedAt.set(now);
    this.storage.set(INSTALL_DISMISSED_KEY, String(now));
  }

  private clearPrompt(): void {
    this.deferred = null;
    this._canInstall.set(false);
  }
}
