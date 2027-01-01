import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { Api } from '@shecozy/core/api';
import { StaffTokenPair, StaffUser } from './admin.types';

export const WILDCARD_PERMISSION = '*';

/** Pure helper so templates, guards and tests share one rule. */
export function hasPermission(
  granted: readonly string[],
  required: string | null | undefined,
): boolean {
  if (!required) return true;
  return granted.includes(WILDCARD_PERMISSION) || granted.includes(required);
}

/**
 * Staff session: access token lives in memory only; the refresh token is the HttpOnly
 * `sc_staff_refresh` cookie set by /admin/auth/login and rotated by /admin/auth/refresh. The shop is on the
 * same address and has a cookie of its own, so staff can be signed in to both.
 */
@Injectable({ providedIn: 'root' })
export class AdminAuth {
  private readonly api = inject(Api);
  private accessToken: string | null = null;
  private refreshing: Promise<boolean> | null = null;

  private readonly _user = signal<StaffUser | null>(null);
  readonly user = this._user.asReadonly();
  readonly isLoggedIn = computed(() => this._user()?.kind === 'staff');
  readonly permissions = computed(() => this._user()?.permissions ?? []);

  token(): string | null {
    return this.accessToken;
  }

  can(permission: string | null | undefined): boolean {
    return hasPermission(this.permissions(), permission);
  }

  async login(identifier: string, password: string): Promise<void> {
    const pair = await firstValueFrom(
      this.api.post<StaffTokenPair>('/admin/auth/login', { identifier, password }),
    );
    this.accessToken = pair.access_token;
    await this.loadMe();
  }

  /** Restores a session on app start from the refresh cookie. */
  async restore(): Promise<void> {
    if (await this.refresh()) await this.loadMe().catch(() => this.clear());
  }

  /** Single-flight refresh: concurrent 401s share one request. */
  refresh(): Promise<boolean> {
    this.refreshing ??= firstValueFrom(this.api.post<StaffTokenPair>('/admin/auth/refresh', {}))
      .then((pair) => {
        if (pair.user.kind !== 'staff') throw new Error('Not a staff session');
        this.accessToken = pair.access_token;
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

  /** Fails, and stays signed in, when the server does not answer: the refresh cookie would still work. */
  async logout(): Promise<void> {
    await firstValueFrom(this.api.post('/admin/auth/logout', {}));
    this.clear();
  }

  /** /admin/auth/me carries the permission list (with "*" for super admins). */
  private async loadMe(): Promise<void> {
    this._user.set(await firstValueFrom(this.api.get<StaffUser>('/admin/auth/me')));
  }

  private clear(): void {
    this.accessToken = null;
    this._user.set(null);
  }
}
