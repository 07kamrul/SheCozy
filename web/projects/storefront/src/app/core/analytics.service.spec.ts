import { PLATFORM_ID, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { Analytics } from './analytics.service';
import { ConsentStore } from './consent.store';
import { DEFAULT_SETTINGS, SettingsStore } from './settings.store';

type W = { gtag?: (...a: unknown[]) => void; fbq?: { queue?: unknown[] } & ((...a: unknown[]) => void); dataLayer?: unknown[]; _fbq?: unknown };
const win = window as unknown as W;
const purchase = { type: 'purchase', transactionId: 'SC1', value: 100, items: [] } as never;

function setup() {
  const settings = signal({ ...DEFAULT_SETTINGS, ga4_measurement_id: 'G-TEST1', meta_pixel_id: '123456789' });
  TestBed.configureTestingModule({
    providers: [
      { provide: PLATFORM_ID, useValue: 'browser' },
      { provide: SettingsStore, useValue: { settings } },
    ],
  });
  const consent = TestBed.inject(ConsentStore);
  const analytics = TestBed.inject(Analytics);
  const load = () => (analytics as unknown as { load(): void }).load();
  return { consent, analytics, load };
}

describe('Analytics', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.resetTestingModule();
    delete win.gtag;
    delete win.fbq;
    delete win._fbq;
    delete win.dataLayer;
    vi.spyOn(document.head, 'appendChild').mockImplementation(((el: Node) => el) as never);
  });

  it('does not burn the purchase dedupe key without consent and sends after acceptance', () => {
    const { consent, analytics } = setup();
    analytics.trackPurchaseOnce(purchase);
    expect(sessionStorage.getItem('sc_purchase_SC1')).toBeNull();
    consent.accept();
    TestBed.tick();
    expect(sessionStorage.getItem('sc_purchase_SC1')).toBe('1');
  });

  it('queues a pending purchase once even if called repeatedly', () => {
    const { consent, analytics, load } = setup();
    analytics.trackPurchaseOnce(purchase);
    analytics.trackPurchaseOnce(purchase);
    consent.accept();
    TestBed.tick();
    load();
    const purchases = (win.dataLayer ?? []).filter((a) => (a as unknown[])[0] === 'event' && (a as unknown[])[1] === 'purchase');
    expect(purchases.length).toBe(1);
  });

  it('does not resend a purchase already recorded this session', () => {
    const { consent, analytics, load } = setup();
    consent.accept();
    TestBed.tick();
    load();
    analytics.trackPurchaseOnce(purchase);
    analytics.trackPurchaseOnce(purchase);
    const purchases = (win.dataLayer ?? []).filter((a) => (a as unknown[])[1] === 'purchase');
    expect(purchases.length).toBe(1);
  });

  it('loads gtag with default consent denied, then grants', () => {
    const { consent, load } = setup();
    consent.accept();
    TestBed.tick();
    load();
    const calls = (win.dataLayer ?? []).map((a) => [...(a as unknown[])].slice(0, 2));
    const iDefault = calls.findIndex((c) => c[0] === 'consent' && c[1] === 'default');
    const iConfig = calls.findIndex((c) => c[0] === 'config');
    const iUpdate = calls.findIndex((c) => c[0] === 'consent' && c[1] === 'update');
    expect(iDefault).toBeGreaterThanOrEqual(0);
    expect(iDefault).toBeLessThan(iConfig);
    expect(iUpdate).toBeGreaterThan(iConfig);
  });

  it('revokes consent on withdrawal and stops tracking', () => {
    const { consent, analytics, load } = setup();
    consent.accept();
    TestBed.tick();
    load();
    const gtag = vi.spyOn(win, 'gtag' as never) as unknown as ReturnType<typeof vi.fn>;
    const fbqCalls: unknown[][] = [];
    const realFbq = win.fbq!;
    win.fbq = Object.assign((...a: unknown[]) => void fbqCalls.push(a), realFbq);
    consent.decline();
    TestBed.tick();
    expect(gtag).toHaveBeenCalledWith('consent', 'update', expect.objectContaining({ analytics_storage: 'denied', ad_storage: 'denied' }));
    expect(fbqCalls).toContainEqual(['consent', 'revoke']);
    gtag.mockClear();
    analytics.track({ type: 'search', term: 'x' });
    expect(gtag).not.toHaveBeenCalled();
  });

  it('grants consent again after re-acceptance without reloading scripts', () => {
    const { consent, load } = setup();
    consent.accept();
    TestBed.tick();
    load();
    consent.decline();
    TestBed.tick();
    const gtag = vi.spyOn(win, 'gtag' as never) as unknown as ReturnType<typeof vi.fn>;
    consent.accept();
    TestBed.tick();
    expect(gtag).toHaveBeenCalledWith('consent', 'update', expect.objectContaining({ analytics_storage: 'granted' }));
  });

  it('uses the standard Meta Pixel bootstrap so early events stay in fbq.queue', () => {
    const { consent, load } = setup();
    consent.accept();
    TestBed.tick();
    load();
    const fbq = win.fbq!;
    expect(fbq.queue!.length).toBeGreaterThanOrEqual(2);
    expect((fbq as unknown as { loaded: boolean }).loaded).toBe(true);
    expect((fbq as unknown as { version: string }).version).toBe('2.0');
    expect((fbq as unknown as { push: unknown }).push).toBe(fbq);
    expect(win._fbq).toBe(fbq);
  });
});
