import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom, map } from 'rxjs';

import { TakaPipe } from '@shecozy/core/format';
import { Toasts } from '@shecozy/core/toasts';
import { AdminAuth } from '../../core/admin-auth';
import { InventoryApi, PurchasingApi } from '../../core/admin.services';
import { PurchaseOrder } from '../../core/admin.types';
import { IconComponent } from '../../shared/icon';
import { StatusBadgeComponent, actionRunner } from '../../shared/ui';
import { poTotal } from './purchase-orders.page';

interface DraftLine {
  sku: string;
  qty: string;
  cost: string;
}

const EMPTY_LINE: DraftLine = { sku: '', qty: '1', cost: '' };
const RECEIVABLE = new Set(['ordered', 'partially_received']);

@Component({
  selector: 'sca-purchase-order-page',
  imports: [RouterLink, DatePipe, TakaPipe, StatusBadgeComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <a
      routerLink="/purchase-orders"
      class="inline-flex items-center gap-1.5 text-xs font-semibold text-muted transition hover:text-brand-500"
    >
      <sca-icon name="arrow-left" [size]="14" />
      <span>Purchase orders</span>
    </a>

    @if (isNew()) {
      <form class="mt-2.5 space-y-5" (submit)="$event.preventDefault(); create()">
        <h1 class="text-2xl font-bold tracking-tight text-ink">New purchase order</h1>

        <section class="card grid gap-4 p-5 sm:grid-cols-2">
          <label class="block">
            <span class="label">Supplier *</span>
            <select class="input" (change)="supplierId.set($any($event.target).value)">
              <option value="">Choose…</option>
              @for (s of suppliers.value() ?? []; track s.id) {
                <option [value]="s.id">{{ s.name }}</option>
              }
            </select>
            <a routerLink="/r/suppliers" class="mt-1 inline-block text-xs font-semibold text-brand-500 hover:underline">
              Manage suppliers
            </a>
          </label>
          <label class="block">
            <span class="label">Expected date</span>
            <input
              class="input"
              type="date"
              [value]="expectedAt()"
              (change)="expectedAt.set($any($event.target).value)"
            />
          </label>
          <label class="block">
            <span class="label">Shipping cost (৳)</span>
            <input
              class="input"
              type="number"
              min="0"
              [value]="shipping()"
              (input)="shipping.set($any($event.target).value)"
            />
          </label>
          <label class="block">
            <span class="label">Other costs (৳)</span>
            <input
              class="input"
              type="number"
              min="0"
              [value]="other()"
              (input)="other.set($any($event.target).value)"
            />
          </label>
          <label class="block sm:col-span-2">
            <span class="label">Notes</span>
            <textarea
              class="input min-h-20"
              maxlength="1000"
              [value]="notes()"
              (input)="notes.set($any($event.target).value)"
            ></textarea>
          </label>
        </section>

        <section class="card p-5">
          <h2 class="mb-3.5 text-base font-bold text-ink">Items</h2>
          <div class="space-y-2.5">
            @for (l of lines(); track $index; let i = $index) {
              <div class="grid grid-cols-[1fr_6rem_8rem_2rem] items-center gap-2">
                <input
                  class="input py-1.5 font-mono text-xs"
                  placeholder="Variant SKU"
                  aria-label="SKU"
                  [value]="l.sku"
                  (input)="patchLine(i, { sku: $any($event.target).value })"
                />
                <input
                  class="input py-1.5 tabular-nums"
                  type="number"
                  min="1"
                  aria-label="Quantity"
                  [value]="l.qty"
                  (input)="patchLine(i, { qty: $any($event.target).value })"
                />
                <input
                  class="input py-1.5 tabular-nums"
                  type="number"
                  min="0"
                  placeholder="Unit cost"
                  aria-label="Unit cost"
                  [value]="l.cost"
                  (input)="patchLine(i, { cost: $any($event.target).value })"
                />
                <button
                  type="button"
                  class="rounded-md p-1.5 text-error hover:bg-error-soft/50 disabled:opacity-30"
                  aria-label="Remove line"
                  [disabled]="lines().length === 1"
                  (click)="removeLine(i)"
                >
                  <sca-icon name="close" [size]="15" />
                </button>
              </div>
            }
          </div>
          <button type="button" class="btn-outline mt-3 py-1.5 text-xs" (click)="addLine()">
            <sca-icon name="plus" [size]="13" />
            <span>Add line</span>
          </button>
        </section>

        <button type="submit" class="btn-primary" [disabled]="busy()">
          {{ busy() ? 'Creating…' : 'Create draft PO' }}
        </button>
      </form>
    } @else if (po.error()) {
      <div class="card mt-4 flex items-center justify-between border-error/30 bg-error-soft/40 p-5 text-sm text-[#93000a]">
        <span>Could not load this purchase order.</span>
        <button type="button" class="btn-outline py-1 text-xs" (click)="po.reload()">Retry</button>
      </div>
    } @else if (po.value(); as p) {
      <div class="mt-2.5 mb-5 flex flex-wrap items-center justify-between gap-3">
        <div class="flex flex-wrap items-center gap-3">
          <h1 class="text-2xl font-bold tracking-tight text-ink">{{ p.code }}</h1>
          <sca-status [value]="p.status" />
        </div>
        @if (canWrite()) {
          <div class="flex flex-wrap gap-2">
            @if (p.status === 'draft') {
              <button type="button" class="btn-primary" [disabled]="busy()" (click)="setStatus(p, 'ordered')">
                Mark as ordered
              </button>
            }
            @if (p.status === 'draft' || p.status === 'ordered') {
              <button
                type="button"
                class="btn-outline border-error/40 text-error hover:bg-error-soft/50"
                [disabled]="busy()"
                (click)="setStatus(p, 'cancelled')"
              >
                Cancel PO
              </button>
            }
          </div>
        }
      </div>

      <div class="grid gap-5 lg:grid-cols-3">
        <section class="card overflow-hidden lg:col-span-2">
          <div class="overflow-x-auto">
            <table class="w-full">
              <thead>
                <tr>
                  <th class="th-sc">Variant</th>
                  <th class="th-sc text-right">Ordered</th>
                  <th class="th-sc text-right">Received</th>
                  <th class="th-sc text-right">Unit cost</th>
                  @if (canReceive(p)) {
                    <th class="th-sc">Receive now</th>
                  }
                </tr>
              </thead>
              <tbody>
                @for (i of p.items; track i.id) {
                  <tr class="hover:bg-surface-low/50">
                    <td class="td-sc font-mono text-xs font-semibold">#{{ i.variant_id }}</td>
                    <td class="td-sc text-right tabular-nums">{{ i.qty_ordered }}</td>
                    <td
                      class="td-sc text-right font-semibold tabular-nums"
                      [class.text-success]="i.qty_received >= i.qty_ordered"
                    >
                      {{ i.qty_received }}
                    </td>
                    <td class="td-sc text-right tabular-nums">{{ i.unit_cost | taka }}</td>
                    @if (canReceive(p)) {
                      <td class="td-sc">
                        <input
                          class="input w-20 py-1 text-xs tabular-nums"
                          type="number"
                          min="0"
                          [max]="i.qty_ordered - i.qty_received"
                          [attr.aria-label]="'Receive qty for variant ' + i.variant_id"
                          [value]="receiveQty()[i.id] ?? ''"
                          (input)="setReceive(i.id, $any($event.target).value)"
                        />
                      </td>
                    }
                  </tr>
                }
              </tbody>
            </table>
          </div>
          @if (canReceive(p)) {
            <div class="flex flex-wrap items-end gap-3 border-t border-line/60 bg-surface-low/40 p-4">
              <label>
                <span class="label">Pay supplier now (৳)</span>
                <input
                  class="input w-36 bg-white"
                  type="number"
                  min="0"
                  [value]="receivePay()"
                  (input)="receivePay.set($any($event.target).value)"
                />
              </label>
              <button type="button" class="btn-dark" [disabled]="busy()" (click)="receive(p)">
                Receive into stock
              </button>
            </div>
          }
        </section>

        <section class="card h-fit space-y-2.5 p-5 text-sm">
          <h2 class="text-base font-bold text-ink">Summary</h2>
          <p><span class="text-muted">Supplier:</span> <b class="text-ink">{{ supplierName(p.supplier_id) }}</b></p>
          <p><span class="text-muted">Created:</span> {{ p.created_at | date: 'd MMM y' }}</p>
          <p>
            <span class="text-muted">Expected:</span>
            {{ p.expected_at ? (p.expected_at | date: 'd MMM y') : '—' }}
          </p>
          <p>
            <span class="text-muted">Shipping + other:</span>
            <span class="tabular-nums">{{ +p.shipping_cost + +p.other_costs | taka }}</span>
          </p>
          <div class="border-t border-line/70 pt-2.5">
            <p class="flex justify-between text-base font-bold text-ink">
              <span>Total</span>
              <span class="tabular-nums">{{ total(p) | taka }}</span>
            </p>
            <p class="mt-1 flex justify-between text-xs text-muted">
              <span>Paid: {{ p.amount_paid | taka }}</span>
              <span class="font-bold text-ink">Due: {{ due(p) | taka }}</span>
            </p>
          </div>
          @if (p.notes) {
            <p class="rounded-lg bg-surface-low p-2.5 whitespace-pre-line text-xs text-muted">
              {{ p.notes }}
            </p>
          }
          @if (canWrite() && due(p) > 0 && p.status !== 'cancelled') {
            <div class="flex gap-2 pt-2">
              <input
                class="input py-1.5"
                type="number"
                min="1"
                placeholder="Amount"
                aria-label="Payment amount"
                [value]="payAmount()"
                (input)="payAmount.set($any($event.target).value)"
              />
              <button type="button" class="btn-outline shrink-0 py-1.5" [disabled]="busy()" (click)="pay(p)">
                Record payment
              </button>
            </div>
          }
        </section>
      </div>
    } @else {
      <div class="skeleton mt-4 h-72 rounded-card"></div>
    }
  `,
})
export class PurchaseOrderPage {
  private readonly api = inject(PurchasingApi);
  private readonly inventory = inject(InventoryApi);
  private readonly auth = inject(AdminAuth);
  private readonly toasts = inject(Toasts);
  private readonly router = inject(Router);
  private readonly runner = actionRunner();

  readonly id = input.required<string>();
  protected readonly isNew = computed(() => this.id() === 'new');
  protected readonly busy = this.runner.busy;
  protected readonly canWrite = computed(() => this.auth.can('purchasing.write'));
  protected readonly total = poTotal;

  protected readonly po = rxResource({
    params: () => (this.isNew() ? undefined : Number(this.id())),
    stream: ({ params }) => this.api.get(params),
  });
  protected readonly suppliers = rxResource({
    stream: () => this.api.suppliers().pipe(map((r) => r.items)),
  });

  // create form
  protected readonly supplierId = signal('');
  protected readonly expectedAt = signal('');
  protected readonly shipping = signal('0');
  protected readonly other = signal('0');
  protected readonly notes = signal('');
  protected readonly lines = signal<readonly DraftLine[]>([EMPTY_LINE]);

  // detail actions
  protected readonly receiveQty = signal<Readonly<Record<number, string>>>({});
  protected readonly receivePay = signal('0');
  protected readonly payAmount = signal('');

  constructor() {
    effect(() => {
      if (this.po.hasValue()) this.receiveQty.set({});
    });
  }

  protected supplierName(id: number): string {
    return this.suppliers.value()?.find((s) => s.id === id)?.name ?? `#${id}`;
  }

  protected due(p: PurchaseOrder): number {
    return Math.max(0, poTotal(p) - Number(p.amount_paid));
  }

  protected canReceive(p: PurchaseOrder): boolean {
    return this.canWrite() && RECEIVABLE.has(p.status);
  }

  protected patchLine(index: number, patch: Partial<DraftLine>): void {
    this.lines.update((ls) => ls.map((l, i) => (i === index ? { ...l, ...patch } : l)));
  }

  protected addLine(): void {
    this.lines.update((ls) => [...ls, EMPTY_LINE]);
  }

  protected removeLine(index: number): void {
    this.lines.update((ls) => ls.filter((_, i) => i !== index));
  }

  protected setReceive(itemId: number, value: string): void {
    this.receiveQty.update((r) => ({ ...r, [itemId]: value }));
  }

  private async resolveVariant(sku: string): Promise<number | null> {
    const page = await firstValueFrom(this.inventory.list({ q: sku }));
    return page.items.find((r) => r.sku.toLowerCase() === sku.toLowerCase())?.variant_id ?? null;
  }

  protected async create(): Promise<void> {
    const supplier = Number(this.supplierId());
    const filled = this.lines().filter((l) => l.sku.trim());
    if (!supplier || !filled.length) {
      this.toasts.error('Choose a supplier and add at least one item.');
      return;
    }
    if (filled.some((l) => !(Number(l.qty) >= 1) || !(Number(l.cost) >= 0) || l.cost === '')) {
      this.toasts.error('Every line needs a quantity ≥ 1 and a unit cost.');
      return;
    }
    await this.runner.run(async () => {
      const items = [];
      for (const l of filled) {
        const variantId = await this.resolveVariant(l.sku.trim());
        if (variantId === null) throw new Error(`SKU "${l.sku.trim()}" not found.`);
        items.push({
          variant_id: variantId,
          qty_ordered: Math.trunc(Number(l.qty)),
          unit_cost: Number(l.cost),
        });
      }
      const po = await firstValueFrom(
        this.api.create({
          supplier_id: supplier,
          expected_at: this.expectedAt() || null,
          shipping_cost: Number(this.shipping()) || 0,
          other_costs: Number(this.other()) || 0,
          notes: this.notes().trim() || null,
          items,
        }),
      );
      await this.router.navigate(['/purchase-orders', po.id]);
    }, 'Purchase order created');
  }

  protected async setStatus(p: PurchaseOrder, to: 'ordered' | 'cancelled'): Promise<void> {
    if (to === 'cancelled' && !confirm(`Cancel ${p.code}?`)) return;
    if (await this.runner.run(() => firstValueFrom(this.api.setStatus(p.id, to)), 'Status updated'))
      this.po.reload();
  }

  protected async receive(p: PurchaseOrder): Promise<void> {
    const lines = p.items
      .map((i) => ({
        item_id: i.id,
        qty_received: Math.trunc(Number(this.receiveQty()[i.id] ?? 0)),
        max: i.qty_ordered - i.qty_received,
      }))
      .filter((l) => l.qty_received > 0);
    if (!lines.length) {
      this.toasts.error('Enter a quantity for at least one line.');
      return;
    }
    if (lines.some((l) => l.qty_received > l.max)) {
      this.toasts.error('Cannot receive more than was ordered.');
      return;
    }
    const payload = lines.map(({ item_id, qty_received }) => ({ item_id, qty_received }));
    if (
      await this.runner.run(
        () => firstValueFrom(this.api.receive(p.id, payload, Number(this.receivePay()) || 0)),
        'Stock received',
      )
    ) {
      this.receivePay.set('0');
      this.po.reload();
    }
  }

  protected async pay(p: PurchaseOrder): Promise<void> {
    const amount = Number(this.payAmount());
    if (!(amount > 0)) {
      this.toasts.error('Enter a positive amount.');
      return;
    }
    if (
      await this.runner.run(() => firstValueFrom(this.api.pay(p.id, amount)), 'Payment recorded')
    ) {
      this.payAmount.set('');
      this.po.reload();
    }
  }
}
