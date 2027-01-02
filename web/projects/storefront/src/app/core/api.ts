import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, throwError } from 'rxjs';

import { ApiError, ApiResponse, Paged } from './api.types';
import { Message } from './i18n/message';

export const API_BASE = '/api/v1';

const SOMETHING_WRONG: Message = {
  en: 'Something went wrong. Please try again.',
  bn: 'কোনো একটা সমস্যা হয়েছে। আবার চেষ্টা করুন।',
};
const NO_CONNECTION: Message = {
  en: 'Network error. Check your connection.',
  bn: 'নেটওয়ার্কে সমস্যা হয়েছে। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।',
};

/** Error surfaced to components: always has a user-presentable message. */
export class ApiFailure extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
    readonly details: Record<string, unknown> = {},
    readonly messageBn: string = SOMETHING_WRONG.bn,
  ) {
    super(message);
  }
}

function toFailure(err: unknown): ApiFailure {
  if (err instanceof ApiFailure) return err;
  if (err instanceof HttpErrorResponse) {
    const body = err.error as Partial<ApiResponse<unknown>> | null;
    const apiErr: ApiError | null | undefined = body?.error;
    if (apiErr)
      return new ApiFailure(
        apiErr.code,
        apiErr.message,
        err.status,
        apiErr.details ?? {},
        apiErr.message_bn || undefined,
      );
    if (err.status === 0)
      return new ApiFailure('NETWORK', NO_CONNECTION.en, 0, {}, NO_CONNECTION.bn);
    return new ApiFailure('HTTP_' + err.status, SOMETHING_WRONG.en, err.status);
  }
  return new ApiFailure('UNKNOWN', SOMETHING_WRONG.en, 0);
}

type Query = Record<
  string,
  string | number | boolean | null | undefined | readonly (string | number)[]
>;

function toParams(query?: Query): HttpParams {
  let params = new HttpParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value === null || value === undefined || value === '') continue;
    params = params.set(key, Array.isArray(value) ? value.join(',') : String(value));
  }
  return params;
}

/** Thin wrapper over HttpClient that unwraps the `{success, data, error, meta}` envelope. */
@Injectable({ providedIn: 'root' })
export class Api {
  private readonly http = inject(HttpClient);

  get<T>(path: string, query?: Query): Observable<T> {
    return this.http.get<ApiResponse<T>>(API_BASE + path, { params: toParams(query) }).pipe(
      map((r) => r.data as T),
      catchError((e) => throwError(() => toFailure(e))),
    );
  }

  getPaged<T>(path: string, query?: Query): Observable<Paged<T>> {
    return this.http.get<ApiResponse<T>>(API_BASE + path, { params: toParams(query) }).pipe(
      map((r) => ({ items: r.data as T, meta: r.meta ?? { page: 1, limit: 0, total: 0 } })),
      catchError((e) => throwError(() => toFailure(e))),
    );
  }

  post<T>(path: string, body: unknown = {}, headers?: Record<string, string>): Observable<T> {
    return this.http
      .post<ApiResponse<T>>(API_BASE + path, body, { headers, withCredentials: true })
      .pipe(
        map((r) => r.data as T),
        catchError((e) => throwError(() => toFailure(e))),
      );
  }

  patch<T>(path: string, body: unknown): Observable<T> {
    return this.http.patch<ApiResponse<T>>(API_BASE + path, body).pipe(
      map((r) => r.data as T),
      catchError((e) => throwError(() => toFailure(e))),
    );
  }

  put<T>(path: string, body: unknown): Observable<T> {
    return this.http.put<ApiResponse<T>>(API_BASE + path, body).pipe(
      map((r) => r.data as T),
      catchError((e) => throwError(() => toFailure(e))),
    );
  }

  delete<T>(path: string): Observable<T> {
    return this.http.delete<ApiResponse<T>>(API_BASE + path).pipe(
      map((r) => r.data as T),
      catchError((e) => throwError(() => toFailure(e))),
    );
  }
}

/** What to tell the shopper about an error. */
export function errorMessage(err: unknown): Message {
  return err instanceof ApiFailure ? { en: err.message, bn: err.messageBn } : SOMETHING_WRONG;
}

/** The API answered that there is no such thing, e.g. a product that was taken off the shop. */
export function isNotFound(err: unknown): boolean {
  return err instanceof ApiFailure && err.status === 404;
}
