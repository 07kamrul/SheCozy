import { ChangeDetectionStrategy, Component, input, model, output } from '@angular/core';

import { TPipe } from '../../core/t.pipe';

/** Asks for the code sent by SMS before an order is placed. */
@Component({
  selector: 'sc-otp-box',
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div class="space-y-3 rounded-md border border-brand-500 bg-white p-4">
      <p class="text-sm font-bold">{{ 'otp.title' | t }}</p>
      @if (debugCode(); as code) {
        <p class="text-xs text-muted">{{ 'otp.devCode' | t: { code } }}</p>
      }
      <div class="flex gap-2">
        <input
          class="input min-w-0 tracking-widest"
          inputmode="numeric"
          autocomplete="one-time-code"
          maxlength="8"
          [placeholder]="'otp.short' | t"
          [attr.aria-label]="'otp.code' | t"
          [value]="code()"
          (input)="code.set($any($event.target).value)"
        />
        <button
          type="button"
          class="btn-primary shrink-0"
          [disabled]="busy()"
          (click)="confirmed.emit()"
        >
          {{ 'otp.verify' | t }}
        </button>
      </div>
      <button
        type="button"
        class="min-h-8 text-xs font-bold text-brand-500 underline underline-offset-4 disabled:opacity-50"
        [disabled]="busy()"
        (click)="resend.emit()"
      >
        {{ 'otp.resend' | t }}
      </button>
    </div>
  `,
})
export class OtpBoxComponent {
  readonly code = model.required<string>();
  readonly debugCode = input<string | null>(null);
  readonly busy = input(false);
  readonly confirmed = output<void>();
  readonly resend = output<void>();
}
