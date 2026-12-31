import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterRenderEffect,
  input,
  signal,
  viewChild,
} from '@angular/core';

import { ProductCard } from '../core/api.types';
import { TPipe } from '../core/t.pipe';
import { IconComponent } from './icon';
import { ProductCardComponent } from './product-card';
import { ProductSkeletonComponent } from './product-skeleton';

/** Share of the visible width that one press on an arrow moves the row. */
const STEP = 0.8;
const ITEM =
  'h-auto! w-[46vw] max-w-52 shrink-0 snap-start sm:w-56 sm:max-w-none lg:w-[calc((100%-3rem)/4)]';

/** One row of product cards: swiped with a finger, moved with arrows where there is a mouse. */
@Component({
  selector: 'sc-product-row',
  imports: [IconComponent, ProductCardComponent, ProductSkeletonComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'relative block', '(window:resize)': 'update()' },
  template: `
    <div
      #track
      class="no-scrollbar -mx-4 flex snap-x gap-3 overflow-x-auto scroll-smooth scroll-px-4 px-4 sm:gap-4 lg:mx-0 lg:scroll-px-0 lg:px-0"
      role="group"
      tabindex="0"
      [attr.aria-label]="label()"
      (scroll)="update()"
      (mouseenter)="update()"
    >
      @for (p of products(); track p.id; let i = $index) {
        <sc-product-card [product]="p" [priority]="i < priorityCount()" [class]="item" />
      } @empty {
        @if (!products()) {
          @for (i of skeletons; track i) {
            <sc-product-skeleton [class]="item" />
          }
        }
      }
    </div>
    @if (canGoBack()) {
      <button
        type="button"
        [class]="arrow + ' -left-3 xl:-left-5'"
        [attr.aria-label]="'row.back' | t"
        (click)="move(-1)"
      >
        <sc-icon name="chevron-left" />
      </button>
    }
    @if (canGoOn()) {
      <button
        type="button"
        [class]="arrow + ' -right-3 xl:-right-5'"
        [attr.aria-label]="'row.on' | t"
        (click)="move(1)"
      >
        <sc-icon name="chevron-right" />
      </button>
    }
  `,
})
export class ProductRowComponent {
  private readonly track = viewChild.required<ElementRef<HTMLElement>>('track');

  /** Null while the products load. */
  readonly products = input.required<readonly ProductCard[] | null>();
  /** Names the row for screen readers, who can move it with the arrow keys. */
  readonly label = input.required<string>();
  readonly priorityCount = input(0);

  protected readonly canGoBack = signal(false);
  protected readonly canGoOn = signal(false);
  protected readonly skeletons = [1, 2, 3, 4, 5];
  protected readonly item = ITEM;
  protected readonly arrow =
    'absolute top-[calc(50%-4rem)] z-20 hidden size-11 -translate-y-1/2 items-center justify-center rounded-full border border-line bg-white shadow-md transition hover:text-brand-600 [@media(hover:hover)]:lg:flex';

  constructor() {
    // Measured again whenever other products are shown, e.g. after the grey stand-ins.
    afterRenderEffect(() => {
      this.products();
      this.update();
    });
  }

  protected update(): void {
    const { scrollLeft, clientWidth, scrollWidth } = this.track().nativeElement;
    this.canGoBack.set(scrollLeft > 1);
    this.canGoOn.set(scrollLeft + clientWidth < scrollWidth - 1);
  }

  protected move(direction: 1 | -1): void {
    const track = this.track().nativeElement;
    track.scrollBy({ left: direction * track.clientWidth * STEP });
  }
}
