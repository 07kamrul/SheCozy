import { describe, expect, it } from 'vitest';

import { ContactForm, toContactInput, validateContact } from './contact-rules';

const valid: ContactForm = { name: 'Rima', phone: '01711-111111', email: '', message: 'Where is my order?' };

describe('contact rules', () => {
  it('accepts a valid form with empty email', () => {
    expect(validateContact(valid)).toEqual({});
  });

  it('reports every invalid field', () => {
    const errors = validateContact({ name: 'R', phone: '123', email: 'nope', message: 'hi' });
    expect(Object.keys(errors).sort()).toEqual(['email', 'message', 'name', 'phone']);
  });

  it('omits a blank email and normalises the phone number', () => {
    expect(toContactInput(valid)).toEqual({ name: 'Rima', phone: '01711111111', message: 'Where is my order?' });
    expect(toContactInput({ ...valid, email: ' a@b.co ' }).email).toBe('a@b.co');
  });

  it('takes a phone number in Bangla digits', () => {
    const form = { ...valid, phone: '০১৭১১-১১১১১১' };
    expect(validateContact(form)).toEqual({});
    expect(toContactInput(form).phone).toBe('01711111111');
  });
});
