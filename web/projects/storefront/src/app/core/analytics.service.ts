import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { Injectable, Injector, PLATFORM_ID, effect, inject, untracked } from '@angular/core';

import { AnalyticsEvent, toGa4, toPixel } from './analytics-events';
import { ConsentStore } from './consent.store';
import { SettingsStore } from './settings.store';

const IDLE_LOAD_MS = 3000;
const MAX_QUEUE = 50;
const INTERACTION_EVENTS = ['pointerdown', 'keydown', 'scroll', 'touchstart'] as const;
const ID_PATTERN = /^[A-Za-z0-9_-]{4,32}$/;
const PURCHASE_KEY_PREFIX = 'sc_purchase_';

type Gtag = (...args: unknown[]) => void;
type Fbq = ((...args: unknown[]) => void) & {
  queue: unknown[];
  callMethod?: (...a: unknown[]) => void;
  push: unknown;
  loaded: boolean;
  version: string;
};
interface AnalyticsWindow {
  dataLayer?: unknown[];
  gtag?: Gtag;
  fbq?: Fbq;
  _fbq?: Fbq;
}
type PurchaseEvent = Extract<AnalyticsEvent, { type: 'purchase' }>;

const CONSENT_DENIED = {
  ad_storage: 'denied',
  analytics_storage: 'denied',
  ad_user_data: 'denied',
  ad_personalization: 'denied',
} as const;
const CONSENT_GRANTED = {
  ad_storage: 'granted',
  analytics_storage: 'granted',
  ad_user_data: 'granted',
  ad_personalization: 'granted',
} as const;

/**
 * GA4 + Meta Pixel. Nothing loads on the server, before consent, or before the first user
 * interaction / 3s idle. Events fired earlier are queued and replayed once scripts are set up.
 */
@Injectable({ providedIn: 'root' })
export class Analytics {
  private readonly injector = inject(Injector);
  private readonly doc = inject(DOCUMENT);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  private queue: AnalyticsEvent[] = [];
  private ready = false;
  private loaded = false;
  private pendingPurchases: readonly PurchaseEvent[] = [];
  private scheduled = false;
  private ga4Id = '';
  private pixelId = '';

  constructor() {
    if (!this.isBrowser) return;
    effect(() => {
      const accepted = this.injector.get(ConsentStore).accepted();
      const settings = this.injector.get(SettingsStore).settings();
      untracked(() => (accepted ? this.onGranted(settings) : this.onRevoked()));
    });
  }

  track(event: AnalyticsEvent): void {
    if (!this.isBrowser || !this.injector.get(ConsentStore).accepted()) return;
    if (this.ready) this.send(event);
    else if (this.queue.length < MAX_QUEUE) this.queue = [...this.queue, event];
  }

  /**
   * Fires `purchase` at most once per order code per browser session. Without consent the event is
   * parked (deduped by order) and sent if the visitor accepts later; the dedupe key is only written
   * once the event is actually handed to `track`.
   */
  trackPurchaseOnce(event: PurchaseEvent): void {
    if (!this.isBrowser) return;
    if (!this.injector.get(ConsentStore).accepted()) {
      if (!this.pendingPurchases.some((p) => p.transactionId === event.transactionId))
        this.pendingPurchases = [...this.pendingPurchases, event];
      return;
    }
    const key = PURCHASE_KEY_PREFIX + event.transactionId;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, '1');
    } catch {
      // sessionStorage blocked: prefer a possible duplicate over losing the sale.
    }
    this.track(event);
  }

  private onGranted(s: { ga4_measurement_id: string; meta_pixel_id: string }): void {
    this.ga4Id = ID_PATTERN.test(s.ga4_measurement_id) ? s.ga4_measurement_id : '';
    this.pixelId = /^\d{5,20}$/.test(s.meta_pixel_id) ? s.meta_pixel_id : '';
    if (this.loaded) this.regrant();
    else if (this.ga4Id || this.pixelId) this.scheduleLoad();
    const pending = this.pendingPurchases;
    this.pendingPurchases = [];
    pending.forEach((e) => this.trackPurchaseOnce(e));
  }

  private onRevoked(): void {
    this.queue = [];
    if (!this.loaded) return;
    this.ready = false;
    const win = this.doc.defaultView as unknown as AnalyticsWindow | null;
    win?.gtag?.('consent', 'update', CONSENT_DENIED);
    win?.fbq?.('consent', 'revoke');
  }

  private regrant(): void {
    const win = this.doc.defaultView as unknown as AnalyticsWindow | null;
    win?.gtag?.('consent', 'update', CONSENT_GRANTED);
    win?.fbq?.('consent', 'grant');
    this.ready = true;
  }

  private scheduleLoad(): void {
    if (this.scheduled) return;
    this.scheduled = true;
    const win = this.doc.defaultView;
    if (!win) return;
    const start = () => {
      INTERACTION_EVENTS.forEach((e) => win.removeEventListener(e, start));
      clearTimeout(timer);
      this.load();
    };
    const timer = setTimeout(start, IDLE_LOAD_MS);
    INTERACTION_EVENTS.forEach((e) => win.addEventListener(e, start, { once: true, passive: true }));
  }

  private load(): void {
    if (this.ready || this.loaded) return;
    if (!this.injector.get(ConsentStore).accepted()) {
      this.scheduled = false;
      return;
    }
    const win = this.doc.defaultView as unknown as AnalyticsWindow | null;
    if (!win) return;
    if (this.ga4Id) this.loadGa4(win);
    if (this.pixelId) this.loadPixel(win);
    this.loaded = true;
    this.ready = true;
    const pending = this.queue;
    this.queue = [];
    pending.forEach((e) => this.send(e));
  }

  private loadGa4(win: AnalyticsWindow): void {
    win.dataLayer = win.dataLayer ?? [];
    const layer = win.dataLayer;
    // gtag.js only understands `arguments` objects in the dataLayer, not arrays.
    win.gtag = function () {
      // eslint-disable-next-line prefer-rest-params
      layer.push(arguments);
    };
    win.gtag('consent', 'default', CONSENT_DENIED);
    win.gtag('js', new Date());
    win.gtag('config', this.ga4Id, { anonymize_ip: true });
    win.gtag('consent', 'update', CONSENT_GRANTED);
    this.addScript(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(this.ga4Id)}`);
  }

  private loadPixel(win: AnalyticsWindow): void {
    const fbq = win.fbq ?? bootstrapFbq(win);
    fbq('init', this.pixelId);
    fbq('track', 'PageView');
    this.addScript('https://connect.facebook.net/en_US/fbevents.js');
  }

  private addScript(src: string): void {
    const el = this.doc.createElement('script');
    el.async = true;
    el.src = src;
    this.doc.head.appendChild(el);
  }

  private send(event: AnalyticsEvent): void {
    const win = this.doc.defaultView as unknown as AnalyticsWindow | null;
    if (!win) return;
    if (this.ga4Id && win.gtag) {
      const m = toGa4(event);
      win.gtag('event', m.name, m.params);
    }
    if (this.pixelId && win.fbq) {
      const m = toPixel(event);
      win.fbq('track', m.name, m.params);
    }
  }
}

/** Meta's standard `fbq` stub: calls queue until fbevents.js loads and replaces `callMethod`. */
function bootstrapFbq(win: AnalyticsWindow): Fbq {
  const n = function (...args: unknown[]) {
    if (n.callMethod) n.callMethod(...args);
    else n.queue.push(args);
  } as Fbq;
  if (!win._fbq) win._fbq = n;
  n.push = n;
  n.loaded = true;
  n.version = '2.0';
  n.queue = [];
  win.fbq = n;
  return n;
}
