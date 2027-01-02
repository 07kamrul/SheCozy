import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { Api } from '@shecozy/core/api';
import { Toasts } from '@shecozy/core/toasts';
import { AdminAuth } from '../core/admin-auth';
import { CanLeave, askBeforeLeaving } from '../core/guards';
import { routes } from '../app.routes';
import { ShellComponent } from './shell';

const answerToLeaving = signal(true);

/** A page in the middle of something, like an upload. */
@Component({ template: 'Saving products' })
class BusyPage implements CanLeave {
  canLeave(): boolean {
    return answerToLeaving();
  }
}

describe('logging out', () => {
  const post = vi.fn((path: string) =>
    of(path === '/admin/auth/login' ? { access_token: 'token' } : null),
  );
  const get = vi.fn((path: string) =>
    of(path === '/admin/auth/me' ? { id: 1, name: 'Mina', kind: 'staff', permissions: ['*'] } : {}),
  );
  const toasts = { success: vi.fn(), error: vi.fn(), info: vi.fn() };
  let harness: RouterTestingHarness;
  const url = (): string => TestBed.inject(Router).url;
  const isLoggedIn = (): boolean => TestBed.inject(AdminAuth).isLoggedIn();

  beforeEach(async () => {
    vi.clearAllMocks();
    answerToLeaving.set(true);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          ...routes.filter(({ path }) => path === 'login'),
          {
            path: '',
            component: ShellComponent,
            children: [
              { path: 'upload', component: BusyPage, canDeactivate: [askBeforeLeaving] },
              { path: 'products', component: BusyPage },
              { path: '', component: Component({ template: 'Dashboard' })(class {}) },
            ],
          },
        ]),
        { provide: Api, useValue: { get, post } },
        { provide: Toasts, useValue: toasts },
      ],
    });
    await TestBed.inject(AdminAuth).login('mina@example.com', 'secret');
    harness = await RouterTestingHarness.create('/upload');
  });

  async function logOut(): Promise<void> {
    const button = [...harness.fixture.nativeElement.querySelectorAll('button')].find(
      (b: HTMLButtonElement) => b.textContent?.trim() === 'Log out',
    ) as HTMLButtonElement;
    button.click();
    await new Promise((done) => setTimeout(done));
    await harness.fixture.whenStable();
  }

  const toggle = (): HTMLButtonElement =>
    harness.fixture.nativeElement.querySelector('button[aria-controls="quick-search"]');
  const searchForm = (): HTMLFormElement =>
    harness.fixture.nativeElement.querySelector('#quick-search');

  async function openSearch(): Promise<HTMLInputElement> {
    toggle().click();
    await harness.fixture.whenStable();
    return searchForm().querySelector('input')!;
  }

  it('keeps the quick search closed on a phone until asked for, then focuses it', async () => {
    document.body.appendChild(harness.fixture.nativeElement);
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    expect(searchForm().classList).toContain('max-sm:hidden');

    toggle().click();

    // At once, within the tap: an iPhone opens its keyboard for nothing later.
    const input = searchForm().querySelector('input');
    expect(document.activeElement).toBe(input);
    expect(searchForm().classList).not.toContain('max-sm:hidden');
    await harness.fixture.whenStable();
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
    harness.fixture.nativeElement.remove();
  });

  it('closes the quick search with Escape and returns to its button', async () => {
    document.body.appendChild(harness.fixture.nativeElement);
    await openSearch();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await harness.fixture.whenStable();

    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(toggle());
    harness.fixture.nativeElement.remove();
  });

  it('closes the quick search after jumping to a result', async () => {
    const input = await openSearch();
    input.value = 'bra';
    input.dispatchEvent(new Event('input'));

    searchForm().dispatchEvent(new Event('submit'));
    await new Promise((done) => setTimeout(done));
    await harness.fixture.whenStable();

    expect(url()).toBe('/products?q=bra');
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
  });

  it('ends the session and shows the sign-in page', async () => {
    await logOut();

    expect(post).toHaveBeenCalledWith('/admin/auth/logout', {});
    expect(isLoggedIn()).toBe(false);
    expect(url()).toBe('/login');
  });

  it('keeps staff signed in when they choose to stay on a page that is still saving', async () => {
    answerToLeaving.set(false);

    await logOut();

    expect(post).not.toHaveBeenCalledWith('/admin/auth/logout', {});
    expect(isLoggedIn()).toBe(true);
    expect(url()).toBe('/upload');
  });

  it('says so when the server cannot be reached, because the session is still open there', async () => {
    post.mockReturnValueOnce(throwError(() => new Error('offline')));

    await logOut();

    expect(toasts.error).toHaveBeenCalledOnce();
    expect(isLoggedIn()).toBe(true);
    expect(url()).toBe('/upload');
  });

  it('sends signed-in staff who open the sign-in page to the dashboard', async () => {
    await harness.navigateByUrl('/login');

    expect(post).not.toHaveBeenCalledWith('/admin/auth/logout', {});
    expect(url()).toBe('/');
  });
});
