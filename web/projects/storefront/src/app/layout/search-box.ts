import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { Subject, catchError, debounceTime, distinctUntilChanged, of, switchMap } from 'rxjs';

import { Suggestions } from '../core/api.types';
import { PLACEHOLDER_IMAGE } from '../core/brand';
import { TakaPipe } from '../core/format';
import { Analytics } from '../core/analytics.service';
import { I18nStore } from '../core/i18n.store';
import { CatalogService } from '../core/services';
import { SettingsStore } from '../core/settings.store';
import { TPipe } from '../core/t.pipe';
import { IconComponent } from '../shared/icon';
import { ImageSearchStore } from '../shared/image-search/image-search.store';

const MIN_QUERY = 2;
const DEBOUNCE_MS = 250;
const BLUR_CLOSE_MS = 150;
const EMPTY: Suggestions = { products: [], categories: [] };
const POPULAR_TERMS = [
  'teenager bra',
  'padded bra',
  'push up bra',
  'strapless bra',
  'silicon bra',
  'bra panty set',
  'cotton bra',
  'nightwear',
  'panty',
  'shapewear',
] as const;

@Component({
  selector: 'sc-search-box',
  imports: [IconComponent, RouterLink, TakaPipe, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form class="relative flex w-full items-center" role="search" (submit)="submit($event)">
      <div class="relative flex flex-1 items-center">
        <input
          #box
          type="search"
          name="q"
          class="h-[36px] w-full rounded-l-[22px] border border-r-0 border-[#e2e5ec] bg-white pl-4 text-[12px] text-ink outline-none transition placeholder:text-[#888888] focus:border-bs-search [&::-webkit-search-cancel-button]:hidden"
          [class.pr-9]="imageSearchEnabled()"
          [class.pr-3]="!imageSearchEnabled()"
          [placeholder]="'search.placeholder' | t"
          autocomplete="off"
          enterkeyhint="search"
          [attr.aria-label]="'search.label' | t"
          [value]="query()"
          (input)="onInput(box.value)"
          (focus)="open.set(true)"
          (blur)="closeSoon()"
          (keydown.escape)="open.set(false)"
        />
        @if (imageSearchEnabled()) {
          <button
            type="button"
            class="absolute right-1 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-full text-[#555555] transition hover:text-bs-search"
            [attr.aria-label]="'search.byPhoto' | t"
            [title]="'search.byPhoto' | t"
            (click)="imageSearch.show()"
          >
            <sc-icon name="camera" class="size-[17px]" />
          </button>
        }
      </div>
      <button
        type="submit"
        class="flex h-[36px] w-12 shrink-0 items-center justify-center rounded-r-[22px] bg-bs-search text-white transition hover:bg-bs-cta"
        [attr.aria-label]="'search.submit' | t"
      >
        <sc-icon name="search" class="size-4" />
      </button>

      @if (open() && hasResults()) {
        <div
          class="absolute left-0 right-0 top-full z-50 mt-1.5 max-h-[70vh] min-w-[300px] overflow-auto rounded-[6px] border border-[#eeeeee] bg-white shadow-xl"
        >
          @if (popularMatches().length) {
            <div class="border-b border-[#f0f1f6] px-3 py-2">
              <p class="mb-1 text-[10px] font-bold uppercase tracking-wider text-[#888888]">
                {{ i18n.locale() === 'bn' ? 'জনপ্রিয় সার্চ' : 'Popular Suggestions' }}
              </p>
              <ul class="space-y-0.5">
                @for (term of popularMatches(); track term) {
                  <li>
                    <a
                      routerLink="/search"
                      [queryParams]="{ q: term }"
                      class="block rounded px-2 py-1 text-[12.5px] text-ink transition hover:bg-brand-100 hover:text-bs-pink"
                      (mousedown)="$event.preventDefault()"
                      (click)="open.set(false)"
                    >
                      {{ term }}
                    </a>
                  </li>
                }
              </ul>
            </div>
          }
          @if (results().categories.length) {
            <div class="border-b border-[#f0f1f6] px-3 py-2">
              <p class="mb-1 text-[10px] font-bold uppercase tracking-wider text-[#888888]">
                {{ i18n.locale() === 'bn' ? 'ক্যাটাগরি' : 'Category Suggestions' }}
              </p>
              <ul class="space-y-0.5">
                @for (c of results().categories; track c.slug) {
                  <li>
                    <a
                      [routerLink]="['/category', c.slug]"
                      class="block rounded px-2 py-1 text-[12.5px] font-medium text-ink transition hover:bg-brand-100 hover:text-bs-pink"
                      (mousedown)="$event.preventDefault()"
                      (click)="open.set(false)"
                    >
                      {{ c.name }}
                    </a>
                  </li>
                }
              </ul>
            </div>
          }
          @if (results().products.length) {
            <div class="px-3 py-2">
              <p class="mb-1 text-[10px] font-bold uppercase tracking-wider text-[#888888]">
                {{ i18n.locale() === 'bn' ? 'পণ্যসমূহ' : 'Products' }}
              </p>
              @for (p of results().products; track p.slug) {
                <a
                  [routerLink]="['/product', p.slug]"
                  class="flex items-center gap-2.5 rounded px-1.5 py-1.5 transition hover:bg-brand-100"
                  (mousedown)="$event.preventDefault()"
                  (click)="open.set(false)"
                >
                  <img
                    [src]="p.image_url || placeholder"
                    alt=""
                    class="size-11 shrink-0 rounded-[4px] object-cover"
                    loading="lazy"
                  />
                  <div class="min-w-0 flex-1">
                    <span class="line-clamp-2 block text-[12.5px] font-medium text-ink">{{
                      p.name
                    }}</span>
                    @if (p.price) {
                      <span class="text-[12.5px] font-bold text-bs-pink">{{ p.price | taka }}</span>
                    }
                  </div>
                </a>
              }
            </div>
          }
        </div>
      }
    </form>
  `,
})
export class SearchBoxComponent {
  protected readonly placeholder = PLACEHOLDER_IMAGE;
  protected readonly i18n = inject(I18nStore);
  private readonly catalog = inject(CatalogService);
  private readonly router = inject(Router);
  private readonly analytics = inject(Analytics);
  protected readonly imageSearch = inject(ImageSearchStore);
  private readonly settings = inject(SettingsStore).settings;
  protected readonly imageSearchEnabled = computed(() => this.settings().features.image_search);
  private readonly input$ = new Subject<string>();

  protected readonly query = signal('');
  protected readonly open = signal(false);
  protected readonly results = signal<Suggestions>(EMPTY);
  protected readonly popularMatches = computed(() => {
    const q = this.query().trim().toLowerCase();
    if (q.length < MIN_QUERY) return [];
    return POPULAR_TERMS.filter((term) => term.includes(q)).slice(0, 4);
  });
  protected readonly hasResults = computed(
    () =>
      this.popularMatches().length +
        this.results().products.length +
        this.results().categories.length >
      0,
  );

  constructor() {
    this.input$
      .pipe(
        debounceTime(DEBOUNCE_MS),
        distinctUntilChanged(),
        switchMap((q) =>
          q.length < MIN_QUERY
            ? of(EMPTY)
            : this.catalog.suggest(q).pipe(catchError(() => of(EMPTY))),
        ),
        takeUntilDestroyed(inject(DestroyRef)),
      )
      .subscribe((r) => this.results.set(r));
  }

  protected onInput(value: string): void {
    this.query.set(value);
    this.open.set(true);
    this.input$.next(value.trim());
  }

  protected submit(event: Event): void {
    event.preventDefault();
    const q = this.query().trim();
    if (!q) return;
    this.open.set(false);
    this.analytics.track({ type: 'search', term: q });
    void this.router.navigate(['/search'], { queryParams: { q } });
  }

  protected closeSoon(): void {
    // Delay so a click on a suggestion registers before the panel disappears.
    setTimeout(() => this.open.set(false), BLUR_CLOSE_MS);
  }
}
