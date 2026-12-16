import { PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import { CONSENT_KEY, ConsentStore } from './consent.store';

describe('ConsentStore', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: PLATFORM_ID, useValue: 'browser' }] });
  });

  it('starts unknown and persists acceptance', () => {
    const store = TestBed.inject(ConsentStore);
    expect(store.accepted()).toBe(false);
    store.accept();
    expect(store.accepted()).toBe(true);
    expect(localStorage.getItem(CONSENT_KEY)).toBe('accepted');
  });

  it('persists a decline and keeps analytics off', () => {
    const store = TestBed.inject(ConsentStore);
    store.decline();
    expect(store.accepted()).toBe(false);
    expect(store.state()).toBe('declined');
    expect(localStorage.getItem(CONSENT_KEY)).toBe('declined');
  });
});
