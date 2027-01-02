import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { API_BASE, Api, ApiFailure, errorMessage, isNotFound } from './api';

const BANGLA = /[\u0980-\u09ff]/;

describe('what the API says when something goes wrong', () => {
  let server: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    server = TestBed.inject(HttpTestingController);
  });

  function failureOf(body: unknown, status: number): ApiFailure {
    let failure: unknown;
    TestBed.inject(Api)
      .get('/orders')
      .subscribe({ error: (err: unknown) => (failure = err) });
    const request = server.expectOne(`${API_BASE}/orders`);
    if (status) request.flush(body as object, { status, statusText: 'Failed' });
    else request.error(new ProgressEvent('error'));
    expect(failure).toBeInstanceOf(ApiFailure);
    return failure as ApiFailure;
  }

  it('is passed on in both languages, with the code and the details', () => {
    const error = {
      code: 'OUT_OF_STOCK',
      message: 'Only 2 available',
      message_bn: 'মাত্র ২টি আছে।',
      details: { available: 2 },
    };
    const failure = failureOf({ success: false, data: null, error }, 409);

    expect(errorMessage(failure)).toEqual({ en: error.message, bn: error.message_bn });
    expect([failure.code, failure.status, failure.details]).toEqual([
      'OUT_OF_STOCK',
      409,
      { available: 2 },
    ]);
  });

  it('is never English only, also when the answer has no Bangla', () => {
    const error = { code: 'NOT_FOUND', message: 'Order not found', details: null };
    const failure = failureOf({ success: false, data: null, error }, 404);

    expect(errorMessage(failure).en).toBe('Order not found');
    expect(errorMessage(failure).bn).toMatch(BANGLA);
    expect(isNotFound(failure)).toBe(true);
  });

  it('tells a lost connection from a broken server', () => {
    const offline = errorMessage(failureOf(null, 0));
    const broken = errorMessage(failureOf('<h1>Bad gateway</h1>', 502));

    expect(offline.en).toBe('Network error. Check your connection.');
    expect(offline.bn).toMatch(/ইন্টারনেট/);
    expect(broken.en).toBe('Something went wrong. Please try again.');
    expect(broken.bn).not.toBe(offline.bn);
  });

  it('has a text for an error that did not come from the API', () => {
    expect(errorMessage(new HttpErrorResponse({ status: 500 }))).toEqual(errorMessage(null));
    expect(errorMessage(null).bn).toMatch(BANGLA);
    expect(isNotFound(null)).toBe(false);
  });
});
