import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { TakaPipe } from '@shecozy/core/format';
import { PaginationComponent } from '@shecozy/shared/pagination';
import { AdminAuth } from '../../core/admin-auth';
import { CatalogAdminApi, PAGE_SIZE } from '../../core/admin.services';
import { IconComponent } from '../../shared/icon';
import { StatusBadgeComponent, actionRunner } from '../../shared/ui';

@Component({
  selector: 'sca-products-page',
  imports: [RouterLink, TakaPipe, PaginationComponent, StatusBadgeComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <p class="text-[11px] font-bold uppercase tracking-[0.16em] text-brand-400">Catalog</p>
        <div class="mt-0.5 flex flex-wrap items-center gap-2.5">
          <h1 class="admin-display text-3xl">Products</h1>
          @if (products.hasValue()) {
            <span class="badge bg-brand-100/80 text-brand-500 tabular-nums">
              {{ products.value().meta.total }} total
            </span>
          }
        </div>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <input
          class="input w-full sm:w-56"
          type="search"
          placeholder="Search name or SKU"
          aria-label="Search products"
          [value]="searchText()"
          (change)="searchText.set($any($event.target).value)"
        />
        <select
          class="input w-full sm:w-36"
          aria-label="Status"
          (change)="status.set($any($event.target).value)"
        >
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="draft">Draft</option>
          <option value="archived">Archived</option>
        </select>
        @if (canWrite()) {
          <a routerLink="/products/upload" class="btn-outline py-2 text-xs text-ink sm:text-sm">
            <sca-icon name="upload" [size]="15" />
            <span>Upload many</span>
          </a>
          <a routerLink="/products/new" class="btn-primary py-2 text-xs sm:text-sm">
            <sca-icon name="plus" [size]="15" />
            <span>New product</span>
          </a>
        }
      </div>
    </div>

    @if (selected().size && canWrite()) {
      <div
        class="mb-4 flex flex-wrap items-center gap-2 rounded-card border border-brand-200 bg-brand-50 px-4 py-2.5 text-sm"
      >
        <span class="font-bold text-brand-500">{{ selected().size }} selected</span>
        <button type="button" class="btn-outline py-1 text-xs" [disabled]="busy()" (click)="bulk('active')">
          Publish
        </button>
        <button type="button" class="btn-outline py-1 text-xs" [disabled]="busy()" (click)="bulk('draft')">
          Unpublish
        </button>
        <button type="button" class="btn-outline py-1 text-xs" [disabled]="busy()" (click)="bulk('archived')">
          Archive
        </button>
        <button
          type="button"
          class="ml-auto text-xs font-semibold text-muted underline hover:text-ink"
          (click)="selected.set(emptySet())"
        >
          Clear
        </button>
      </div>
    }

    <div class="card overflow-hidden">
      <div class="overflow-x-auto">
        <table class="table-cards w-full">
          <thead>
            <tr>
              <th class="th-sc w-10">
                <label class="check-hit">
                  <input
                    type="checkbox"
                    aria-label="Select all products"
                    class="h-4 w-4 rounded border-line accent-brand-500"
                    [checked]="allSelected()"
                    (change)="toggleAll($any($event.target).checked)"
                  />
                  <span class="md:hidden">Select all</span>
                </label>
              </th>
              <th class="th-sc">Product</th>
              <th class="th-sc">Category</th>
              <th class="th-sc text-right">Price</th>
              <th class="th-sc text-right">Variants</th>
              <th class="th-sc text-right">Stock</th>
              <th class="th-sc">Status</th>
            </tr>
          </thead>
          <tbody>
            @if (products.isLoading() && !products.hasValue()) {
              @for (i of [1, 2, 3, 4, 5]; track i) {
                <tr>
                  <td class="td-sc" colspan="7"><div class="skeleton h-10"></div></td>
                </tr>
              }
            }
            @for (p of products.value()?.items ?? []; track p.id) {
              <tr
                class="transition hover:bg-surface-low/65"
                [class.bg-brand-50/40]="selected().has(p.id)"
              >
                <td class="td-sc">
                  <label class="check-hit">
                    <input
                      type="checkbox"
                      class="h-4 w-4 rounded border-line accent-brand-500"
                      [attr.aria-label]="'Select ' + p.name_en"
                      [checked]="selected().has(p.id)"
                      (change)="toggle(p.id)"
                    />
                  </label>
                </td>
                <td class="td-sc">
                  <a
                    [routerLink]="['/products', p.id]"
                    class="group flex items-center gap-3"
                  >
                    @if (p.image_url) {
                      <img
                        [src]="p.image_url"
                        [alt]="p.name_en"
                        class="h-11 w-10 shrink-0 rounded-lg border border-line/50 object-cover"
                        loading="lazy"
                      />
                    } @else {
                      <span
                        class="flex h-11 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-100/70 text-brand-500"
                      >
                        <sca-icon name="products" [size]="17" />
                      </span>
                    }
                    <span class="font-semibold text-ink group-hover:text-brand-500 group-hover:underline">
                      {{ p.name_en }}
                    </span>
                  </a>
                </td>
                <td class="td-sc text-muted" data-label="Category">{{ p.category ?? '—' }}</td>
                <td class="td-sc text-right font-bold tabular-nums whitespace-nowrap" data-label="Price">
                  {{ p.price_min | taka }}
                  @if (p.price_max && p.price_max !== p.price_min) {
                    – {{ p.price_max | taka }}
                  }
                </td>
                <td class="td-sc text-right tabular-nums text-muted" data-label="Variants">{{ p.variant_count }}</td>
                <td
                  data-label="Stock"
                  class="td-sc text-right font-semibold tabular-nums"
                  [class.text-error]="p.total_stock <= 0"
                  [class.text-warning]="p.total_stock > 0 && p.total_stock <= 5"
                >
                  {{ p.total_stock }}
                </td>
                <td class="td-sc" data-label="Status"><sca-status [value]="p.status" /></td>
              </tr>
            } @empty {
              @if (!products.isLoading()) {
                <tr>
                  <td class="td-sc py-12 text-center text-muted" colspan="7">No products found.</td>
                </tr>
              }
            }
          </tbody>
        </table>
      </div>
    </div>

    @if (products.error()) {
      <p class="field-error mt-3">
        Could not load products.
        <button type="button" class="underline" (click)="products.reload()">Retry</button>
      </p>
    }
    @if (products.hasValue()) {
      <sc-pagination
        class="mt-5 block"
        [page]="page()"
        [total]="products.value().meta.total"
        [limit]="pageSize"
        (pageChange)="page.set($event)"
      />
    }
  `,
})
export class ProductsPage {
  private readonly api = inject(CatalogAdminApi);
  private readonly auth = inject(AdminAuth);
  private readonly runner = actionRunner();

  readonly q = input<string | undefined>();

  protected readonly pageSize = PAGE_SIZE;
  protected readonly busy = this.runner.busy;
  protected readonly canWrite = computed(() => this.auth.can('products.write'));
  protected readonly searchText = linkedSignal(() => this.q() ?? '');
  protected readonly status = signal('');
  protected readonly page = linkedSignal(() => (this.searchText(), this.status(), 1));
  private readonly filters = computed(() => ({
    q: this.searchText() || null,
    status: this.status() || null,
    page: this.page(),
  }));
  /** Only products that are on the screen can be ticked, so other filters start with none. */
  protected readonly selected = linkedSignal<unknown, ReadonlySet<number>>({
    source: this.filters,
    computation: () => new Set(),
  });

  protected readonly products = rxResource({
    params: this.filters,
    stream: ({ params }) => this.api.products(params),
  });

  protected readonly allSelected = computed(() => {
    const items = this.products.value()?.items ?? [];
    return items.length > 0 && items.every((p) => this.selected().has(p.id));
  });

  protected emptySet(): ReadonlySet<number> {
    return new Set();
  }

  protected toggle(id: number): void {
    this.selected.update((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  protected toggleAll(checked: boolean): void {
    this.selected.set(
      checked ? new Set((this.products.value()?.items ?? []).map((p) => p.id)) : new Set(),
    );
  }

  protected async bulk(status: 'active' | 'draft' | 'archived'): Promise<void> {
    const ok = await this.runner.run(
      () => firstValueFrom(this.api.bulkStatus([...this.selected()], status)),
      'Products updated',
    );
    if (ok) {
      this.selected.set(new Set());
      this.products.reload();
    }
  }
}
