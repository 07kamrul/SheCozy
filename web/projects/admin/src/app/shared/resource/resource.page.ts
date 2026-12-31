import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { rxResource } from '@angular/core/rxjs-interop';
import { firstValueFrom, map } from 'rxjs';

import { Api, errorMessage } from '@shecozy/core/api';
import { TakaPipe } from '@shecozy/core/format';
import { Toasts } from '@shecozy/core/toasts';
import { PaginationComponent } from '@shecozy/shared/pagination';
import { AdminAuth } from '../../core/admin-auth';
import { CatalogAdminApi, CrudApi, PAGE_SIZE } from '../../core/admin.services';
import { IconComponent } from '../icon';
import { FieldErrors, toFormValues, toPayload } from './resource-form.logic';
import { FieldDef, FormValues, ResourceConfig, ResourceItem } from './resource.types';

/** Generic list + side-panel form for a ResourceConfig passed via route data. */
@Component({
  selector: 'sca-resource-page',
  imports: [DatePipe, TakaPipe, PaginationComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown.escape)': 'close()',
  },
  templateUrl: './resource.page.html',
})
export class ResourcePage {
  private readonly crud = inject(CrudApi);
  private readonly api = inject(Api);
  private readonly catalog = inject(CatalogAdminApi);
  private readonly toasts = inject(Toasts);
  private readonly auth = inject(AdminAuth);

  readonly resource = input.required<ResourceConfig>();

  protected readonly search = linkedSignal(() => (this.resource(), ''));
  protected readonly page = linkedSignal(() => (this.resource(), this.search(), 1));
  protected readonly pageSize = PAGE_SIZE;
  protected readonly canWrite = computed(() => this.auth.can(this.resource().writePermission));

  protected readonly rows = rxResource({
    params: () => ({ cfg: this.resource(), q: this.search(), page: this.page() }),
    stream: ({ params }) =>
      params.cfg.unpaged
        ? this.api
            .get<ResourceItem[]>(params.cfg.endpoint)
            .pipe(map((items) => ({ items, total: items.length })))
        : this.crud
            .list<ResourceItem>(params.cfg.endpoint, {
              q: params.q || null,
              page: params.page,
              limit: PAGE_SIZE,
            })
            .pipe(map((r) => ({ items: r.items, total: r.meta.total }))),
  });

  /** null = closed; {item:null} = create; {item} = edit. */
  protected readonly editing = signal<{ item: ResourceItem | null } | null>(null);
  protected readonly values = signal<FormValues>({});
  protected readonly errors = signal<FieldErrors>({});
  protected readonly saving = signal(false);
  protected readonly uploading = signal<string | null>(null);

  protected idOf(item: ResourceItem): string | number {
    return item[this.resource().idKey ?? 'id'] as string | number;
  }

  protected cell(item: ResourceItem, key: string): unknown {
    return item[key];
  }

  protected visibleFields(): readonly FieldDef[] {
    const isCreate = this.editing()?.item === null;
    return this.resource().fields.filter((f) => isCreate || !f.createOnly);
  }

  protected open(item: ResourceItem | null): void {
    this.values.set(toFormValues(this.resource().fields, item));
    this.errors.set({});
    this.editing.set({ item });
  }

  protected close(): void {
    this.editing.set(null);
  }

  protected setValue(key: string, value: string | boolean): void {
    this.values.update((v) => ({ ...v, [key]: value }));
  }

  protected async upload(field: FieldDef, event: Event): Promise<void> {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    this.uploading.set(field.key);
    try {
      const res = await firstValueFrom(this.catalog.upload(file, this.resource().key));
      this.setValue(field.key, res.url);
    } catch (err) {
      this.toasts.error(errorMessage(err));
    } finally {
      this.uploading.set(null);
    }
  }

  protected async save(): Promise<void> {
    const state = this.editing();
    if (!state) return;
    const isCreate = state.item === null;
    const { payload, errors } = toPayload(this.resource().fields, this.values(), isCreate);
    this.errors.set(errors);
    if (Object.keys(errors).length) return;
    this.saving.set(true);
    try {
      const cfg = this.resource();
      if (isCreate) await firstValueFrom(this.crud.create(cfg.endpoint, payload));
      else await firstValueFrom(this.crud.update(cfg.endpoint, this.idOf(state.item!), payload));
      this.toasts.success(isCreate ? 'Created' : 'Saved');
      this.close();
      this.rows.reload();
    } catch (err) {
      this.toasts.error(errorMessage(err));
    } finally {
      this.saving.set(false);
    }
  }

  protected async remove(item: ResourceItem): Promise<void> {
    if (!confirm('Delete this item? This cannot be undone.')) return;
    try {
      await firstValueFrom(this.crud.remove(this.resource().endpoint, this.idOf(item)));
      this.toasts.success('Deleted');
      this.close();
      this.rows.reload();
    } catch (err) {
      this.toasts.error(errorMessage(err));
    }
  }
}
