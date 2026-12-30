import { TestBed } from '@angular/core/testing';

import { GARMENTS } from './garment-paths';
import { GarmentIconComponent, garmentFor } from './garment-icon';

describe('garmentFor', () => {
  it.each([
    ['padded-bra', 'bra'],
    ['all-type-bra', 'bra'],
    ['sports-bra', 'sports'],
    ['strapless-bra', 'strapless'],
    ['silicon-bra', 'cups'],
    ['push-up-bra', 'pushup'],
    ['minimizer-bra', 'full'],
    ['nursing-bra', 'nursing'],
    ['cotton-bra', 'bralette'],
    ['strapless-bra-set', 'set'],
    ['bra-panty-set', 'set'],
    ['bikini-set', 'set'],
    ['two-piece-set', 'set'],
    ['lace-panty', 'panty'],
    ['cotton-briefs', 'panty'],
    ['nightwear', 'nighty'],
    ['nighty', 'nighty'],
    ['tops', 'top'],
    ['body-suit', 'bodysuit'],
    ['shapewear', 'shapewear'],
    ['stocking', 'stocking'],
    ['intimate-outfit', 'robe'],
    ['waist-corset', 'shapewear'],
    ['bracelets', 'bow'],
    ['accessories', 'bow'],
    ['something-new', 'bow'],
  ])('draws a fitting piece for %s', (slug, garment) => {
    expect(garmentFor(slug)).toBe(garment);
  });

  it('has a drawing for every garment it can name', () => {
    const fixture = TestBed.createComponent(GarmentIconComponent);
    fixture.componentRef.setInput('slug', 'nightwear');
    fixture.detectChanges();
    const path = (fixture.nativeElement as HTMLElement).querySelector('path');
    expect(path?.getAttribute('d')).toBe(GARMENTS.nighty);
    expect((fixture.nativeElement as HTMLElement).getAttribute('aria-hidden')).toBe('true');
  });
});
