import { TestBed } from '@angular/core/testing';

import { Shipment, StatusEvent } from '../core/api.types';
import { LINE_ICONS } from './icon-paths';
import { OrderTimelineComponent } from './order-timeline';

const event = (to_status: string, note: string | null = null): StatusEvent => ({
  from_status: null,
  to_status,
  note,
  created_at: '2026-01-05T04:30:00Z',
});

describe('OrderTimelineComponent', () => {
  function show(history: StatusEvent[], shipments: Shipment[] = []): HTMLElement {
    const fixture = TestBed.createComponent(OrderTimelineComponent);
    fixture.componentRef.setInput('history', history);
    fixture.componentRef.setInput('shipments', shipments);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }
  const isTicked = (step: Element): boolean =>
    step.querySelector('path')?.getAttribute('d') === LINE_ICONS.check;

  it.each(['pending', 'on_hold', 'confirmed', 'processing', 'shipped', 'delivered'])(
    'ticks off %s',
    (status) => {
      const [step] = show([event(status)]).querySelectorAll('li');
      expect(isTicked(step)).toBe(true);
      expect(step.querySelector('.text-success')).not.toBeNull();
    },
  );

  it.each(['cancelled', 'returned', 'delivery_failed'])(
    'does not tick off %s as if it went well',
    (status) => {
      const [step] = show([event(status)]).querySelectorAll('li');
      expect(isTicked(step)).toBe(false);
      expect(step.querySelector('.text-error')).not.toBeNull();
      expect(step.querySelector('.text-success')).toBeNull();
    },
  );

  it('tells the steps in the order they happened, with the note of the shop', () => {
    const steps = show([event('pending'), event('delivery_failed', 'Nobody was home')]);
    const texts = [...steps.querySelectorAll('li')].map((li) => li.textContent);
    expect(texts[0]).toContain('Order placed');
    expect(texts[1]).toContain('Delivery attempt failed');
    expect(texts[1]).toContain('Nobody was home');
  });

  it('shows the tracking number of the courier', () => {
    const shipment = { id: 1, courier: 'pathao', tracking_code: 'DP123', status: 'in_transit' };
    const text = show([], [shipment]).textContent;
    expect(text).toContain('DP123');
    expect(text).toContain('in transit');
  });

  it('shows nothing before anything has happened', () => {
    expect(show([]).textContent?.trim()).toBe('');
  });
});
