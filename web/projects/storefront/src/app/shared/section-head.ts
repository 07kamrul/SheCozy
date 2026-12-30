import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Params, RouterLink } from '@angular/router';

import { IconComponent } from './icon';

/** Heading of a block on a page, with an optional link to everything in it. */
@Component({
  selector: 'sc-section-head',
  imports: [IconComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'mb-5 flex items-end justify-between gap-4 sm:mb-7' },
  template: `
    <div class="min-w-0">
      @if (title()) {
        <h2 class="text-[26px] leading-tight sm:text-4xl">{{ title() }}</h2>
      }
      <ng-content />
    </div>
    @if (link(); as to) {
      <a
        [routerLink]="to"
        [queryParams]="params()"
        class="group inline-flex shrink-0 items-center gap-1.5 py-1 text-sm font-semibold text-brand-600"
        [attr.aria-label]="linkText() + ': ' + title()"
      >
        {{ linkText() }}
        <sc-icon name="arrow-right" class="size-4 transition-transform group-hover:translate-x-1" />
      </a>
    }
  `,
})
export class SectionHeadComponent {
  readonly title = input.required<string>();
  readonly link = input<string | readonly string[] | null>(null);
  readonly params = input<Params | null>(null);
  readonly linkText = input('');
}
