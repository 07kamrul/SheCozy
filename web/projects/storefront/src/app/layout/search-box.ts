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
import { TakaPipe } from '../core/format';
import { CatalogService } from '../core/services';

const MIN_QUERY = 2;
const DEBOUNCE_MS = 250;
const BLUR_CLOSE_MS = 150;
const EMPTY: Suggestions = { products: [], categories: [] };

@Component({
  selector: 'sc-search-box',
  imports: [RouterLink, TakaPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form class="relative w-full" role="search" (submit)="submit($event)">
      <input
        #box
        type="search"
        name="q"
        class="input rounded-r-none border-brand-500 pr-12"
        placeholder="Search bras, panties, nightwear…"
        autocomplete="off"
        aria-label="Search products"
        [value]="query()"
        (input)="onInput(box.value)"
        (focus)="open.set(true)"
        (blur)="closeSoon()"
        (keydown.escape)="open.set(false)"
      />
      <button
        type="submit"
        class="absolute right-0 top-0 flex h-full w-12 items-center justify-center rounded-r-md bg-brand-500 text-white hover:bg-brand-600"
        aria-label="Search"
      >
        <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
      </button>

      @if (open() && hasResults()) {
        <div
          class="absolute left-0 right-0 top-full z-50 mt-1 max-h-[70vh] overflow-auto rounded-md border border-line bg-white shadow-lg"
        >
          @if (results().categories.length) {
            <div class="border-b border-line p-2">
              @for (c of results().categories; track c.slug) {
                <a
                  [routerLink]="['/category', c.slug]"
                  class="block rounded px-2 py-1.5 text-sm hover:bg-brand-50"
                  (mousedown)="$event.preventDefault()"
                  (click)="open.set(false)"
                >
                  in <span class="font-semibold text-brand-600">{{ c.name }}</span>
                </a>
              }
            </div>
          }
          @for (p of results().products; track p.slug) {
            <a
              [routerLink]="['/product', p.slug]"
              class="flex items-center gap-3 px-3 py-2 hover:bg-brand-50"
              (mousedown)="$event.preventDefault()"
              (click)="open.set(false)"
            >
              <img
                [src]="p.image_url || '/placeholder-product.svg'"
                alt=""
                class="h-12 w-10 rounded object-cover"
                loading="lazy"
              />
              <span class="flex-1 text-sm">{{ p.name }}</span>
              @if (p.price) {
                <span class="text-sm font-semibold text-brand-600">{{ p.price | taka }}</span>
              }
            </a>
          }
        </div>
      }
    </form>
  `,
})
export class SearchBoxComponent {
  private readonly catalog = inject(CatalogService);
  private readonly router = inject(Router);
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
    void this.router.navigate(['/search'], { queryParams: { q } });
  }

  protected closeSoon(): void {
    // Delay so a click on a suggestion registers before the panel disappears.
    setTimeout(() => this.open.set(false), BLUR_CLOSE_MS);
  }
}
