import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Params, RouterLink } from '@angular/router';

/** Heading of a white boxed section matching brashopbd.com: 2px pink bottom-bordered title + uppercase SEE MORE or right slot. */
@Component({
  selector: 'sc-section-head',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'mb-3 flex items-baseline justify-between gap-4 border-b border-[#e5e7eb]' },
  template: `
    <div class="min-w-0">
      @if (title()) {
        <h2
          class="-mb-px inline-block border-b-2 border-bs-pink pb-2.5 font-sans text-[16px] font-bold leading-snug text-[#222222] sm:text-[18px]"
        >
          {{ title() }}
        </h2>
      }
    </div>
    <div class="flex shrink-0 items-center gap-3 pb-2">
      <ng-content />
      @if (link(); as to) {
        <a
          [routerLink]="to"
          [queryParams]="params()"
          class="inline-flex shrink-0 items-center text-[13px] font-bold uppercase tracking-[0.5px] text-bs-pink transition hover:text-bs-hover"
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
