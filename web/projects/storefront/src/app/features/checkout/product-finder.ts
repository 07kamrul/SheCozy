import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  Subject,
  catchError,
  debounceTime,
  distinctUntilChanged,
  firstValueFrom,
  map,
  of,
  switchMap,
} from 'rxjs';

import { errorMessage } from '../../core/api';
import { ProductDetail, ProductSuggestion } from '../../core/api.types';
import { PLACEHOLDER_IMAGE } from '../../core/brand';
import { TakaPipe } from '../../core/format';
import { I18nStore } from '../../core/i18n.store';
import { CatalogService } from '../../core/services';
import { TPipe } from '../../core/t.pipe';
import { Toasts } from '../../core/toasts';
import { IconComponent } from '../../shared/icon';
import { validateImageFile } from '../../shared/image-search/image-math';
import { shrinkToJpeg } from '../../shared/image-search/image-pipeline';
import { ImageSearchStore, imageSearchError } from '../../shared/image-search/image-search.store';
import { PHOTO_PROBLEMS } from '../../shared/image-search/image-search.text';
import { OptionChoice, OptionPickerComponent } from '../../shared/option-picker';
import { Selection, initialSelection, matchVariant } from '../product/variant-picker';
import { PRODUCT_FINDER_TEXT } from './product-finder.text';

export interface FoundProduct {
  product: ProductDetail;
  variantId: number;
}

const MIN_QUERY = 2;
const TYPING_PAUSE_MS = 250;

/** Finds a product by name or by a photo that is uploaded, taken or pasted, then asks for its options. */
@Component({
  selector: 'sc-product-finder',
  imports: [IconComponent, OptionPickerComponent, TPipe, TakaPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div
      class="rounded-card border border-dashed border-brand-300 bg-brand-50 p-4"
      (paste)="onPaste($event)"
    >
      <p class="label">{{ 'oneClick.searchHint' | t }}</p>
      <div class="mt-3 mb-3 flex flex-wrap gap-2">
        <label class="btn-primary cursor-pointer has-focus-visible:outline-2">
          <sc-icon name="image-plus" class="size-4" /> {{ 'oneClick.uploadPhoto' | t }}
          <input type="file" accept="image/*" class="sr-only" (change)="onFilePicked($event)" />
        </label>
        <label class="btn-dark cursor-pointer has-focus-visible:outline-2">
          <sc-icon name="camera" class="size-4" /> {{ 'oneClick.takePhoto' | t }}
          <input
            type="file"
            accept="image/*"
            capture="environment"
            class="sr-only"
            (change)="onFilePicked($event)"
          />
        </label>
      </div>
      <input
        type="search"
        class="input rounded-full"
        [attr.aria-label]="'oneClick.searchHint' | t"
        [placeholder]="'oneClick.searchPlaceholder' | t"
        [value]="query()"
        (input)="search($any($event.target).value)"
      />

      @if (searching()) {
        <p class="mt-3 text-xs text-muted" role="status">{{ 'common.loading' | t }}</p>
      } @else if (hits().length) {
        <ul class="mt-3 max-h-80 space-y-2 overflow-auto">
          @for (hit of hits(); track hit.slug) {
            <li>
              <button
                type="button"
                class="card flex w-full items-center gap-3 rounded-md p-2 text-left transition hover:border-brand-500"
                (click)="pick(hit.slug)"
              >
                <img
                  [src]="hit.image_url || placeholder"
                  alt=""
                  class="h-14 w-12 shrink-0 rounded object-cover"
                />
                <span class="min-w-0 flex-1 text-sm font-bold">{{
                  i18n.pick(hit.name, hit.name_bn)
                }}</span>
                @if (hit.price) {
                  <span class="shrink-0 text-xs font-bold text-brand-500">{{
                    hit.price | taka
                  }}</span>
                }
                <span class="badge min-h-9 bg-brand-500 px-4 text-white">{{ text.add | t }}</span>
              </button>
            </li>
          }
        </ul>
      }

      @if (picking(); as product) {
        <div class="card mt-4 p-4">
          <div class="flex items-start gap-3">
            <img
              [src]="product.images[0]?.url || placeholder"
              alt=""
              class="h-20 w-16 rounded-md object-cover"
            />
            <div class="min-w-0 flex-1">
              <h3 class="font-bold">{{ i18n.pick(product.name_en, product.name_bn) }}</h3>
              <p class="text-sm font-bold text-brand-500">
                {{ variant()?.price ?? product.price_min | taka }}
              </p>
            </div>
            <button
              type="button"
              class="icon-btn -mt-2 -mr-2"
              [attr.aria-label]="text.cancel | t"
              (click)="picking.set(null)"
            >
              <sc-icon name="x" />
            </button>
          </div>
          <sc-option-picker
            class="mt-4"
            [attributes]="product.attributes"
            [variants]="product.variants"
            [selection]="selection()"
            (chosen)="choose($event)"
          />
          <button
            type="button"
            class="btn-primary mt-5 w-full"
            [disabled]="!variant()?.in_stock"
            (click)="confirm()"
          >
            {{ (variant() && !variant()?.in_stock ? 'product.outOfStock' : text.addToOrder) | t }}
          </button>
        </div>
      }
    </div>
  `,
})
export class ProductFinderComponent {
  private readonly catalog = inject(CatalogService);
  private readonly imageSearch = inject(ImageSearchStore);
  private readonly toasts = inject(Toasts);
  protected readonly i18n = inject(I18nStore);
  readonly found = output<FoundProduct>();

  protected readonly text = PRODUCT_FINDER_TEXT;
  protected readonly placeholder = PLACEHOLDER_IMAGE;
  private readonly typed = new Subject<string>();
  protected readonly query = signal('');
  protected readonly searching = signal(false);
  protected readonly hits = signal<readonly ProductSuggestion[]>([]);
  protected readonly picking = signal<ProductDetail | null>(null);
  protected readonly selection = linkedSignal<Selection>(() => {
    const product = this.picking();
    return product ? initialSelection(product.attributes, product.variants) : {};
  });
  protected readonly variant = computed(() => {
    const product = this.picking();
    return product ? matchVariant(product.attributes, product.variants, this.selection()) : null;
  });

  constructor() {
    this.typed
      .pipe(
        debounceTime(TYPING_PAUSE_MS),
        distinctUntilChanged(),
        switchMap((query) => {
          this.searching.set(query.length >= MIN_QUERY);
          if (query.length < MIN_QUERY) return of<ProductSuggestion[]>([]);
          return this.catalog.suggest(query).pipe(
            map((result) => result.products),
            catchError((err: unknown) => {
              this.toasts.error(errorMessage(err));
              return of<ProductSuggestion[]>([]);
            }),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe((hits) => {
        this.searching.set(false);
        this.hits.set(hits);
      });
  }

  protected search(query: string): void {
    this.query.set(query);
    this.typed.next(query.trim());
  }

  protected async onFilePicked(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) await this.searchByPhoto(file);
  }

  protected async onPaste(event: ClipboardEvent): Promise<void> {
    const image = Array.from(event.clipboardData?.items ?? []).find((item) =>
      item.type.startsWith('image/'),
    );
    const photo = image?.getAsFile();
    if (!photo) return;
    event.preventDefault();
    await this.searchByPhoto(photo);
  }

  private async searchByPhoto(file: Blob): Promise<void> {
    const problem = validateImageFile(file);
    if (problem) {
      this.toasts.error(PHOTO_PROBLEMS[problem]);
      return;
    }
    this.searching.set(true);
    try {
      const photo = await shrinkToJpeg(file).catch(() => null);
      if (!photo) {
        this.toasts.error(PHOTO_PROBLEMS.unreadable);
        return;
      }
      const hits = await this.imageSearch.search(photo);
      this.hits.set(hits);
      if (hits.length === 0) this.toasts.info(PRODUCT_FINDER_TEXT.noMatch);
    } catch (err) {
      this.toasts.error(imageSearchError(err));
    } finally {
      this.searching.set(false);
    }
  }

  protected async pick(slug: string): Promise<void> {
    try {
      const product = await firstValueFrom(this.catalog.product(slug));
      const [only, ...others] = product.variants;
      if (only?.in_stock && others.length === 0) {
        this.found.emit({ product, variantId: only.id });
      } else {
        this.picking.set(product);
      }
    } catch (err) {
      this.toasts.error(errorMessage(err));
    }
  }

  protected choose({ attributeId, valueId }: OptionChoice): void {
    this.selection.update((selection) => ({ ...selection, [attributeId]: valueId }));
  }

  protected confirm(): void {
    const product = this.picking();
    const variant = this.variant();
    if (!product || !variant?.in_stock) return;
    this.found.emit({ product, variantId: variant.id });
    this.picking.set(null);
  }
}
