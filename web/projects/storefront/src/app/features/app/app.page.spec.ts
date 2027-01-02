import { Title } from '@angular/platform-browser';
import { TestBed } from '@angular/core/testing';

import { I18nStore } from '../../core/i18n.store';
import { PwaInstallStore } from '../../core/pwa-install.store';
import { wordsOf } from '../../testing/words-of';
import { AppPage } from './app.page';

describe('AppPage', () => {
  it('explains in the language of the shopper how to put the shop on the home screen', async () => {
    const pwa = { canInstall: () => false };
    TestBed.configureTestingModule({ providers: [{ provide: PwaInstallStore, useValue: pwa }] });
    const fixture = TestBed.createComponent(AppPage);
    const root = fixture.nativeElement as HTMLElement;
    const read = (selector: string): string => wordsOf(root.querySelector(selector));
    await fixture.whenStable();
    expect(read('h1')).toBe('Get the SheCozy app');
    expect(read('p.mt-6')).toContain('You can add SheCozy to your home screen');

    TestBed.inject(I18nStore).set('bn');
    await fixture.whenStable();
    const name = TestBed.inject(I18nStore).storeName();
    expect(read('h1')).toBe(`${name} অ্যাপ নিন`);
    expect(read('p.mt-6')).toContain(`ব্রাউজারের মেনু থেকে ${name} হোম স্ক্রিনে যোগ করতে পারেন`);
    expect(TestBed.inject(Title).getTitle()).toBe(`অ্যাপ নিন | ${name}`);
  });
});
