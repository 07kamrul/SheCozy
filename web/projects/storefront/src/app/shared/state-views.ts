import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'sc-empty',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col items-center justify-center gap-3 py-16 text-center">
      <div class="text-5xl" aria-hidden="true">{{ icon() }}</div>
      <p class="text-lg font-semibold">{{ title() }}</p>
      @if (text()) {
        <p class="max-w-md text-sm text-muted">{{ text() }}</p>
      }
      @if (ctaLink()) {
        <a [routerLink]="ctaLink()" class="btn-primary mt-2">{{ ctaLabel() }}</a>
      }
    </div>
  `,
})
export class EmptyStateComponent {
  readonly icon = input('🛍️');
  readonly title = input.required<string>();
  readonly text = input<string | null>(null);
  readonly ctaLink = input<string | null>(null);
  readonly ctaLabel = input('Continue shopping');
}

@Component({
  selector: 'sc-error',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="flex flex-col items-center gap-3 rounded-lg border border-red-100 bg-red-50 p-6 text-center"
      role="alert"
    >
      <p class="font-semibold text-red-700">{{ message() }}</p>
      <button class="btn-outline" (click)="retry.emit()">Try again</button>
    </div>
  `,
})
export class ErrorStateComponent {
  readonly message = input('Could not load this content.');
  readonly retry = output<void>();
}
