import { Component, PLATFORM_ID, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { InViewDirective } from './in-view.directive';

type Callback = (entries: Partial<IntersectionObserverEntry>[]) => void;

let lastCallback: Callback | null = null;
const disconnect = vi.fn();

class FakeObserver {
  constructor(cb: Callback) {
    lastCallback = cb;
  }
  observe = vi.fn();
  disconnect = disconnect;
}

@Component({
  imports: [InViewDirective],
  template: `<div (scInView)="visible.set($event)"></div>`,
})
class HostComponent {
  readonly visible = signal<boolean | null>(null);
}

describe('InViewDirective', () => {
  beforeEach(() => {
    lastCallback = null;
    disconnect.mockClear();
    vi.stubGlobal('IntersectionObserver', FakeObserver);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('emits whether the element is on screen', async () => {
    const fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
    lastCallback!([{ isIntersecting: false }]);
    expect(fixture.componentInstance.visible()).toBe(false);
    lastCallback!([{ isIntersecting: true }]);
    expect(fixture.componentInstance.visible()).toBe(true);
  });

  it('disconnects the observer when destroyed', async () => {
    const fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
    fixture.destroy();
    expect(disconnect).toHaveBeenCalled();
  });

  it('does nothing during server rendering', async () => {
    TestBed.configureTestingModule({ providers: [{ provide: PLATFORM_ID, useValue: 'server' }] });
    const fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
    expect(lastCallback).toBeNull();
  });
});
