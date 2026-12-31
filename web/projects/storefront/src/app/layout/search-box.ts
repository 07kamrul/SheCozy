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
import { CatalogService } from '../core/services';
import { SettingsStore } from '../core/settings.store';
import { TPipe } from '../core/t.pipe';
import { IconComponent } from '../shared/icon';
import { ImageSearchStore } from '../shared/image-search/image-search.store';

const MIN_QUERY = 2;
const DEBOUNCE_MS = 250;
const BLUR_CLOSE_MS = 150;
const EMPTY: Suggestions = { products: [], categories: [] };

@Component({
  selector: 'sc-search-box',
  imports: [IconComponent, RouterLink, TakaPipe, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form class="relative w-full" role="search" (submit)="submit($event)">
      <input
        #box
        type="search"
        name="q"
        class="input h-11 rounded-full pl-12 [&::-webkit-search-cancel-button]:hidden"
        [class.pr-12]="imageSearchEnabled()"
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
      <button
        type="submit"
        class="absolute left-0 top-0 flex size-11 items-center justify-center rounded-full text-brand-500 transition hover:text-brand-700"
        [attr.aria-label]="'search.submit' | t"
      >
        <sc-icon name="search" />
      </button>
      @if (imageSearchEnabled()) {
        <button
          type="button"
          class="absolute right-0 top-0 flex size-11 items-center justify-center rounded-full text-muted transition hover:text-brand-600"
          [attr.aria-label]="'search.byPhoto' | t"
          [title]="'search.byPhoto' | t"
          (click)="imageSearch.show()"
        >
          <sc-icon name="camera" />
        </button>
      }

      @if (open() && hasResults()) {
        <div
          class="absolute left-0 right-0 top-full z-50 mt-2 max-h-[70vh] min-w-72 overflow-auto rounded-md border border-line bg-white p-2 shadow-xl"
        >
          @if (results().categories.length) {
            <div class="mb-1 border-b border-line pb-1">
              @for (c of results().categories; track c.slug) {
                <a
                  [routerLink]="['/category', c.slug]"
                  class="block rounded-md px-3 py-2 text-sm hover:bg-brand-50"
                  (mousedown)="$event.preventDefault()"
                  (click)="open.set(false)"
                >
                  {{ 'search.in' | t }}
                  <span class="font-semibold text-brand-600">{{ c.name }}</span>
                </a>
              }
            </div>
          }
          @for (p of results().products; track p.slug) {
            <a
              [routerLink]="['/product', p.slug]"
              class="flex items-center gap-3 rounded-md px-2 py-2 hover:bg-brand-50"
              (mousedown)="$event.preventDefault()"
              (click)="open.set(false)"
            >
              <img
                [src]="p.image_url || placeholder"
                alt=""
                class="h-14 w-11 rounded object-cover"
                loading="lazy"
              />
              <span class="line-clamp-2 flex-1 text-sm">{{ p.name }}</span>
              @if (p.price) {
                <span class="text-sm font-semibold">{{ p.price | taka }}</span>
              }
            </a>
          }
        </div>
      }
    </form>
  `,
})
export class SearchBoxComponent {
  protected readonly placeholder = PLACEHOLDER_IMAGE;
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
  protected readonly hasResults = computed(
    () => this.results().products.length + this.results().categories.length > 0,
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
