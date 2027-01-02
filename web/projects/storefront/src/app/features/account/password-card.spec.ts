import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { of, throwError } from 'rxjs';

import { AuthStore } from '../../core/auth.store';
import { Toasts } from '../../core/toasts';
import { PasswordCardComponent } from './password-card';

describe('PasswordCardComponent', () => {
  const auth = {
    user: signal({ phone: '+8801712345678' }),
    requestOtp: vi.fn(() => of({ expires_in: 300, debug_code: null })),
    resetPassword: vi.fn(() => of(null)),
    loginWithPassword: vi.fn(() => of({})),
  };
  let fixture: ComponentFixture<PasswordCardComponent>;

  beforeEach(async () => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({ providers: [{ provide: AuthStore, useValue: auth }] });
    fixture = TestBed.createComponent(PasswordCardComponent);
    await fixture.whenStable();
  });

  async function send(values: Record<string, string> = {}): Promise<void> {
    const root = fixture.nativeElement as HTMLElement;
    for (const [field, value] of Object.entries(values)) {
      const input = root.querySelector<HTMLInputElement>(`input[autocomplete=${field}]`)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    }
    root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await fixture.whenStable();
  }

  it.each(['123456', '১২৩৪৫৬'])(
    'sets the password with the code %s and signs in again',
    async (code) => {
      await send();
      expect(auth.requestOtp).toHaveBeenCalledWith('+8801712345678', 'reset');
      await send({ 'one-time-code': code, 'new-password': 'long-enough' });
      expect(auth.resetPassword).toHaveBeenCalledWith('+8801712345678', '123456', 'long-enough');
      expect(auth.loginWithPassword).toHaveBeenCalledWith('+8801712345678', 'long-enough');
    },
  );

  it('sends another code on request', async () => {
    await send();
    const root = fixture.nativeElement as HTMLElement;
    root.querySelector<HTMLButtonElement>('button[type=button]')!.click();
    await fixture.whenStable();
    expect(auth.requestOtp).toHaveBeenCalledTimes(2);
  });

  it('drops the used code when signing in again fails', async () => {
    auth.loginWithPassword.mockReturnValueOnce(throwError(() => new Error('offline')));
    await send();
    await send({ 'one-time-code': '123456', 'new-password': 'long-enough' });
    expect((fixture.nativeElement as HTMLElement).querySelector('input')).toBeNull();
    expect(TestBed.inject(Toasts).items().at(-1)?.text).toContain('Your password was changed');
  });

  it('does not send a password that is too short', async () => {
    await send();
    await send({ 'one-time-code': '123456', 'new-password': 'short' });
    expect(auth.resetPassword).not.toHaveBeenCalled();
  });
});
