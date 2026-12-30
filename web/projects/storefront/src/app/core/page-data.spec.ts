import { ApplicationRef, Component, PLATFORM_ID, TransferState, makeStateKey } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Observable, of } from 'rxjs';

import { PageData, onceFromServer } from './page-data';

const KEY = makeStateKey<string>('home');

describe('PageData', () => {
  let requests = 0;
  const load = new Observable<string>((reader) => {
    requests += 1;
    reader.next('fresh');
    reader.complete();
  });

  function create(platform: 'server' | 'browser'): { data: PageData; state: TransferState } {
    TestBed.configureTestingModule({ providers: [{ provide: PLATFORM_ID, useValue: platform }] });
    return { data: TestBed.inject(PageData), state: TestBed.inject(TransferState) };
  }

  /** What a reader gets without waiting. */
  function now(source: Observable<string>): string | undefined {
    let value: string | undefined;
    source.subscribe((v) => (value = v));
    return value;
  }

  beforeEach(() => (requests = 0));

  it('puts what the server loaded into the page', () => {
    const { data, state } = create('server');
    expect(now(data.handOver('home', load))).toBe('fresh');
    expect(state.get(KEY, null)).toBe('fresh');
  });

  it('gives it back in the browser at once and without a request', () => {
    const { data, state } = create('browser');
    state.set(KEY, 'from the server');
    expect(now(data.handOver('home', load))).toBe('from the server');
    expect(requests).toBe(0);
  });

  it('uses it only once, then asks again', () => {
    const { data, state } = create('browser');
    state.set(KEY, 'from the server');
    const home = data.handOver('home', load);
    now(home);
    expect(now(home)).toBe('fresh');
  });

  it('asks again when the page has been open for a while', async () => {
    const { data, state } = create('browser');
    state.set(KEY, 'from the server');
    await TestBed.inject(ApplicationRef).whenStable();
    expect(now(data.handOver('home', load))).toBe('fresh');
  });

  it('loads normally when the server sent nothing', () => {
    expect(now(create('browser').data.handOver('home', load))).toBe('fresh');
  });
});

describe('onceFromServer', () => {
  @Component({ template: '' })
  class PageComponent {
    readonly id = onceFromServer('product');
  }

  it('drops the answer after the first drawing, so another product never shows the first one', async () => {
    const state = TestBed.inject(TransferState);
    const key = makeStateKey<string>('product');
    state.set(key, 'Cotton Bra');
    const fixture = TestBed.createComponent(PageComponent);
    expect(fixture.componentInstance.id).toBe('product');
    expect(state.hasKey(key)).toBe(true);
    await fixture.whenStable();
    expect(state.hasKey(key)).toBe(false);
  });

  it('keeps the answer on the server, which writes it into the page', async () => {
    TestBed.configureTestingModule({ providers: [{ provide: PLATFORM_ID, useValue: 'server' }] });
    const state = TestBed.inject(TransferState);
    const key = makeStateKey<string>('product');
    state.set(key, 'Cotton Bra');
    await TestBed.createComponent(PageComponent).whenStable();
    expect(state.hasKey(key)).toBe(true);
  });
});
