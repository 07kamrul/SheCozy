import { ChangeDetectionStrategy, Component, booleanAttribute, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { TPipe } from '../core/t.pipe';
import { IconComponent } from './icon';

/** A step on the way to the page. */
export interface Crumb {
  name: string;
  link: string | readonly string[];
}

/** Where the open page is in the shop, e.g. Home › Bras › Lace bras. One line, to swipe when it is long. */
@Component({
  selector: 'sc-breadcrumb',
  imports: [IconComponent, RouterLink, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <nav [attr.aria-label]="'crumbs.label' | t">
      <ol
        class="no-scrollbar -mx-4 flex items-center gap-1 overflow-x-auto whitespace-nowrap px-4 text-[13px] text-gray-600 sm:mx-0 sm:px-0"
      >
        <li>
          <a routerLink="/" class="block py-1.5 hover:text-brand-600">{{ 'nav.home' | t }}</a>
        </li>
        @for (crumb of trail(); track $index) {
          <li class="flex items-center gap-1">
            <sc-icon name="chevron-right" class="size-3.5" />
            <a [routerLink]="crumb.link" class="block py-1.5 hover:text-brand-600">{{
              crumb.name
            }}</a>
          </li>
        }
        <li class="flex items-center gap-1 text-ink">
          <sc-icon name="chevron-right" class="size-3.5" />
          <span aria-current="page">{{ current() }}</span>
        </li>
      </ol>
    </nav>
  `,
})
export class BreadcrumbComponent {
  readonly trail = input<readonly Crumb[]>([]);
  readonly current = input.required<string>();
}

/**
 * Top of an inner page: the way here, the title and a line of text on a blush band with a lace edge. Content goes
 * below the text, and an element marked `aside` to the right.
 */
@Component({
  selector: 'sc-page-head',
  imports: [BreadcrumbComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class:
      'lace-below block bg-brand-100 [--lace-hole:var(--color-cream)] [--lace-size:1.25rem] [--lace:var(--color-brand-100)] sm:[--lace-size:1.75rem]',
  },
  template: `
    <div
      class="container-sc grid grid-cols-[minmax(0,1fr)_auto] gap-x-6 pt-2.5 pb-5 sm:gap-x-10 sm:pt-4 sm:pb-8"
      [class.max-w-3xl]="narrow()"
    >
      <div>
        <sc-breadcrumb [trail]="trail()" [current]="title()" />
        <h1 class="mt-1.5 text-[32px] leading-[1.1] wrap-break-word sm:mt-3 sm:text-5xl">
          {{ title() }}
        </h1>
        @if (text(); as line) {
          <p class="mt-1.5 max-w-2xl text-[15px] text-gray-600 sm:mt-3">{{ line }}</p>
        }
      </div>
      <!-- Beside the title; on a computer also beside the content below it. -->
      <div class="sm:row-span-2 sm:self-end"><ng-content select="[aside]" /></div>
      <div class="col-span-2 sm:col-span-1"><ng-content /></div>
    </div>
  `,
})
export class PageHeadComponent {
  readonly title = input.required<string>();
  readonly trail = input<readonly Crumb[]>([]);
  readonly text = input<string | null>(null);
  /** For pages with one column of text. */
  readonly narrow = input(false, { transform: booleanAttribute });
}
