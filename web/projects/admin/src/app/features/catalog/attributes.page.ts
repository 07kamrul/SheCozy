import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';

import { Toasts } from '@shecozy/core/toasts';
import { AdminAuth } from '../../core/admin-auth';
import { CatalogAdminApi, CrudApi } from '../../core/admin.services';
import { Attribute } from '../../core/admin.types';
import { IconComponent } from '../../shared/icon';
import { actionRunner } from '../../shared/ui';

@Component({
  selector: 'sca-attributes-page',
  imports: [RouterLink, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="mb-5 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 class="text-2xl font-bold tracking-tight text-ink">Attributes &amp; Values</h1>
        <p class="mt-0.5 text-sm text-muted">
          Manage product options (Size, Color, Cup Size) and selectable values used for variants.
        </p>
      </div>
      <div class="flex flex-wrap gap-2">
        <a routerLink="/r/attribute-defs" class="btn-outline py-2 text-xs text-ink sm:text-sm">
          Edit definitions
        </a>
        @if (canWrite()) {
          <button
            type="button"
            class="btn-primary py-2 text-xs sm:text-sm"
            (click)="creatingAttr.update((v) => !v)"
          >
            <sca-icon name="plus" [size]="15" />
            <span>New attribute</span>
          </button>
        }
      </div>
    </div>

    @if (creatingAttr() && canWrite()) {
      <form
        class="card mb-5 grid gap-3.5 border-brand-200 p-5 sm:grid-cols-4"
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
          <button type="submit" class="btn-primary py-2" [disabled]="busy()">Create</button>
          <button type="button" class="btn-outline py-2" (click)="creatingAttr.set(false)">
            Cancel
          </button>
        </div>
      </form>
    }

    @if (attributes.error()) {
      <div class="card flex items-center justify-between border-error/30 bg-error-soft/40 p-5 text-sm text-[#93000a]">
        <span>Could not load attributes.</span>
        <button type="button" class="btn-outline py-1 text-xs" (click)="attributes.reload()">
          Retry
        </button>
      </div>
    } @else if (!attributes.hasValue()) {
      <div class="skeleton h-48 rounded-card"></div>
    } @else {
      <div class="space-y-4">
        @for (attr of attributes.value(); track attr.id) {
          <section class="card p-5">
            <div class="mb-3.5 flex flex-wrap items-center justify-between gap-2 border-b border-line/60 pb-3">
              <div class="flex items-center gap-2">
                <h2 class="text-base font-bold text-ink">{{ attr.name_en }}</h2>
                <span class="rounded-md bg-surface-low px-2 py-0.5 font-mono text-xs text-muted">
                  {{ attr.code }}
                </span>
              </div>
              @if (canWrite()) {
                <button
                  type="button"
                  class="btn-outline py-1.5 text-xs"
                  (click)="startAddValue(attr)"
                >
                  <sca-icon name="plus" [size]="13" />
                  <span>Add value</span>
                </button>
              }
            </div>

            <div class="flex flex-wrap gap-2">
              @for (v of attr.values; track v.id) {
                <span
                  class="inline-flex items-center gap-1.5 rounded-full border border-line/80 bg-surface-low/60 px-3 py-1 text-xs font-semibold text-ink"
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
                class="mt-4 grid gap-3 rounded-xl border border-brand-200 bg-brand-50/60 p-4 sm:grid-cols-5"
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
                      class="h-9 w-10 cursor-pointer rounded-md border border-line bg-white p-0.5"
                      [value]="valHex() || '#7f1a39'"
                      (input)="valHex.set($any($event.target).value)"
                    />
                    <input
                      class="input flex-1 bg-white font-mono text-xs"
                      placeholder="#7F1A39"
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
    this.valHex.set(attr.display === 'swatch' ? '#7f1a39' : '');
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
      this.toasts.error('Color hex must look like #7F1A39.');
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
