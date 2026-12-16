import { DOCUMENT } from '@angular/common';
import { Injectable, afterNextRender, inject } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';

import { BrowserStorage } from './storage';

export const REF_KEY = 'sc_ref';
const REF_PATTERN = /^[A-Za-z0-9]{3,20}$/;

export function parseRefCode(value: string | null | undefined): string | null {
  const code = (value ?? '').trim();
  return REF_PATTERN.test(code) ? code : null;
}

/** Remembers `?ref=CODE` from affiliate links so checkout can credit the affiliate. */
@Injectable({ providedIn: 'root' })
export class AffiliateRef {
  private readonly storage = inject(BrowserStorage);
  private readonly doc = inject(DOCUMENT);

  constructor() {
    const router = inject(Router);
    afterNextRender(() => {
      this.captureFrom(this.doc.location?.search ?? '');
      router.events
        .pipe(filter((e) => e instanceof NavigationEnd))
        .subscribe((e) => this.captureFrom((e as NavigationEnd).urlAfterRedirects.split('?')[1] ?? ''));
    });
  }

  code(): string | null {
    return parseRefCode(this.storage.get(REF_KEY));
  }

  private captureFrom(query: string): void {
    const code = parseRefCode(new URLSearchParams(query).get('ref'));
    if (code) this.storage.set(REF_KEY, code);
  }
}
