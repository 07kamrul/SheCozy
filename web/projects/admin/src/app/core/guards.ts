import { inject } from '@angular/core';
import { CanMatchFn, Router } from '@angular/router';

import { Toasts } from '@shecozy/core/toasts';
import { AdminAuth } from './admin-auth';

/** Shell routes require a staff session. */
export const staffOnly: CanMatchFn = (_route, segments) => {
  if (inject(AdminAuth).isLoggedIn()) return true;
  const returnUrl = '/' + segments.map((s) => s.path).join('/');
  return inject(Router).createUrlTree(['/login'], { queryParams: { returnUrl } });
};

/** Feature routes declare `data: { permission }`; the API enforces it too. */
export const hasRoutePermission: CanMatchFn = (route) => {
  const permission = route.data?.['permission'] as string | undefined;
  if (inject(AdminAuth).can(permission)) return true;
  inject(Toasts).error("You don't have access to that section.");
  return inject(Router).createUrlTree(['/']);
};
