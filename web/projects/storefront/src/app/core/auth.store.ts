import { Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Observable, firstValueFrom, tap } from 'rxjs';

import { Api } from './api';
import { clearServiceWorkerDataCaches } from './sw-cache';
import { SocialAuthInput, TokenPair, User } from './api.types';

/**
 * Access token lives in memory only (XSS can't read it from storage); the refresh token
 * is an HttpOnly `sc_refresh` cookie set by the API, so a page reload restores the
 * session via `restore()`.
 */
@Injectable({ providedIn: 'root' })
export class AuthStore {
  private readonly api = inject(Api);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  private readonly _user = signal<User | null>(null);
  private readonly _ready = signal(false);
  private accessToken: string | null = null;
  private refreshing: Promise<boolean> | null = null;

  readonly user = this._user.asReadonly();
  readonly isLoggedIn = computed(() => this._user() !== null);
  /** True once the initial session restore attempt has finished (browser only). */
  readonly ready = this._ready.asReadonly();

  token(): string | null {
    return this.accessToken;
  }

  requestOtp(
    phone: string,
    purpose: 'login' | 'checkout' | 'reset',
  ): Observable<{ expires_in: number; debug_code: string | null }> {
    return this.api.post('/auth/otp/request', { phone, purpose });
  }

  verifyLogin(phone: string, code: string, fullName?: string): Observable<TokenPair> {
    return this.api
      .post<TokenPair>('/auth/otp/verify', {
        phone,
        code,
        purpose: 'login',
        full_name: fullName || null,
      })
      .pipe(tap((pair) => this.applyTokens(pair)));
  }

  loginWithPassword(identifier: string, password: string): Observable<TokenPair> {
    return this.api
      .post<TokenPair>('/auth/login', { identifier, password })
      .pipe(tap((pair) => this.applyTokens(pair)));
  }

  register(input: {
    full_name: string;
    phone: string;
    email?: string | null;
    password: string;
  }): Observable<TokenPair> {
    return this.api.post<TokenPair>('/auth/register', input).pipe(tap((pair) => this.applyTokens(pair)));
  }

  /** After `requestOtp(phone, 'reset')`. */
  resetPassword(phone: string, code: string, newPassword: string): Observable<unknown> {
    return this.api.post('/auth/password/reset', { phone, code, new_password: newPassword });
  }

  loginWithSocial(input: SocialAuthInput): Observable<TokenPair> {
    return this.api.post<TokenPair>('/auth/social', input).pipe(tap((pair) => this.applyTokens(pair)));
  }

  verifyCheckout(phone: string, code: string): Observable<{ otp_token: string }> {
    return this.api.post('/auth/otp/checkout-verify', { phone, code, purpose: 'checkout' });
  }

  /** Called once on app start in the browser. */
  async restore(): Promise<void> {
    if (!this.isBrowser) return;
    await this.refresh();
    this._ready.set(true);
  }

  /** Single-flight refresh: concurrent 401s share one refresh request. */
  refresh(): Promise<boolean> {
    this.refreshing ??= firstValueFrom(this.api.post<TokenPair>('/auth/refresh', {}))
      .then((pair) => {
        this.applyTokens(pair);
        return true;
      })
      .catch(() => {
        this.clear();
        return false;
      })
      .finally(() => {
        this.refreshing = null;
      });
    return this.refreshing;
  }

  async logout(): Promise<void> {
    try {
      await firstValueFrom(this.api.post('/auth/logout', {}));
    } finally {
      this.clear();
      if (this.isBrowser) void clearServiceWorkerDataCaches();
    }
  }

  setUser(user: User): void {
    this._user.set(user);
  }

  private applyTokens(pair: TokenPair): void {
    this.accessToken = pair.access_token;
    this._user.set(pair.user);
  }

  private clear(): void {
    this.accessToken = null;
    this._user.set(null);
  }
}
