import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { IconComponent } from './icon';
import { RiskBadgeComponent, StatusBadgeComponent, statusTone } from './ui';

describe('admin shared UI primitives', () => {
  it('renders readable status labels and semantic tones', () => {
    const fixture = TestBed.createComponent(StatusBadgeComponent);
    fixture.componentRef.setInput('value', 'partially_received');
    fixture.detectChanges();

    const badge = (fixture.nativeElement as HTMLElement).querySelector('span')!;
    expect(badge.textContent?.trim()).toBe('partially received');
    expect(statusTone('delivered')).toContain('success');
    expect(statusTone('delivery_failed')).toContain('error');
    expect(statusTone('pending')).toContain('warning');
  });

  it('buckets risk scores into low, medium, and high severity styles', () => {
    const fixture = TestBed.createComponent(RiskBadgeComponent);
    fixture.componentRef.setInput('score', 10);
    fixture.componentRef.setInput('prefix', 'Risk');
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent?.replace(/\s+/g, ' ').trim()).toBe('Risk 10');
    expect(el.querySelector('span')?.className).toContain('success');

    fixture.componentRef.setInput('score', 45);
    fixture.detectChanges();
    expect(el.querySelector('span')?.className).toContain('warning');

    fixture.componentRef.setInput('score', 75);
    fixture.detectChanges();
    expect(el.querySelector('span')?.className).toContain('error');
  });

  it('renders accessible inline SVG icons without external font requests', () => {
    const fixture = TestBed.createComponent(IconComponent);
    fixture.componentRef.setInput('name', 'dashboard');
    fixture.componentRef.setInput('size', 20);
    fixture.detectChanges();

    const svg = (fixture.nativeElement as HTMLElement).querySelector('svg')!;
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.getAttribute('width')).toBe('20');
    expect(svg.querySelector('path')?.getAttribute('d')).toBeTruthy();
  });
});
