import { NgOptimizedImage } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { Category } from '../core/api.types';
import { GarmentIconComponent } from './garment-icon';

/** A category's picture in a rounded frame, or a drawing while it has none. Decorative: put the name next to it. */
@Component({
  selector: 'sc-category-arch',
  imports: [GarmentIconComponent, NgOptimizedImage],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'relative block aspect-[5/6] overflow-hidden rounded-md text-brand-400',
  },
  template: `
    @if (picture(); as url) {
      <img
        [ngSrc]="url"
        alt=""
        fill
        [sizes]="sizes()"
        class="object-cover transition duration-700 ease-out group-hover:scale-[1.05]"
      />
    } @else {
      <sc-garment-icon
        [slug]="category().slug"
        class="absolute inset-0 m-auto w-2/3 transition duration-500 ease-out group-hover:-translate-y-1"
      />
    }
  `,
})
export class CategoryArchComponent {
  readonly category = input.required<Pick<Category, 'slug' | 'icon_url' | 'image_url'>>();
  readonly sizes = input('6rem');
  protected readonly picture = computed(
    () => this.category().icon_url || this.category().image_url,
  );
}
