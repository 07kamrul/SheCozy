import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { ConsentStore } from '../core/consent.store';
import { PageContext } from '../core/page-context';
import { PwaInstallStore } from '../core/pwa-install.store';
import { ConsentBannerComponent } from './consent-banner';
import { InstallPromptComponent } from './install-prompt';
import { ToastHostComponent } from './toast-host';

const POPUPS: readonly [string, Type<unknown>][] = [
  ['the offer to install the app', InstallPromptComponent],
  ['the question about cookies', ConsentBannerComponent],
  ['a message', ToastHostComponent],
];

describe('what pops up at the bottom of a phone', () => {
  it.each(POPUPS)('moves %s above the bar with the total', async (_name, component) => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: PwaInstallStore, useValue: { showBanner: () => true } },
        { provide: ConsentStore, useValue: { needsChoice: () => true } },
      ],
    });
    const fixture = TestBed.createComponent(component);
    await fixture.whenStable();
    const box = (fixture.nativeElement as HTMLElement).querySelector('.fixed')!;
    expect(box.classList).toContain('bottom-20');

    TestBed.inject(PageContext).stickyBarVisible.set(true);
    await fixture.whenStable();

    expect(box.classList).toContain('bottom-36');
    expect(box.classList).not.toContain('bottom-20');
  });
});
