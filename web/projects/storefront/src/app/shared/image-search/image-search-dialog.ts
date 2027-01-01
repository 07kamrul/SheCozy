import { ChangeDetectionStrategy, Component, HostListener, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { PLACEHOLDER_IMAGE } from '../../core/brand';
import { TakaPipe } from '../../core/format';
import { I18nStore } from '../../core/i18n.store';
import { Toasts } from '../../core/toasts';
import { DialogDirective } from '../dialog.directive';
import { IconComponent } from '../icon';
import { CropCanvasComponent } from './crop-canvas';
import { Rect, fullCrop, validateImageFile } from './image-math';
import { cropToJpeg, decodeToCanvas } from './image-pipeline';
import {
  ImageSearchHit,
  ImageSearchStore,
  PHOTO_PROBLEMS,
  imageSearchError,
} from './image-search.store';

type Step = 'pick' | 'crop' | 'results';

@Component({
  selector: 'sc-image-search-dialog',
  imports: [CropCanvasComponent, DialogDirective, IconComponent, RouterLink, TakaPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (store.open()) {
      <div
        class="fixed inset-0 z-[60] flex items-end justify-center sm:items-center"
        role="dialog"
        aria-modal="true"
        aria-label="Search by photo"
        (scDialog)="close()"
      >
        <div class="absolute inset-0 bg-plum/50" (click)="close()"></div>
        <div
          class="relative max-h-[92vh] w-full overflow-y-auto rounded-[12px] border border-[#f0f0f0] bg-white p-4 shadow-[0_10px_30px_rgba(0,0,0,0.16)]"
          [class]="step() === 'pick' ? 'max-w-[310px]' : 'max-w-lg'"
        >
          <div class="mb-2 flex items-center justify-between">
            <h2 class="text-[15px] font-bold text-[#111111]">
              {{ i18n.locale() === 'bn' ? 'ছবি দিয়ে সার্চ করুন' : 'Search by image' }}
            </h2>
            <button
              type="button"
              class="flex size-7 items-center justify-center rounded-full text-[#777777] transition hover:bg-gray-100 hover:text-[#111111]"
              aria-label="Close"
              (click)="close()"
            >
              <sc-icon name="x" class="size-4" />
            </button>
          </div>

          @switch (step()) {
            @case ('pick') {
              <p class="mb-3 text-[12px] leading-snug text-[#666666]">
                {{
                  i18n.locale() === 'bn'
                    ? 'ছবি দিয়ে পছন্দের পণ্য সহজেই খুঁজে নিন'
                    : 'Find what you love with better prices by using an image search'
                }}
              </p>
              <div
                class="rounded-[8px] border-[1.5px] border-dashed px-3 py-[22px] text-center transition"
                [class]="
                  dragging()
                    ? 'border-bs-cta bg-[#fff0f6]'
                    : 'border-[#dcdcdc] bg-[#f8f9fa]'
                "
                (dragover)="onDragOver($event)"
                (dragleave)="dragging.set(false)"
                (drop)="onDrop($event)"
              >
                <sc-icon name="camera" class="mx-auto size-8 text-[#888888]" />
                <p class="mt-2 text-[12.5px] text-[#888888]">
                  {{ i18n.locale() === 'bn' ? 'ছবি এখানে ড্র্যাগ করুন' : 'Drag an image here' }}
                </p>
              </div>
              <div class="mt-3 flex items-center justify-center gap-2">
                <button
                  type="button"
                  class="inline-flex h-[30px] items-center justify-center rounded-[20px] bg-bs-modal px-3.5 text-[11.5px] font-semibold text-white transition hover:bg-[#c80059]"
                  (click)="upload.click()"
                >
                  {{ i18n.locale() === 'bn' ? 'ছবি আপলোড করুন' : 'Upload a photo' }}
                </button>
                <button
                  type="button"
                  class="inline-flex h-[30px] items-center justify-center gap-1 rounded-[20px] bg-[#1f2937] px-3.5 text-[11.5px] font-semibold text-white transition hover:bg-[#111111]"
                  (click)="camera.click()"
                >
                  <sc-icon name="camera" class="size-3.5" />
                  {{ i18n.locale() === 'bn' ? 'ছবি তুলুন' : 'Take a photo' }}
                </button>
              </div>
              <p class="mt-3 text-center text-[11px] text-[#777777]">
                {{
                  i18n.locale() === 'bn'
                    ? '*দ্রুত সার্চের জন্য CTRL+V চেপে ছবি পেস্ট করুন'
                    : '*For a quick search hit CTRL+V to paste an image into the search box'
                }}
              </p>
              <input
                #upload
                type="file"
                class="hidden"
                tabindex="-1"
                accept="image/jpeg,image/png,image/webp"
                (change)="onFile($event)"
              />
              <input
                #camera
                type="file"
                class="hidden"
                tabindex="-1"
                accept="image/*"
                capture="environment"
                (change)="onFile($event)"
              />
            }
            @case ('crop') {
              @if (canvas(); as c) {
                <p class="mb-2 text-sm text-muted">
                  Drag the box to focus on the item you want to find.
                </p>
                <sc-crop-canvas [source]="c" [crop]="crop()" (cropChange)="crop.set($event)" />
                <div class="mt-4 flex justify-end gap-2">
                  <button type="button" class="btn-outline" [disabled]="busy()" (click)="reset()">
                    Choose another
                  </button>
                  <button type="button" class="btn-primary" [disabled]="busy()" (click)="search()">
                    {{ busy() ? 'Searching…' : 'Find similar products' }}
                  </button>
                </div>
              }
            }
            @case ('results') {
              @if (results().length) {
                <ul class="grid grid-cols-2 gap-3">
                  @for (r of results(); track r.slug) {
                    <li>
                      <a
                        [routerLink]="['/product', r.slug]"
                        class="block overflow-hidden rounded-md border border-line hover:shadow-md"
                        (click)="close()"
                      >
                        <img
                          [src]="r.image_url || placeholder"
                          [alt]="r.name"
                          class="aspect-[3/4] w-full object-cover"
                          loading="lazy"
                        />
                        <span class="block p-2 text-sm">
                          <span class="line-clamp-2 font-medium">{{ r.name }}</span>
                          @if (r.price) {
                            <span class="font-bold text-brand-600">{{ r.price | taka }}</span>
                          }
                        </span>
                      </a>
                    </li>
                  }
                </ul>
              } @else {
                <p class="rounded-md bg-brand-50 p-4 text-center text-sm">
                  We could not find similar products. Try a clearer photo or crop closer to the
                  item.
                </p>
              }
              <div class="mt-4 text-right">
                <button type="button" class="btn-outline" (click)="reset()">
                  Search another photo
                </button>
              </div>
            }
          }
          @if (busy() && step() === 'pick') {
            <p class="mt-3 text-center text-sm text-muted">Preparing your photo…</p>
          }
        </div>
      </div>
    }
  `,
})
export class ImageSearchDialogComponent {
  protected readonly placeholder = PLACEHOLDER_IMAGE;
  protected readonly store = inject(ImageSearchStore);
  protected readonly i18n = inject(I18nStore);
  private readonly toasts = inject(Toasts);

  protected readonly step = signal<Step>('pick');
  protected readonly dragging = signal(false);
  protected readonly busy = signal(false);
  protected readonly canvas = signal<HTMLCanvasElement | null>(null);
  protected readonly crop = signal<Rect>({ x: 0, y: 0, w: 1, h: 1 });
  protected readonly results = signal<readonly ImageSearchHit[]>([]);

  /** Goes up whenever the dialog starts over, so an answer that comes late is left out. */
  private round = 0;

  @HostListener('document:paste', ['$event'])
  protected onPaste(event: ClipboardEvent): void {
    if (!this.store.open() || this.step() !== 'pick') return;
    const file = Array.from(event.clipboardData?.files ?? []).find((f) =>
      f.type.startsWith('image/'),
    );
    if (file) {
      event.preventDefault();
      void this.load(file);
    }
  }

  protected close(): void {
    this.store.close();
    this.reset();
  }

  protected reset(): void {
    this.round += 1;
    this.step.set('pick');
    this.canvas.set(null);
    this.results.set([]);
    this.busy.set(false);
  }

  protected onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(true);
  }

  protected onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(false);
    const file = event.dataTransfer?.files?.[0];
    if (file) void this.load(file);
  }

  protected onFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) void this.load(file);
  }

  protected async search(): Promise<void> {
    const source = this.canvas();
    if (!source || this.busy()) return;
    const round = this.round;
    this.busy.set(true);
    try {
      const blob = await cropToJpeg(source, this.crop());
      const hits = await this.store.search(blob);
      if (round !== this.round) return;
      this.results.set(hits);
      this.step.set('results');
    } catch (err) {
      if (round === this.round) this.toasts.error(imageSearchError(err));
    } finally {
      if (round === this.round) this.busy.set(false);
    }
  }

  private async load(file: File): Promise<void> {
    const problem = validateImageFile(file);
    if (problem) {
      this.toasts.error(PHOTO_PROBLEMS[problem]);
      return;
    }
    const round = this.round;
    this.busy.set(true);
    try {
      const canvas = await decodeToCanvas(file);
      if (round !== this.round) return;
      this.canvas.set(canvas);
      this.crop.set(fullCrop({ w: canvas.width, h: canvas.height }));
      this.step.set('crop');
    } catch {
      if (round !== this.round) return;
      this.toasts.error(PHOTO_PROBLEMS.unreadable);
    } finally {
      if (round === this.round) this.busy.set(false);
    }
  }
}
