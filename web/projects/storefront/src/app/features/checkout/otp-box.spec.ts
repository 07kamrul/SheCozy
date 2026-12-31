import { TestBed } from '@angular/core/testing';

import { I18nStore } from '../../core/i18n.store';
import { OtpBoxComponent } from './otp-box';

describe('OtpBoxComponent', () => {
  async function open(language: 'en' | 'bn'): Promise<HTMLElement> {
    TestBed.inject(I18nStore).set(language);
    const fixture = TestBed.createComponent(OtpBoxComponent);
    fixture.componentRef.setInput('code', '');
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }
  const words = (box: HTMLElement): string => {
    const field = box.querySelector('input')!;
    return [box.textContent, field.placeholder, field.getAttribute('aria-label')].join(' ');
  };

  it('is all in English for an English shopper', async () => {
    const text = words(await open('en'));
    expect(text).toContain('Resend code');
    expect(text).toContain('Verification code');
    expect(text).not.toMatch(/[\u0980-\u09FF]/);
  });

  it('is all in Bangla for a Bangla shopper', async () => {
    expect(words(await open('bn'))).not.toMatch(/[A-Za-z]/);
  });

  it('can neither check nor send a code while an answer is on its way', async () => {
    const fixture = TestBed.createComponent(OtpBoxComponent);
    fixture.componentRef.setInput('code', '123456');
    fixture.componentRef.setInput('busy', true);
    await fixture.whenStable();
    const buttons = (fixture.nativeElement as HTMLElement).querySelectorAll('button');
    expect([...buttons].map((button) => button.disabled)).toEqual([true, true]);
  });
});
