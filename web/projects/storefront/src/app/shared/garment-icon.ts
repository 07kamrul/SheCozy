import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { GARMENTS, Garment } from './garment-paths';

/** First match wins, so sets and the special types of bra come before the plain one. */
const BY_WORD: readonly [RegExp, Garment][] = [
  [/\bsets?\b|combo/, 'set'],
  [/sport|active|gym/, 'sports'],
  [/body-?suit/, 'bodysuit'],
  [/shape|corset|girdle/, 'shapewear'],
  [/strapless|bandeau/, 'strapless'],
  [/silicon|stick-?on|adhesive/, 'cups'],
  [/push-?up/, 'pushup'],
  [/minimi[sz]er|full-?(cup|coverage)/, 'full'],
  [/nursing|maternity|feeding/, 'nursing'],
  [/bralette|(cotton|soft|wire-?free)-bra/, 'bralette'],
  [/\bbras?\b/, 'bra'],
  [/pant(y|ies)|brief|thong/, 'panty'],
  [/night|sleep|gown|pajama|pyjama/, 'nighty'],
  [/stocking|sock|tights/, 'stocking'],
  [/\btops?\b|cami|tank/, 'top'],
  [/robe|kimono|outfit/, 'robe'],
];

/** The drawing that fits a category, by the words in its address. A bow when none does. */
export function garmentFor(slug: string): Garment {
  return BY_WORD.find(([words]) => words.test(slug))?.[1] ?? 'bow';
}

/** Decorative line drawing in the colour of the text around it. Lines stay thin at any size. Give it a size class. */
@Component({
  selector: 'sc-garment-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-block', 'aria-hidden': 'true' },
  template: `
    <svg
      viewBox="0 0 48 48"
      class="block size-full"
      fill="none"
      stroke="currentColor"
      stroke-width="1.75"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      <path [attr.d]="path()" vector-effect="non-scaling-stroke" />
    </svg>
  `,
})
export class GarmentIconComponent {
  /** Address part of the category, e.g. `lace-panty`. */
  readonly slug = input.required<string>();
  protected readonly path = computed(() => GARMENTS[garmentFor(this.slug())]);
}
