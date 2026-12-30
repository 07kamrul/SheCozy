import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { isHexColor } from '@shecozy/core/brand';

/** One colour: a picker next to its #rrggbb code. Blank means the default. */
@Component({
  selector: 'sca-color-input',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div>
      <span class="label">{{ label() }}</span>
      <div class="flex items-center gap-2">
        <input
          type="color"
          class="h-9 w-10 shrink-0 cursor-pointer rounded border border-line bg-white p-0.5"
          [attr.aria-label]="'Pick: ' + label()"
          [disabled]="readOnly()"
          [value]="shown()"
          (input)="valueChange.emit($any($event.target).value)"
        />
        <input
          class="input font-mono"
          maxlength="7"
          [attr.aria-label]="label()"
          [attr.aria-invalid]="!!error()"
          [placeholder]="fallback()"
          [readOnly]="readOnly()"
          [value]="value()"
          (input)="valueChange.emit($any($event.target).value.trim())"
        />
        @if (value() && !readOnly()) {
          <button
            type="button"
            class="text-sm text-muted underline"
            [attr.aria-label]="'Use the default: ' + label()"
            (click)="valueChange.emit('')"
          >
            Reset
          </button>
        }
      </div>
      @if (error(); as message) {
        <span class="field-error">{{ message }}</span>
      } @else {
        <p class="mt-1 text-xs text-muted">{{ hint() }}</p>
      }
    </div>
  `,
})
export class ColorInputComponent {
  readonly label = input.required<string>();
  readonly fallback = input.required<string>();
  readonly value = input('');
  readonly hint = input('');
  readonly error = input<string | undefined>();
  readonly readOnly = input(false);
  readonly valueChange = output<string>();

  /** The picker needs a complete colour, also while the code is being typed. */
  protected readonly shown = computed(() =>
    isHexColor(this.value()) ? this.value() : this.fallback(),
  );
}
