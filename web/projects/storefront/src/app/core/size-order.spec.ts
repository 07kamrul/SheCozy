import { inSizeOrder } from './size-order';

const sorted = (...labels: string[]): string[] => inSizeOrder(labels, (label) => label);

describe('inSizeOrder', () => {
  it('sorts bra sizes by band, then by cup', () => {
    expect(sorted('34B', '36B', '32B', '34A', '34DD', '34C', '32')).toEqual([
      '32',
      '32B',
      '34A',
      '34B',
      '34C',
      '34DD',
      '36B',
    ]);
  });

  it('sorts letter sizes from small to large, with free size last', () => {
    expect(sorted('Free Size', 'L', 'XXL', 'S', '3XL', 'M', 'XL', 'XS')).toEqual([
      'XS',
      'S',
      'M',
      'L',
      'XL',
      'XXL',
      '3XL',
      'Free Size',
    ]);
  });

  it('treats 2XL and XXL alike and reads the first part of a double size', () => {
    expect(sorted('L/XL', '2XL', 'S-M')).toEqual(['S-M', 'L/XL', '2XL']);
  });

  it('leaves names it does not know in the given order, and the given list alone', () => {
    const given = ['Tall', 'Petite', 'M'];
    expect(sorted(...given)).toEqual(['M', 'Tall', 'Petite']);
    expect(given).toEqual(['Tall', 'Petite', 'M']);
  });
});
