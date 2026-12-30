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
import { StatusBadgeComponent, actionRunner } from '../../shared/ui';

@Component({
  selector: 'sca-products-page',
  imports: [RouterLink, TakaPipe, PaginationComponent, StatusBadgeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h1 class="text-xl font-bold">Products</h1>
      <div class="flex flex-wrap gap-2">
        <input
          class="input w-56"
          type="search"
          placeholder="Search name or SKU"
          aria-label="Search products"
          [value]="searchText()"
          (change)="searchText.set($any($event.target).value)"
        />
        <select
          class="input w-36"
          aria-label="Status"
          (change)="status.set($any($event.target).value)"
        >
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="draft">Draft</option>
          <option value="archived">Archived</option>
        </select>
        @if (canWrite()) {
          <a routerLink="/products/upload" class="btn-outline">Upload many</a>
          <a routerLink="/products/new" class="btn-primary">+ New product</a>
        }
      </div>
    </div>

    @if (selected().size && canWrite()) {
      <div class="mb-3 flex items-center gap-2 rounded-lg bg-brand-50 p-2 text-sm">
        <b>{{ selected().size }} selected</b>
        <button class="btn-outline py-1" [disabled]="busy()" (click)="bulk('active')">
          Publish
        </button>
        <button class="btn-outline py-1" [disabled]="busy()" (click)="bulk('draft')">
          Unpublish
        </button>
        <button class="btn-outline py-1" [disabled]="busy()" (click)="bulk('archived')">
          Archive
        </button>
      </div>
    }

    <div class="card overflow-x-auto">
      <table class="w-full">
        <thead>
          <tr>
            <th class="th-sc w-8"></th>
            <th class="th-sc">Product</th>
            <th class="th-sc">Category</th>
            <th class="th-sc">Price</th>
            <th class="th-sc text-right">Variants</th>
            <th class="th-sc text-right">Stock</th>
            <th class="th-sc">Status</th>
          </tr>
        </thead>
        <tbody>
          @for (p of products.value()?.items ?? []; track p.id) {
            <tr class="hover:bg-gray-50">
              <td class="td-sc">
                <input
                  type="checkbox"
                  class="accent-brand-500"
                  [attr.aria-label]="'Select ' + p.name_en"
                  [checked]="selected().has(p.id)"
                  (change)="toggle(p.id)"
                />
              </td>
              <td class="td-sc">
                <a
                  [routerLink]="['/products', p.id]"
                  class="flex items-center gap-3 hover:text-brand-600"
                >
                  @if (p.image_url) {
                    <img
                      [src]="p.image_url"
                      alt=""
                      class="h-12 w-10 rounded object-cover"
                      loading="lazy"
                    />
                  } @else {
                    <span class="h-12 w-10 rounded bg-gray-100"></span>
                  }
                  <span class="font-semibold">{{ p.name_en }}</span></a
                >
              </td>
              <td class="td-sc">{{ p.category ?? '—' }}</td>
              <td class="td-sc">
                {{ p.price_min | taka }}
                @if (p.price_max && p.price_max !== p.price_min) {
                  – {{ p.price_max | taka }}
                }
              </td>
              <td class="td-sc text-right">{{ p.variant_count }}</td>
              <td
                class="td-sc text-right"
                [class.text-red-600]="p.total_stock <= 0"
                [class.font-semibold]="p.total_stock <= 0"
              >
                {{ p.total_stock }}
              </td>
              <td class="td-sc"><sca-status [value]="p.status" /></td>
            </tr>
          } @empty {
            <tr>
              <td class="td-sc py-8 text-center text-muted" colspan="7">
                {{ products.isLoading() ? 'Loading…' : 'No products found.' }}
              </td>
            </tr>
          }
        </tbody>
      </table>
    </div>
    @if (products.error()) {
      <p class="field-error mt-2">
        Could not load products.
        <button class="underline" (click)="products.reload()">Retry</button>
      </p>
    }
    @if (products.hasValue()) {
      <sc-pagination
        class="mt-4 block"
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
  protected readonly selected = signal<ReadonlySet<number>>(new Set());

  protected readonly products = rxResource({
    params: () => ({ q: this.searchText() || null, status: this.status() || null, page: this.page() }),
    stream: ({ params }) => this.api.products(params),
  });

  protected toggle(id: number): void {
    this.selected.update((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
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
