import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, from, switchMap, throwError } from 'rxjs';

import { API_BASE } from '@shecozy/core/api';
import { AdminAuth } from './admin-auth';

const NO_REFRESH_PATHS = ['/admin/auth/refresh', '/admin/auth/logout', '/admin/auth/login'];

/** Adds the staff bearer token; on 401 refreshes once and replays the request. */
export const adminAuthInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith(API_BASE)) return next(req);
  const auth = inject(AdminAuth);

  const withAuth = () => {
    const token = auth.token();
    return req.clone({
      withCredentials: true,
      setHeaders: token ? { Authorization: `Bearer ${token}` } : {},
    });
  };

  return next(withAuth()).pipe(
    catchError((err: unknown) => {
      const canRetry =
        err instanceof HttpErrorResponse &&
        err.status === 401 &&
        auth.token() !== null &&
        !NO_REFRESH_PATHS.some((p) => req.url.includes(p));
      if (!canRetry) return throwError(() => err);
      return from(auth.refresh()).pipe(
        switchMap((ok) => (ok ? next(withAuth()) : throwError(() => err))),
      );
    }),
  );
};
