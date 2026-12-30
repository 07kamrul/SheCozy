import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { REQUEST, REQUEST_CONTEXT, inject } from '@angular/core';
import { catchError, from, switchMap, throwError } from 'rxjs';

import { API_BASE } from './api';
import { AuthStore } from './auth.store';
import { BrowserStorage } from './storage';

export const CART_TOKEN_KEY = 'sc_cart';
const NO_REFRESH_PATHS = ['/auth/refresh', '/auth/otp/', '/auth/logout'];

/** The shopper a page is drawn for, as seen by the web server (server.ts). */
export interface PageVisitor {
  ip: string;
}

/** What the API gets to know about a shopper when the browser asks it directly. */
function visitorHeaders(request: Request, visitor: PageVisitor | null): Record<string, string> {
  const agent = request.headers.get('user-agent');
  return {
    ...(visitor?.ip ? { 'X-Forwarded-For': visitor.ip } : {}),
    ...(agent ? { 'User-Agent': agent } : {}),
  };
}

/**
 * During SSR the request URL must be absolute. The browser uses same-origin `/api/v1`
 * (proxied to FastAPI by the dev server / reverse proxy); the server uses SC_API_ORIGIN.
 * It also says who the page is for, so that "viewing now" counts shoppers instead of web servers.
 */
export const apiOriginInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith(API_BASE)) return next(req);
  const serverRequest = inject(REQUEST, { optional: true });
  if (!serverRequest) return next(req);
  const origin = (globalThis as { process?: { env: Record<string, string | undefined> } }).process
    ?.env['SC_API_ORIGIN'];
  const visitor = inject(REQUEST_CONTEXT, { optional: true }) as PageVisitor | null;
  return next(
    req.clone({
      url: (origin ?? 'http://localhost:8000') + req.url,
      setHeaders: visitorHeaders(serverRequest, visitor),
    }),
  );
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
