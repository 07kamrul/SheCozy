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
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom, map, of } from 'rxjs';

import { errorMessage } from '@shecozy/core/api';
import { Toasts } from '@shecozy/core/toasts';
import { AdminAuth } from '../../core/admin-auth';
import { StoreLink } from '../../core/store-link';
import { AdminProduct, AdminVariant, ProductImageIn } from '../../core/admin.types';
import { CatalogAdminApi } from '../../core/admin.services';
import { IconComponent } from '../../shared/icon';
import { StatusBadgeComponent, actionRunner } from '../../shared/ui';
import {
  EMPTY_PRODUCT_FORM,
  ProductErrors,
  ProductForm,
  combinationCount,
  formToInput,
  moveItem,
  productToForm,
  validateProduct,
} from './product-form.logic';

interface VariantDraft {
  price: string;
  compare_at_price: string;
  cost_price: string;
  sku: string;
  is_active: boolean;
}

@Component({
  selector: 'sca-product-edit-page',
  imports: [RouterLink, StatusBadgeComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './product-edit.page.html',
})
export class ProductEditPage {
  private readonly api = inject(CatalogAdminApi);
  private readonly router = inject(Router);
  private readonly toasts = inject(Toasts);
  private readonly auth = inject(AdminAuth);
  protected readonly storeLink = inject(StoreLink);
  private readonly runner = actionRunner();

  /** Route param: numeric id or "new". */
  readonly id = input.required<string>();
  protected readonly productId = computed(() => (this.id() === 'new' ? null : Number(this.id())));
  protected readonly isNew = computed(() => this.productId() === null);
  protected readonly canWrite = computed(() => this.auth.can('products.write'));
  protected readonly busy = this.runner.busy;

  protected readonly product = rxResource({
    params: () => this.productId() ?? undefined,
    stream: ({ params }) => this.api.product(params),
  });
  protected readonly categories = rxResource({ stream: () => this.api.categories() });
  protected readonly attributes = rxResource({ stream: () => this.api.attributes() });
  protected readonly brands = rxResource({
    stream: () => this.api.brands().pipe(map((r) => r.items)),
  });
  protected readonly sizeCharts = rxResource({
    stream: () => this.api.sizeCharts().pipe(map((r) => r.items)),
  });
  protected readonly colorValues = computed(
    () => this.attributes.value()?.find((a) => a.code === 'color')?.values ?? [],
  );

  protected readonly form = signal<ProductForm>(EMPTY_PRODUCT_FORM);
  protected readonly errors = signal<ProductErrors>({});
  protected readonly uploading = signal(false);

  // Variant generation
  protected readonly genSelection = signal<Readonly<Record<string, readonly number[]>>>({});
  protected readonly genPrice = signal('');
  protected readonly genCompare = signal('');
  protected readonly genCost = signal('');
  protected readonly genStock = signal('0');
  protected readonly genCount = computed(() => combinationCount(this.genSelection()));
  protected readonly drafts = signal<Readonly<Record<number, VariantDraft>>>({});

  constructor() {
    effect(() => {
      if (this.product.hasValue()) this.load(this.product.value());
    });
  }

  private load(p: AdminProduct): void {
    this.form.set(productToForm(p));
    this.drafts.set(Object.fromEntries(p.variants.map((v) => [v.id, this.toDraft(v)])));
  }

  private toDraft(v: AdminVariant): VariantDraft {
    return {
      price: v.price,
      compare_at_price: v.compare_at_price ?? '',
      cost_price: v.cost_price,
      sku: v.sku,
      is_active: v.is_active,
    };
  }

  protected set<K extends keyof ProductForm>(key: K, value: ProductForm[K]): void {
    this.form.update((f) => ({ ...f, [key]: value }));
  }

  protected toggleCategory(id: number, checked: boolean): void {
    const ids = this.form().category_ids;
    this.set('category_ids', checked ? [...ids, id] : ids.filter((x) => x !== id));
  }

  protected updateImage(index: number, patch: Partial<ProductImageIn>): void {
    this.set(
      'images',
      this.form().images.map((img, i) => (i === index ? { ...img, ...patch } : img)),
    );
  }

  protected moveImage(index: number, delta: number): void {
    this.set('images', moveItem(this.form().images, index, index + delta));
  }

  protected removeImage(index: number): void {
    this.set(
      'images',
      this.form().images.filter((_, i) => i !== index),
    );
  }

  protected addImageUrl(url: string): void {
    const clean = url.trim();
    if (clean)
      this.set('images', [...this.form().images, { url: clean, alt: null, color_value_id: null }]);
  }

  protected async uploadImages(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const files = Array.from(input.files ?? []);
    if (!files.length) return;
    this.uploading.set(true);
    try {
      for (const file of files) {
        const res = await firstValueFrom(this.api.upload(file, 'products'));
        this.addImageUrl(res.url);
      }
    } catch (err) {
      this.toasts.error(errorMessage(err));
    } finally {
      this.uploading.set(false);
      input.value = '';
    }
  }

  protected async save(): Promise<void> {
    const errors = validateProduct(this.form());
    this.errors.set(errors);
    if (Object.keys(errors).length) {
      this.toasts.error('Please fix the highlighted fields.');
      return;
    }
    const input = formToInput(this.form());
    const id = this.productId();
    await this.runner.run(async () => {
      if (id === null) {
        const created = await firstValueFrom(this.api.createProduct(input));
        this.toasts.success('Product created — now add variants');
        await this.router.navigate(['/products', created.id]);
      } else {
        this.load(await firstValueFrom(this.api.updateProduct(id, input)));
        this.toasts.success('Product saved');
      }
    });
  }

  protected async remove(): Promise<void> {
    const id = this.productId();
    if (id === null || !confirm('Delete this product? Orders keep their history.')) return;
    const ok = await this.runner.run(
      () => firstValueFrom(this.api.deleteProduct(id)),
      'Product deleted',
    );
    if (ok) await this.router.navigateByUrl('/products');
  }

  protected toggleGenValue(attributeId: number, valueId: number): void {
    this.genSelection.update((sel) => {
      const key = String(attributeId);
      const current = sel[key] ?? [];
      return {
        ...sel,
        [key]: current.includes(valueId)
          ? current.filter((v) => v !== valueId)
          : [...current, valueId],
      };
    });
  }

  protected isGenSelected(attributeId: number, valueId: number): boolean {
    return (this.genSelection()[String(attributeId)] ?? []).includes(valueId);
  }

  protected async generate(): Promise<void> {
    const id = this.productId();
    const price = Number(this.genPrice());
    if (id === null || this.genCount() === 0 || !Number.isFinite(price) || price <= 0) {
      this.toasts.error('Pick at least one value and a selling price.');
      return;
    }
    const selection = Object.fromEntries(
      Object.entries(this.genSelection())
        .filter(([, ids]) => ids.length)
        .map(([k, ids]) => [k, [...ids]]),
    );
    await this.runner.run(async () => {
      const p = await firstValueFrom(
        this.api.generateVariants(id, {
          value_ids_by_attribute: selection,
          price,
          compare_at_price: this.genCompare() ? Number(this.genCompare()) : null,
          cost_price: Number(this.genCost()) || 0,
          opening_stock: Math.max(0, Math.trunc(Number(this.genStock()) || 0)),
        }),
      );
      this.load(p);
      this.genSelection.set({});
    }, 'Variants generated');
  }

  protected setDraft(variantId: number, patch: Partial<VariantDraft>): void {
    this.drafts.update((d) => ({ ...d, [variantId]: { ...d[variantId], ...patch } }));
  }

  protected async saveVariant(v: AdminVariant): Promise<void> {
    const d = this.drafts()[v.id];
    const price = Number(d.price);
    if (!Number.isFinite(price) || price <= 0) {
      this.toasts.error('Price must be a positive number.');
      return;
    }
    await this.runner.run(async () => {
      await firstValueFrom(
        this.api.updateVariant(v.id, {
          sku: d.sku.trim(),
          price,
          compare_at_price: d.compare_at_price ? Number(d.compare_at_price) : null,
          cost_price: Number(d.cost_price) || 0,
          is_active: d.is_active,
        }),
      );
      this.product.reload();
    }, `Saved ${d.sku}`);
  }

  protected readonly emptyBrands = of([]);
}
