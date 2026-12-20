import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { Toasts } from '@shecozy/core/toasts';
import { AdminAuth } from '../../core/admin-auth';
import { CatalogAdminApi, CrudApi } from '../../core/admin.services';
import { Attribute } from '../../core/admin.types';
import { actionRunner } from '../../shared/ui';

@Component({
  selector: 'sca-attributes-page',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 class="text-xl font-bold">Attributes &amp; Values</h1>
        <p class="text-sm text-muted">
          Manage product options (Size, Color, Cup Size) and the selectable values used for variants.
        </p>
      </div>
      <div class="flex gap-2">
        <a routerLink="/r/attribute-defs" class="btn-outline py-1.5 text-sm">Edit definitions</a>
        @if (canWrite()) {
          <button type="button" class="btn-primary py-1.5 text-sm" (click)="creatingAttr.update((v) => !v)">
            + New attribute
          </button>
        }
      </div>
    </div>

    @if (creatingAttr() && canWrite()) {
      <form
        class="card mb-5 grid gap-3 p-4 sm:grid-cols-4"
        (submit)="$event.preventDefault(); createAttribute()"
      >
        <label class="block">
          <span class="label">Code *</span>
          <input
            class="input font-mono text-sm"
            placeholder="e.g. cup_size"
            [value]="newAttrCode()"
            (input)="newAttrCode.set($any($event.target).value)"
          />
        </label>
        <label class="block">
          <span class="label">Name (English) *</span>
          <input
            class="input text-sm"
            placeholder="e.g. Cup Size"
            [value]="newAttrNameEn()"
            (input)="newAttrNameEn.set($any($event.target).value)"
          />
        </label>
        <label class="block">
          <span class="label">Display</span>
          <select
            class="input text-sm"
            [value]="newAttrDisplay()"
            (change)="newAttrDisplay.set($any($event.target).value)"
          >
            <option value="button">Button</option>
            <option value="swatch">Color swatch</option>
          </select>
        </label>
        <div class="flex items-end gap-2">
          <button type="submit" class="btn-primary py-2 text-sm" [disabled]="busy()">Create</button>
          <button type="button" class="btn-outline py-2 text-sm" (click)="creatingAttr.set(false)">
            Cancel
          </button>
        </div>
      </form>
    }

    @if (attributes.error()) {
      <div class="card p-6 text-sm text-red-600">
        Could not load attributes.
        <button class="underline" (click)="attributes.reload()">Retry</button>
      </div>
    } @else if (!attributes.hasValue()) {
      <div class="skeleton h-48"></div>
    } @else {
      <div class="space-y-4">
        @for (attr of attributes.value(); track attr.id) {
          <section class="card p-4">
            <div class="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2">
              <div>
                <h2 class="font-bold">
                  {{ attr.name_en }}
                  <span class="ml-1 font-mono text-xs font-normal text-muted">({{ attr.code }})</span>
                </h2>
              </div>
              @if (canWrite()) {
                <button
                  type="button"
                  class="btn-outline py-1 text-xs"
                  (click)="startAddValue(attr)"
                >
                  + Add value
                </button>
              }
            </div>

            <div class="flex flex-wrap gap-2">
              @for (v of attr.values; track v.id) {
                <span
                  class="inline-flex items-center gap-1.5 rounded-full border border-line bg-gray-50 px-3 py-1 text-xs font-semibold"
                >
                  @if (v.color_hex) {
                    <span
                      class="h-3.5 w-3.5 rounded-full border border-black/15"
                      [style.background]="v.color_hex"
                    ></span>
                  }
                  <span>{{ v.label_en }}</span>
                  @if (v.label_bn) {
                    <span class="text-muted">({{ v.label_bn }})</span>
                  }
                </span>
              } @empty {
                <p class="text-xs text-muted">No values yet. Add values like 32, 34, Black, Pink.</p>
              }
            </div>

            @if (addingForId() === attr.id && canWrite()) {
              <form
                class="mt-4 grid gap-3 rounded-lg bg-brand-50/50 p-3 sm:grid-cols-5"
                (submit)="$event.preventDefault(); saveValue(attr)"
              >
                <label class="block">
                  <span class="label">Value key *</span>
                  <input
                    class="input bg-white text-xs"
                    placeholder="e.g. 38D or pink"
                    [value]="valKey()"
                    (input)="valKey.set($any($event.target).value)"
                  />
                </label>
                <label class="block">
                  <span class="label">Label (EN) *</span>
                  <input
                    class="input bg-white text-xs"
                    placeholder="e.g. 38D or Pink"
                    [value]="valLabelEn()"
                    (input)="valLabelEn.set($any($event.target).value)"
                  />
                </label>
                <label class="block">
                  <span class="label">Label (BN)</span>
                  <input
                    class="input bg-white text-xs"
                    placeholder="Optional Bangla"
                    [value]="valLabelBn()"
                    (input)="valLabelBn.set($any($event.target).value)"
                  />
                </label>
                <label class="block">
                  <span class="label">Color hex (optional)</span>
                  <div class="flex items-center gap-1.5">
                    <input
                      type="color"
                      class="h-9 w-10 cursor-pointer rounded border border-line bg-white p-0.5"
                      [value]="valHex() || '#d81b60'"
                      (input)="valHex.set($any($event.target).value)"
                    />
                    <input
                      class="input flex-1 bg-white font-mono text-xs"
                      placeholder="#D81B60"
                      [value]="valHex()"
                      (input)="valHex.set($any($event.target).value)"
                    />
                  </div>
                </label>
                <div class="flex items-end gap-1.5">
                  <button type="submit" class="btn-primary py-2 text-xs" [disabled]="busy()">
                    Save
                  </button>
                  <button
                    type="button"
                    class="btn-outline py-2 text-xs"
                    (click)="addingForId.set(null)"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            }
          </section>
        }
      </div>
    }
  `,
})
export class AttributesPage {
  private readonly catalog = inject(CatalogAdminApi);
  private readonly crud = inject(CrudApi);
  private readonly auth = inject(AdminAuth);
  private readonly toasts = inject(Toasts);
  private readonly runner = actionRunner();

  protected readonly busy = this.runner.busy;
  protected readonly canWrite = computed(() => this.auth.can('catalog.write'));
  protected readonly attributes = rxResource({ stream: () => this.catalog.attributes() });

  protected readonly creatingAttr = signal(false);
  protected readonly newAttrCode = signal('');
  protected readonly newAttrNameEn = signal('');
  protected readonly newAttrDisplay = signal<'button' | 'swatch'>('button');

  protected readonly addingForId = signal<number | null>(null);
  protected readonly valKey = signal('');
  protected readonly valLabelEn = signal('');
  protected readonly valLabelBn = signal('');
  protected readonly valHex = signal('');

  protected startAddValue(attr: Attribute): void {
    this.addingForId.set(attr.id);
    this.valKey.set('');
    this.valLabelEn.set('');
    this.valLabelBn.set('');
    this.valHex.set(attr.display === 'swatch' ? '#d81b60' : '');
  }

  protected async createAttribute(): Promise<void> {
    const code = this.newAttrCode().trim().toLowerCase();
    const name_en = this.newAttrNameEn().trim();
    if (!/^[a-z_]+$/.test(code) || !name_en) {
      this.toasts.error('Code must be lowercase letters/underscores and name is required.');
      return;
    }
    const ok = await this.runner.run(
      () =>
        firstValueFrom(
          this.crud.create('/admin/attribute-defs', {
            code,
            name_en,
            display: this.newAttrDisplay(),
            sort_order: 0,
          }),
        ),
      'Attribute created',
    );
    if (ok) {
      this.creatingAttr.set(false);
      this.newAttrCode.set('');
      this.newAttrNameEn.set('');
      this.attributes.reload();
    }
  }

  protected async saveValue(attr: Attribute): Promise<void> {
    const value = this.valKey().trim();
    const label_en = this.valLabelEn().trim() || value;
    const hex = this.valHex().trim();
    if (!value) {
      this.toasts.error('Enter a value key.');
      return;
    }
    if (hex && !/^#[0-9A-Fa-f]{6}$/.test(hex)) {
      this.toasts.error('Color hex must look like #D81B60.');
      return;
    }
    const ok = await this.runner.run(
      () =>
        firstValueFrom(
          this.catalog.addAttributeValue(attr.id, {
            value,
            label_en,
            label_bn: this.valLabelBn().trim() || null,
            color_hex: hex || null,
            sort_order: attr.values.length,
          }),
        ),
      'Attribute value added',
    );
    if (ok) {
      this.addingForId.set(null);
      this.attributes.reload();
    }
  }
}
