import { describe, expect, it } from 'vitest';

import { codeProblem, isEmail, loginProblem, passwordProblem, registerProblem, resetProblem } from './auth-rules';

const form = { fullName: 'Rima Akter', phone: '01711111111', email: '', password: 'longenough' };

describe('auth rules', () => {
  it('requires passwords of 8 to 128 characters', () => {
    expect(passwordProblem('short')).toMatch(/at least 8/);
    expect(passwordProblem('x'.repeat(129))).toMatch(/at most 128/);
    expect(passwordProblem('12345678')).toBeNull();
  });

  it('accepts a valid registration with optional email empty', () => {
    expect(registerProblem(form, true)).toBeNull();
  });

  it('rejects registration problems one at a time', () => {
    expect(registerProblem({ ...form, fullName: 'R' }, true)).toMatch(/full name/);
    expect(registerProblem(form, false)).toMatch(/mobile number/);
    expect(registerProblem({ ...form, email: 'bad' }, true)).toMatch(/email/);
    expect(registerProblem({ ...form, password: 'x' }, true)).toMatch(/at least 8/);
  });

  it('requires the 6-digit SMS code to finish registering', () => {
    expect(codeProblem('')).toMatch(/6-digit/);
    expect(codeProblem('12345a')).toMatch(/6-digit/);
    expect(codeProblem(' 123456 ')).toBeNull();
  });

  it('requires both identifier and password to log in', () => {
    expect(loginProblem('ab', 'x')).toMatch(/mobile number or email/);
    expect(loginProblem('01711111111', '')).toMatch(/password/);
    expect(loginProblem('a@b.co', 'x')).toBeNull();
  });

  it('requires a 6-digit reset code and a valid new password', () => {
    expect(resetProblem('12345', 'longenough')).toMatch(/6-digit/);
    expect(resetProblem('123456', 'short')).toMatch(/at least 8/);
    expect(resetProblem('123456', 'longenough')).toBeNull();
  });

  it('detects emails', () => {
    expect(isEmail('a@b.co')).toBe(true);
    expect(isEmail('01711111111')).toBe(false);
  });
});
