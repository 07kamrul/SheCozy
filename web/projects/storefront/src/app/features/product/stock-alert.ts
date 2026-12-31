import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { errorMessage } from '../../core/api';
import { BD_PHONE_PATTERN } from '../../core/format';
import { I18nStore } from '../../core/i18n.store';
import { CatalogService } from '../../core/services';
import { TPipe } from '../../core/t.pipe';
import { Toasts } from '../../core/toasts';
import { IconComponent } from '../../shared/icon';

/** Leave a number and get an SMS when a sold-out option is back. */
@Component({
  selector: 'sc-stock-alert',
  imports: [IconComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <form class="card-soft p-4 sm:p-5" novalidate (submit)="send($event)">
      <p class="font-bold">{{ 'stock.soldOut' | t }}</p>
      <label class="mb-3 block text-sm text-muted" for="stock-alert-phone">
        {{ 'stock.alert' | t }}
      </label>
      <div class="flex gap-2">
        <input
          id="stock-alert-phone"
          class="input"
          type="tel"
          inputmode="tel"
          autocomplete="tel"
          placeholder="01XXXXXXXXX"
          aria-describedby="stock-alert-error"
          [attr.aria-invalid]="isWrong()"
          [value]="phone()"
          (input)="phone.set($any($event.target).value)"
        />
        <button class="btn-dark shrink-0" [disabled]="isSending()">
          <sc-icon name="bell" class="size-4" />{{ 'stock.notify' | t }}
        </button>
      </div>
      @if (isWrong()) {
        <p id="stock-alert-error" class="field-error" role="alert">{{ 'stock.badPhone' | t }}</p>
      }
    </form>
  `,
})
export class StockAlertComponent {
  private readonly catalog = inject(CatalogService);
  private readonly i18n = inject(I18nStore);
  private readonly toasts = inject(Toasts);
  readonly slug = input.required<string>();
  readonly variantId = input.required<number>();

  protected readonly phone = signal('');
  protected readonly isWrong = signal(false);
  protected readonly isSending = signal(false);

  protected async send(event: Event): Promise<void> {
    event.preventDefault();
    const phone = this.phone().trim();
    this.isWrong.set(!BD_PHONE_PATTERN.test(phone));
    if (this.isWrong()) return;
    this.isSending.set(true);
    try {
      await firstValueFrom(this.catalog.stockAlert(this.slug(), this.variantId(), phone));
      this.toasts.success(this.i18n.t('stock.saved'));
      this.phone.set('');
    } catch (err) {
      this.toasts.error(errorMessage(err));
    } finally {
      this.isSending.set(false);
    }
  }
}
