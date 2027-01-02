import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import { I18nStore } from '../core/i18n.store';
import { Message } from '../core/i18n/message';
import { TPipe } from '../core/t.pipe';
import { IconComponent, IconName } from './icon';

const NOT_LOADED: Message = {
  en: 'Could not load this content.',
  bn: 'এই অংশটি লোড করা যায়নি।',
};

@Component({
  selector: 'sc-empty',
  imports: [IconComponent, RouterLink, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col items-center justify-center gap-3.5 py-16 text-center">
      <span
        class="mb-1 flex size-20 items-center justify-center rounded-full border border-line/60 bg-brand-100/80 text-brand-500 shadow-sm"
      >
        <sc-icon [name]="icon()" class="size-9" />
      </span>
      <p class="font-serif text-2xl font-semibold text-plum">{{ title() }}</p>
      @if (text()) {
        <p class="max-w-md text-sm leading-relaxed text-muted">{{ text() }}</p>
      }
      @if (ctaLink()) {
        <a [routerLink]="ctaLink()" class="btn-primary mt-2 px-7">{{
          ctaLabel() ?? ('cart.continue' | t)
        }}</a>
      }
      <ng-content />
    </div>
  `,
})
export class EmptyStateComponent {
  readonly icon = input<IconName>('shopping-bag');
  readonly title = input.required<string>();
  readonly text = input<string | null>(null);
  readonly ctaLink = input<string | null>(null);
  /** "Continue shopping" when left out. */
  readonly ctaLabel = input<string | null>(null);
}

@Component({
  selector: 'sc-error',
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="flex flex-col items-center gap-3 rounded-lg border border-error bg-error-soft p-6 text-center"
      role="alert"
    >
      <p class="font-semibold text-error">{{ i18n.say(message()) }}</p>
      <button type="button" class="btn-outline" (click)="retry.emit()">
        {{ 'common.tryAgain' | t }}
      </button>
    </div>
  `,
})
export class ErrorStateComponent {
  protected readonly i18n = inject(I18nStore);
  /** See `errorMessage`, which answers in both languages. */
  readonly message = input<string | Message>(NOT_LOADED);
  readonly retry = output<void>();
}
