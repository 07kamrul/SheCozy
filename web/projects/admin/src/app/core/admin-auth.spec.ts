import { TestBed } from '@angular/core/testing';
import { Api } from '@shecozy/core/api';
import { of } from 'rxjs';

import { AdminAuth } from './admin-auth';

const STAFF = { id: 1, name: 'Mina', kind: 'staff', permissions: ['*'] };

describe('staff session', () => {
  const post = vi.fn((_path: string, _body: unknown) => of({ access_token: 'token', user: STAFF }));
  let auth: AdminAuth;

  beforeEach(() => {
    post.mockClear();
    TestBed.configureTestingModule({
      providers: [{ provide: Api, useValue: { post, get: () => of(STAFF) } }],
    });
    auth = TestBed.inject(AdminAuth);
  });

  it('is restored from the staff cookie, not from the one of the shop', async () => {
    await auth.restore();

    expect(post.mock.calls).toEqual([['/admin/auth/refresh', {}]]);
    expect(auth.isLoggedIn()).toBe(true);
  });

  it('ends without touching a shopper signed in on the same address', async () => {
    await auth.restore();
    post.mockClear();

    await auth.logout();

    expect(post.mock.calls).toEqual([['/admin/auth/logout', {}]]);
    expect(auth.isLoggedIn()).toBe(false);
  });
});
