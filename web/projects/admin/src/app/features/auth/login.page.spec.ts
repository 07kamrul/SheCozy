import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiFailure } from '@shecozy/core/api';
import { AdminAuth } from '../../core/admin-auth';
import { LoginPage } from './login.page';

describe('LoginPage', () => {
  const login = vi.fn<(identifier: string, password: string) => Promise<void>>();
  let fixture: ComponentFixture<LoginPage>;

  beforeEach(() => {
    login.mockReset().mockResolvedValue();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AdminAuth, useValue: { login, isLoggedIn: () => false } },
      ],
    });
    fixture = TestBed.createComponent(LoginPage);
  });

  async function signIn(): Promise<string | undefined> {
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;
    for (const input of page.querySelectorAll('input')) {
      input.value = 'typed';
      input.dispatchEvent(new Event('input'));
    }
    page.querySelector('form')!.dispatchEvent(new Event('submit'));
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
    return page.querySelector('[role=alert]')?.textContent?.trim();
  }

  it('says in English why signing in did not work', async () => {
    login.mockRejectedValue(
      new ApiFailure('BAD_LOGIN', 'Wrong password.', 401, {}, 'ভুল পাসওয়ার্ড।'),
    );
    expect(await signIn()).toBe('Wrong password.');
  });

  it('refuses an account without staff access', async () => {
    expect(await signIn()).toBe('This account has no staff access.');
  });
});
