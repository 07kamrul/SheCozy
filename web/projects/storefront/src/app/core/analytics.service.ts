import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { Injectable, Injector, PLATFORM_ID, effect, inject } from '@angular/core';

import { AnalyticsEvent, toGa4, toPixel } from './analytics-events';
import { ConsentStore } from './consent.store';
import { SettingsStore } from './settings.store';

const IDLE_LOAD_MS = 3000;
const MAX_QUEUE = 50;
const INTERACTION_EVENTS = ['pointerdown', 'keydown', 'scroll', 'touchstart'] as const;
const ID_PATTERN = /^[A-Za-z0-9_-]{4,32}$/;
const PURCHASE_KEY_PREFIX = 'sc_purchase_';

type Gtag = (...args: unknown[]) => void;
type Fbq = ((...args: unknown[]) => void) & { queue?: unknown[]; callMethod?: (...a: unknown[]) => void };
interface AnalyticsWindow {
  dataLayer?: unknown[];
  gtag?: Gtag;
  fbq?: Fbq;
  _fbq?: Fbq;
}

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
  private scheduled = false;
  private ga4Id = '';
  private pixelId = '';

  constructor() {
    if (!this.isBrowser) return;
    effect(() => {
      if (!this.injector.get(ConsentStore).accepted()) return;
      const s = this.injector.get(SettingsStore).settings();
      this.ga4Id = ID_PATTERN.test(s.ga4_measurement_id) ? s.ga4_measurement_id : '';
      this.pixelId = /^\d{5,20}$/.test(s.meta_pixel_id) ? s.meta_pixel_id : '';
      if (this.ga4Id || this.pixelId) this.scheduleLoad();
    });
  }

  track(event: AnalyticsEvent): void {
    if (!this.isBrowser || !this.injector.get(ConsentStore).accepted()) return;
    if (this.ready) this.send(event);
    else if (this.queue.length < MAX_QUEUE) this.queue = [...this.queue, event];
  }

  /** Fires `purchase` at most once per order code per browser session. */
  trackPurchaseOnce(event: Extract<AnalyticsEvent, { type: 'purchase' }>): void {
    if (!this.isBrowser) return;
    const key = PURCHASE_KEY_PREFIX + event.transactionId;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, '1');
    } catch {
      // sessionStorage blocked: prefer a possible duplicate over losing the sale.
    }
    this.track(event);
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
    if (this.ready) return;
    const win = this.doc.defaultView as unknown as AnalyticsWindow | null;
    if (!win) return;
    if (this.ga4Id) this.loadGa4(win);
    if (this.pixelId) this.loadPixel(win);
    this.ready = true;
    const pending = this.queue;
    this.queue = [];
    pending.forEach((e) => this.send(e));
  }

  private loadGa4(win: AnalyticsWindow): void {
    win.dataLayer = win.dataLayer ?? [];
    win.gtag = (...args: unknown[]) => void win.dataLayer!.push(args);
    win.gtag('js', new Date());
    win.gtag('config', this.ga4Id, { anonymize_ip: true });
    this.addScript(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(this.ga4Id)}`);
  }

  private loadPixel(win: AnalyticsWindow): void {
    const fbq: Fbq = ((...args: unknown[]) => {
      if (fbq.callMethod) fbq.callMethod(...args);
      else (fbq.queue ??= []).push(args);
    }) as Fbq;
    win.fbq = fbq;
    win._fbq = fbq;
    fbq.queue = [];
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
