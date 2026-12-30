import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { errorMessage } from '@shecozy/core/api';
import { Toasts } from '@shecozy/core/toasts';
import { CatalogAdminApi } from '../core/admin.services';

/** Formats the server accepts. Naming them also makes iPhones hand over a JPEG instead of a HEIC file. */
export const IMAGE_TYPES = 'image/jpeg,image/png,image/webp';

/** One image: preview, upload and remove. The value is its address under /media. */
@Component({
  selector: 'sca-image-input',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div>
      <span class="label">{{ label() }}</span>
      <div class="flex items-center gap-3">
        <span class="flex h-14 w-20 shrink-0 items-center justify-center overflow-hidden rounded border border-line bg-gray-50">
          @if (value()) {
            <img [src]="value()" [alt]="label()" class="max-h-full max-w-full object-contain" />
          } @else {
            <span class="text-xs text-muted">Built-in</span>
          }
        </span>
        @if (!readOnly()) {
          <label class="btn-outline cursor-pointer py-1.5 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand-500">
            {{ uploading() ? 'Uploading…' : value() ? 'Replace' : 'Upload' }}
            <input type="file" [accept]="types" class="sr-only" [disabled]="uploading()" [attr.aria-label]="'Upload ' + label()" (change)="upload($event)" />
          </label>
          @if (value()) {
            <button type="button" class="text-sm text-muted underline" (click)="valueChange.emit('')">Remove</button>
          }
        }
      </div>
      <p class="mt-1 text-xs text-muted">{{ hint() }}</p>
    </div>
  `,
})
export class ImageInputComponent {
  private readonly api = inject(CatalogAdminApi);
  private readonly toasts = inject(Toasts);

  readonly label = input.required<string>();
  readonly folder = input.required<string>();
  readonly value = input('');
  readonly hint = input('');
  readonly readOnly = input(false);
  readonly valueChange = output<string>();

  protected readonly types = IMAGE_TYPES;
  protected readonly uploading = signal(false);

  protected async upload(event: Event): Promise<void> {
    const field = event.target as HTMLInputElement;
    const file = field.files?.[0];
    if (!file) return;
    this.uploading.set(true);
    try {
      this.valueChange.emit((await firstValueFrom(this.api.upload(file, this.folder()))).url);
    } catch (err) {
      this.toasts.error(errorMessage(err));
    } finally {
      field.value = '';
      this.uploading.set(false);
    }
  }
}
