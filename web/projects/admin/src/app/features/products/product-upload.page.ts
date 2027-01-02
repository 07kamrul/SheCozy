import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { EMPTY, firstValueFrom, from, lastValueFrom, mergeMap } from 'rxjs';

import { ApiFailure, errorMessage } from '@shecozy/core/api';
import { TakaPipe } from '@shecozy/core/format';
import { CatalogAdminApi } from '../../core/admin.services';
import { ProductListInput, ProductListResult } from '../../core/admin.types';
import { CanLeave } from '../../core/guards';
import { saveBlob } from '../../shared/download';
import { IMAGE_TYPES } from '../../shared/image-input';
import { shrinkPhoto } from '../../shared/shrink-photo';
import { IconComponent } from '../../shared/icon';
import { actionRunner } from '../../shared/ui';
import {
  COLUMN_HELP,
  UploadedPhotos,
  addPhotos,
  countList,
  photosToUpload,
  sentPhotos,
  summarize,
} from './product-upload.logic';

interface ProductList {
  fileName: string;
  csv: string;
}

const PHOTO_FOLDER = 'products';
const PARALLEL_UPLOADS = 3;
const TEMPLATE_NAME = 'products.csv';
const SERVER_ERROR = 500;
const LEAVE_QUESTION =
  'Your products are still being added. If you leave now, they may not be saved. Leave anyway?';
const LOST_ANSWER =
  'The connection was lost, so your products may have been added already. Look at the product list before you try again.';

/** Add many products at once: a spreadsheet saved as CSV, and the photos it names. */
@Component({
  selector: 'sca-product-upload-page',
  imports: [RouterLink, TakaPipe, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './product-upload.page.html',
  host: { '(window:beforeunload)': 'warnBeforeClosing($event)' },
})
export class ProductUploadPage implements CanLeave {
  private readonly api = inject(CatalogAdminApi);
  private readonly runner = actionRunner();
  private readonly destroyRef = inject(DestroyRef);

  protected readonly busy = this.runner.busy;
  protected readonly columns = COLUMN_HELP;
  protected readonly imageTypes = IMAGE_TYPES;
  protected readonly list = signal<ProductList | null>(null);
  protected readonly photos = signal<readonly File[]>([]);
  protected readonly publish = signal(false);
  protected readonly saved = signal<ProductListResult | null>(null);
  protected readonly thumbnails = signal<ReadonlyMap<string, string>>(new Map());
  private readonly uploaded = signal<UploadedPhotos>(new Map());
  private readonly isSaving = signal(false);

  /** What the server says about the chosen files. Asked again after every choice; saves nothing. */
  protected readonly check = rxResource({
    params: () => {
      const list = this.list();
      return list ? { csv: list.csv, photos: sentPhotos(this.photos()) } : undefined;
    },
    stream: ({ params }) => this.api.importProducts({ ...params, publish: false, dry_run: true }),
  });
  protected readonly checkProblem = computed(() => errorMessage(this.check.error()).en);
  protected readonly found = computed(() => (this.check.hasValue() ? this.check.value() : null));
  protected readonly rows = computed(() =>
    (this.found()?.products ?? []).map((product) => ({ product, summary: summarize(product) })),
  );
  protected readonly total = computed(() => countList(this.found()?.products ?? []));
  protected readonly canSave = computed(
    () => this.rows().length > 0 && !this.found()?.errors.length && !this.busy(),
  );

  private readonly needed = computed(() => this.stillToUpload(new Map()).length);
  protected readonly progress = computed(() => {
    const waiting = this.stillToUpload(this.uploaded()).length;
    return waiting
      ? `Uploading photo ${this.needed() - waiting + 1} of ${this.needed()}…`
      : 'Saving…';
  });

  constructor() {
    effect((onCleanup) => {
      const urls = new Map(this.photos().map((file) => [file.name, URL.createObjectURL(file)]));
      this.thumbnails.set(urls);
      onCleanup(() => urls.forEach((url) => URL.revokeObjectURL(url)));
    });
  }

  canLeave(): boolean {
    return !this.isSaving() || confirm(LEAVE_QUESTION);
  }

  /** Browsers ask in their own words before the tab is closed or reloaded. */
  protected warnBeforeClosing(event: Event): void {
    if (this.isSaving()) event.preventDefault();
  }

  protected async downloadTemplate(): Promise<void> {
    await this.runner.run(async () => {
      saveBlob(await firstValueFrom(this.api.productListTemplate()), TEMPLATE_NAME);
    });
  }

  protected async chooseList(event: Event): Promise<void> {
    const [file] = this.takeFiles(event);
    if (file) this.list.set({ fileName: file.name, csv: await file.text() });
  }

  protected choosePhotos(event: Event): void {
    const files = this.takeFiles(event);
    this.photos.update((chosen) => addPhotos(chosen, files));
  }

  protected async save(): Promise<void> {
    const list = this.list();
    if (!list || !this.canSave()) return;
    this.isSaving.set(true);
    await this.runner.run(async () => {
      await this.uploadPhotos();
      if (this.destroyRef.destroyed) return; // the user left, so nothing may go on sale behind their back
      const result = await this.addProducts({
        csv: list.csv,
        photos: sentPhotos(this.photos(), this.uploaded()),
        publish: this.publish(),
        dry_run: false,
      });
      if (result.is_saved) this.saved.set(result);
      else this.check.set(result); // the shop changed since the check, so show what does not fit now
    });
    this.isSaving.set(false);
  }

  protected startOver(): void {
    this.list.set(null);
    this.photos.set([]);
    this.uploaded.set(new Map());
    this.publish.set(false);
    this.saved.set(null);
  }

  /** Empties the field too, so the same file can be chosen again after correcting it. */
  private takeFiles(event: Event): readonly File[] {
    const field = event.target as HTMLInputElement;
    const files = Array.from(field.files ?? []);
    field.value = '';
    return files;
  }

  private stillToUpload(uploaded: UploadedPhotos): readonly File[] {
    return photosToUpload(this.found()?.products ?? [], this.photos(), uploaded);
  }

  /** Without an answer nobody knows whether the products were saved, so trying again could be wrong. */
  private async addProducts(input: ProductListInput): Promise<ProductListResult> {
    try {
      return await firstValueFrom(this.api.importProducts(input));
    } catch (err) {
      const isAnswered = err instanceof ApiFailure && err.status > 0 && err.status < SERVER_ERROR;
      throw isAnswered ? err : new ApiFailure('ANSWER_LOST', LOST_ANSWER, 0);
    }
  }

  /**
   * After an error, trying again continues with the photos that are left. That is why the ones on their way
   * are waited for: otherwise they would be sent a second time.
   */
  private async uploadPhotos(): Promise<void> {
    const failures: unknown[] = [];
    const upload = (file: File) =>
      failures.length || this.destroyRef.destroyed
        ? EMPTY
        : this.uploadPhoto(file).catch((err: unknown) => void failures.push(err));
    const uploads = from(this.stillToUpload(this.uploaded())).pipe(
      mergeMap(upload, PARALLEL_UPLOADS),
    );
    await lastValueFrom(uploads, { defaultValue: undefined });
    if (failures.length) throw failures[0];
  }

  private async uploadPhoto(file: File): Promise<void> {
    try {
      const { url } = await firstValueFrom(this.api.upload(await shrinkPhoto(file), PHOTO_FOLDER));
      this.uploaded.update((done) => new Map([...done, [file, url]]));
    } catch (err) {
      throw new ApiFailure('PHOTO_NOT_UPLOADED', `${file.name}: ${errorMessage(err).en}`, 0);
    }
  }
}
