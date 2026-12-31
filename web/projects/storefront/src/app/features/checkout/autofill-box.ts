import {
  ChangeDetectionStrategy,
  Component,
  booleanAttribute,
  input,
  output,
  signal,
} from '@angular/core';

import { TPipe } from '../../core/t.pipe';

/** Field for a pasted chat message with name, phone and address. Emits its text when sent. */
@Component({
  selector: 'sc-autofill-box',
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div class="rounded-md border border-dashed border-brand-300 bg-brand-50 p-4">
      <label class="label" for="autofill-text">{{ 'oneClick.smartAutofill' | t }}</label>
      <div class="flex flex-col gap-2 sm:flex-row sm:items-center">
        <textarea
          id="autofill-text"
          rows="2"
          class="input flex-1"
          [placeholder]="'oneClick.autofillPlaceholder' | t"
          [value]="text()"
          (input)="text.set($any($event.target).value)"
          (paste)="onPaste($event)"
        ></textarea>
        <button
          type="button"
          class="btn-primary shrink-0"
          [disabled]="!text().trim()"
          (click)="filled.emit(text())"
        >
          {{ 'oneClick.autofillBtn' | t }}
        </button>
      </div>
    </div>
  `,
})
export class AutofillBoxComponent {
  /** Also emit right after a paste. It overwrites what was typed, so only for forms that start empty. */
  readonly onPasteToo = input(false, { transform: booleanAttribute });
  readonly filled = output<string>();
  protected readonly text = signal('');

  protected onPaste(event: ClipboardEvent): void {
    if (!this.onPasteToo()) return;
    const pasted = event.clipboardData?.getData('text');
    if (pasted) this.filled.emit(pasted);
  }
}
