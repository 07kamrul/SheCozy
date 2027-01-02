import { localDigits, normalizeDigits } from './message';

describe('digits', () => {
  it('are written as the language does', () => {
    expect(localDigits('1,250', 'bn')).toBe('১,২৫০');
    expect(localDigits(1250, 'en')).toBe('1250');
  });

  it('can be typed on a Bangla keyboard', () => {
    expect(normalizeDigits('+৮৮০১৭১১-২২৩৩৪৪')).toBe('+8801711-223344');
    expect(normalizeDigits('SC100123')).toBe('SC100123');
  });
});
