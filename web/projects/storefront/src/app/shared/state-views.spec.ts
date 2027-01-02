import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { I18nStore } from '../core/i18n.store';
import { EmptyStateComponent, ErrorStateComponent } from './state-views';

describe('EmptyStateComponent', () => {
  it('shows an icon, the text and a way on', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(EmptyStateComponent);
    fixture.componentRef.setInput('title', 'Your wishlist is empty');
    fixture.componentRef.setInput('icon', 'heart');
    fixture.componentRef.setInput('ctaLink', '/shop');
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('sc-icon svg')).not.toBeNull();
    expect(element.textContent).toContain('Your wishlist is empty');
    expect(element.querySelector('a')?.getAttribute('href')).toBe('/shop');
  });
});

describe('ErrorStateComponent', () => {
  it('says what went wrong in the language of the shopper, also after a change of language', async () => {
    const fixture = TestBed.createComponent(ErrorStateComponent);
    const words = (): string =>
      (fixture.nativeElement as HTMLElement).querySelector('p')!.textContent!;
    await fixture.whenStable();
    expect(words()).toBe('Could not load this content.');

    TestBed.inject(I18nStore).set('bn');
    await fixture.whenStable();
    expect(words()).toBe('এই অংশটি লোড করা যায়নি।');

    fixture.componentRef.setInput('message', { en: 'Product not found', bn: 'পণ্যটি পাওয়া যায়নি।' });
    await fixture.whenStable();
    expect(words()).toBe('পণ্যটি পাওয়া যায়নি।');
  });
});
