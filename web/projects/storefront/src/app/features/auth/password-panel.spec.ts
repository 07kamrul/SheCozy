import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { ApiFailure } from '../../core/api';
import { AuthStore } from '../../core/auth.store';
import { Toasts } from '../../core/toasts';
import { PasswordPanelComponent } from './password-panel';

const CODE_INPUT = '[autocomplete=one-time-code]';

function setup() {
  const auth = {
    requestOtp: vi.fn((_phone: string, _purpose: string) => of({ expires_in: 300, debug_code: null })),
    register: vi.fn((_input: object) => of({})),
  };
  TestBed.configureTestingModule({ providers: [{ provide: AuthStore, useValue: auth }] });
  const fixture = TestBed.createComponent(PasswordPanelComponent);
  const root: HTMLElement = fixture.nativeElement;
  const signedIn = vi.fn();
  fixture.componentInstance.signedIn.subscribe(signedIn);
  const click = async (text: string) => {
    const button = [...root.querySelectorAll('button')].find((b) => b.textContent?.includes(text));
    if (!button) throw new Error(`No "${text}" button in: ${root.textContent}`);
    button.click();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const input = (selector: string) => root.querySelector<HTMLInputElement>(selector);
  const type = (selector: string, value: string) => {
    const field = input(selector)!;
    field.value = value;
    field.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  fixture.detectChanges();
  return { auth, signedIn, click, input, type };
}

/** Fills the form and moves on to the code step. */
async function setupWithCodeSent() {
  const panel = setup();
  await panel.click('Create account');
  panel.type('[autocomplete=name]', 'Rima Akter');
  panel.type('[type=tel]', '01711111111');
  panel.type('[type=email]', 'taken@example.com');
  panel.type('[type=password]', 'longenough');
  await panel.click('Create account');
  return panel;
}

describe('password panel registration', () => {
  it('texts a code first and does not create the account yet', async () => {
    const { auth, input } = await setupWithCodeSent();

    expect(auth.requestOtp).toHaveBeenCalledExactlyOnceWith('+8801711111111', 'register');
    expect(auth.register).not.toHaveBeenCalled();
    expect(input(CODE_INPUT)).not.toBeNull();
  });

  it('moves to the code field, which a scrolled-down page would otherwise hide', async () => {
    const { input } = await setupWithCodeSent();

    expect(document.activeElement).toBe(input(CODE_INPUT));
  });

  it('does not send the form without a 6-digit code', async () => {
    const { auth, click } = await setupWithCodeSent();

    await click('Create account');

    expect(auth.register).not.toHaveBeenCalled();
  });

  it.each(['123456', '১২৩৪৫৬'])('creates the account with the code %s and signs in', async (code) => {
    const { auth, signedIn, click, type } = await setupWithCodeSent();

    type(CODE_INPUT, code);
    await click('Create account');

    expect(auth.register).toHaveBeenCalledExactlyOnceWith({
      full_name: 'Rima Akter',
      phone: '+8801711111111',
      code: '123456',
      email: 'taken@example.com',
      password: 'longenough',
    });
    expect(signedIn).toHaveBeenCalledOnce();
  });

  it('lets the shopper correct a taken email without another text', async () => {
    const { auth, signedIn, click, input, type } = await setupWithCodeSent();
    const message = 'An account with this phone or email already exists';
    auth.register.mockReturnValueOnce(throwError(() => new ApiFailure('ACCOUNT_EXISTS', message, 409)));
    type(CODE_INPUT, '123456');
    await click('Create account');
    expect(TestBed.inject(Toasts).items().map((toast) => toast.text)).toEqual([message]);
    expect(signedIn).not.toHaveBeenCalled();

    await click('Change details');
    type('[type=email]', 'rima@example.com');
    await click('Create account');

    expect(auth.requestOtp).toHaveBeenCalledOnce();
    expect(input(CODE_INPUT)?.value).toBe('123456');
    await click('Create account');
    expect(auth.register).toHaveBeenLastCalledWith(expect.objectContaining({ email: 'rima@example.com' }));
    expect(signedIn).toHaveBeenCalledOnce();
  });

  it('texts a new code when the number changes', async () => {
    const { auth, click, input, type } = await setupWithCodeSent();
    type(CODE_INPUT, '123456');

    await click('Change details');
    type('[type=tel]', '01822222222');
    await click('Create account');

    expect(auth.requestOtp).toHaveBeenLastCalledWith('+8801822222222', 'register');
    expect(input(CODE_INPUT)?.value).toBe('');
  });

  it('texts a new code when asked to resend', async () => {
    const { auth, click, input, type } = await setupWithCodeSent();
    type(CODE_INPUT, '123456');

    await click('Resend code');

    expect(auth.requestOtp).toHaveBeenCalledTimes(2);
    expect(input(CODE_INPUT)?.value).toBe('');
  });
});
