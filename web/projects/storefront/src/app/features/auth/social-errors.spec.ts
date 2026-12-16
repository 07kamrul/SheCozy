import { describe, expect, it } from 'vitest';

import { ApiFailure } from '../../core/api';
import { socialLoginNotice } from './social-errors';

describe('socialLoginNotice', () => {
  it('maps the unverified-email conflict to a friendly inline message', () => {
    const err = new ApiFailure('SOCIAL_EMAIL_UNVERIFIED_ACCOUNT', 'x', 409);
    expect(socialLoginNotice(err)).toMatch(/Sign in with your password or phone code/);
  });

  it('returns null for other errors', () => {
    expect(socialLoginNotice(new ApiFailure('OTHER', 'x', 400))).toBeNull();
    expect(socialLoginNotice(new Error('x'))).toBeNull();
  });
});
