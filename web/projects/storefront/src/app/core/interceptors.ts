import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { REQUEST, inject } from '@angular/core';
import { catchError, from, switchMap, throwError } from 'rxjs';

import { API_BASE } from './api';
import { AuthStore } from './auth.store';
import { BrowserStorage } from './storage';

export const CART_TOKEN_KEY = 'sc_cart';
const NO_REFRESH_PATHS = ['/auth/refresh', '/auth/otp/', '/auth/logout'];

/**
 * During SSR the request URL must be absolute. The browser uses same-origin `/api/v1`
 * (proxied to FastAPI by the dev server / reverse proxy); the server uses SC_API_ORIGIN.
 */
export const apiOriginInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith(API_BASE)) return next(req);
  const serverRequest = inject(REQUEST, { optional: true });
  if (!serverRequest) return next(req);
  const origin = (globalThis as { process?: { env: Record<string, string | undefined> } }).process
    ?.env['SC_API_ORIGIN'];
  return next(req.clone({ url: (origin ?? 'http://localhost:8000') + req.url }));
};

/** Adds bearer token + guest cart token; on 401 refreshes once and replays. */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.includes(API_BASE)) return next(req);
  const auth = inject(AuthStore);
  const storage = inject(BrowserStorage);

  const withHeaders = () => {
    const headers: Record<string, string> = {};
    const token = auth.token();
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const cartToken = storage.get(CART_TOKEN_KEY);
    if (cartToken) headers['X-Cart-Token'] = cartToken;
    return req.clone({ setHeaders: headers, withCredentials: true });
  };

  return next(withHeaders()).pipe(
    catchError((err: unknown) => {
      const canRetry =
        err instanceof HttpErrorResponse &&
        err.status === 401 &&
        auth.token() !== null &&
        !NO_REFRESH_PATHS.some((p) => req.url.includes(p));
      if (!canRetry) return throwError(() => err);
      return from(auth.refresh()).pipe(
        switchMap((ok) => (ok ? next(withHeaders()) : throwError(() => err))),
      );
    }),
  );
};
