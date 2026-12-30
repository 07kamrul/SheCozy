import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { BRAND_ICONS, LINE_ICONS } from './icon-paths';

type LineIcon = keyof typeof LINE_ICONS;
type BrandIcon = keyof typeof BRAND_ICONS;
export type IconName = LineIcon | BrandIcon;

export const isIconName = (name: unknown): name is IconName =>
  typeof name === 'string' && (Object.hasOwn(LINE_ICONS, name) || Object.hasOwn(BRAND_ICONS, name));

const isBrandIcon = (name: IconName): name is BrandIcon => Object.hasOwn(BRAND_ICONS, name);

/**
 * Decorative icon in the colour of the text around it. Screen readers skip it, so a button or link needs
 * its own label. 20 px unless a size class says otherwise (the default size is in styles.css).
 */
@Component({
  selector: 'sc-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true' },
  template: `
    <svg
      viewBox="0 0 24 24"
      class="block size-full"
      stroke-width="1.75"
      stroke-linecap="round"
      stroke-linejoin="round"
      [attr.fill]="solid() ? 'currentColor' : 'none'"
      [attr.stroke]="brandMark() ? 'none' : 'currentColor'"
    >
      <path [attr.d]="path()" />
    </svg>
  `,
})
export class IconComponent {
  readonly name = input.required<IconName>();
  /** Fills a line icon, e.g. the heart of a saved product. */
  readonly filled = input(false);

  protected readonly brandMark = computed(() => isBrandIcon(this.name()));
  protected readonly solid = computed(() => this.brandMark() || this.filled());
  protected readonly path = computed(() => {
    const name = this.name();
    return isBrandIcon(name) ? BRAND_ICONS[name] : LINE_ICONS[name];
  });
}
