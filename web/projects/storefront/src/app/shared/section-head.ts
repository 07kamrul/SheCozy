import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Params, RouterLink } from '@angular/router';

/** Editorial luxury section heading with Cozy Display serif title and refined View All link. */
@Component({
  selector: 'sc-section-head',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'mb-5 flex items-end justify-between gap-4 border-b border-line/60 pb-3' },
  template: `
    <div class="min-w-0">
      @if (title()) {
        <h2
          class="font-serif text-xl font-semibold leading-snug tracking-tight text-plum sm:text-[1.65rem]"
        >
          {{ title() }}
        </h2>
      }
    </div>
    <div class="flex shrink-0 items-center gap-3">
      <ng-content />
      @if (link(); as to) {
        <a
          [routerLink]="to"
          [queryParams]="params()"
          class="inline-flex shrink-0 items-center gap-1 rounded-full border border-line/80 bg-white px-4 py-1.5 text-[11.5px] font-semibold uppercase tracking-[0.08em] text-brand-500 shadow-xs transition duration-200 hover:border-brand-500 hover:bg-brand-500 hover:text-white"
          [attr.aria-label]="linkText() + ': ' + title()"
        >
          {{ linkText() }}
        </a>
      }
    </div>
  `,
})
export class SectionHeadComponent {
  readonly title = input.required<string>();
  readonly link = input<string | readonly string[] | null>(null);
  readonly params = input<Params | null>(null);
  readonly linkText = input('');
}
