import { describe, expect, it } from 'vitest';

import {
  codeProblem,
  isEmail,
  loginProblem,
  passwordProblem,
  registerProblem,
  resetProblem,
} from './auth-rules';

const form = { fullName: 'Rima Akter', phone: '01711111111', email: '', password: 'longenough' };

describe('auth rules', () => {
  it('requires passwords of 8 to 128 characters', () => {
    expect(passwordProblem('short')?.en).toMatch(/at least 8/);
    expect(passwordProblem('x'.repeat(129))?.en).toMatch(/at most 128/);
    expect(passwordProblem('12345678')).toBeNull();
  });

  it('accepts a valid registration with optional email empty', () => {
    expect(registerProblem(form, true)).toBeNull();
  });

  it('rejects registration problems one at a time', () => {
    expect(registerProblem({ ...form, fullName: 'R' }, true)?.en).toMatch(/full name/);
    expect(registerProblem(form, false)?.en).toMatch(/mobile number/);
    expect(registerProblem({ ...form, email: 'bad' }, true)?.en).toMatch(/email/);
    expect(registerProblem({ ...form, password: 'x' }, true)?.en).toMatch(/at least 8/);
  });

  it('requires the 6-digit SMS code to finish registering', () => {
    expect(codeProblem('')?.en).toMatch(/6-digit/);
    expect(codeProblem('12345a')?.en).toMatch(/6-digit/);
    expect(codeProblem(' 123456 ')).toBeNull();
    expect(codeProblem('১২৩৪৫৬')).toBeNull();
  });

  it('requires both identifier and password to log in', () => {
    expect(loginProblem('ab', 'x')?.en).toMatch(/mobile number or email/);
    expect(loginProblem('01711111111', '')?.en).toMatch(/password/);
    expect(loginProblem('a@b.co', 'x')).toBeNull();
  });

  it('requires a 6-digit reset code and a valid new password', () => {
    expect(resetProblem('12345', 'longenough')?.en).toMatch(/6-digit/);
    expect(resetProblem('123456', 'short')?.en).toMatch(/at least 8/);
    expect(resetProblem('123456', 'longenough')).toBeNull();
  });

  it('says it in Bangla too, with the numbers in Bangla digits', () => {
    expect(passwordProblem('short')?.bn).toBe('পাসওয়ার্ড অন্তত ৮ অক্ষরের হতে হবে।');
    expect(passwordProblem('x'.repeat(129))?.bn).toBe('পাসওয়ার্ড সর্বোচ্চ ১২৮ অক্ষরের হতে পারে।');
  });

  it('detects emails', () => {
    expect(isEmail('a@b.co')).toBe(true);
    expect(isEmail('01711111111')).toBe(false);
  });
});
