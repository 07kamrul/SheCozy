import {
  ChangeDetectionStrategy,
  Component,
  HostListener,
  inject,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import { TakaPipe } from '../../core/format';
import { Toasts } from '../../core/toasts';
import { FocusTrapDirective } from '../focus-trap';
import { CropCanvasComponent } from './crop-canvas';
import { RequestGate } from './request-gate';
import { Rect, fullCrop, validateImageFile } from './image-math';
import { cropToJpeg, decodeToCanvas } from './image-pipeline';
import { ImageSearchHit, ImageSearchStore, imageSearchError } from './image-search.store';

type Step = 'pick' | 'crop' | 'results';

const FILE_PROBLEMS = {
  type: 'Please choose a JPEG, PNG or WebP photo.',
  size: 'That photo is too large. Please choose one under 20 MB.',
} as const;

@Component({
  selector: 'sc-image-search-dialog',
  imports: [RouterLink, TakaPipe, CropCanvasComponent, FocusTrapDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (store.open()) {
      <div class="fixed inset-0 z-[60] flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label="Search by photo">
        <div class="absolute inset-0 bg-black/50" (click)="close()"></div>
        <div scFocusTrap class="relative max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl">
          <div class="mb-3 flex items-center justify-between">
            <h2 class="text-lg font-bold">Search by photo</h2>
            <button type="button" class="p-2 text-2xl leading-none" aria-label="Close" (click)="close()">×</button>
          </div>

          @switch (step()) {
            @case ('pick') {
              <div
                class="rounded-lg border-2 border-dashed p-6 text-center transition"
                [class]="dragging() ? 'border-brand-500 bg-brand-50' : 'border-line'"
                (dragover)="onDragOver($event)"
                (dragleave)="dragging.set(false)"
                (drop)="onDrop($event)"
              >
                <p class="text-4xl" aria-hidden="true">📷</p>
                <p class="mt-2 text-sm text-muted">Drag a photo here, paste one (Ctrl+V), or choose below.</p>
                <div class="mt-4 flex flex-wrap justify-center gap-3">
                  <button type="button" class="btn-primary" (click)="upload.click()">Upload a photo</button>
                  <button type="button" class="btn-outline" (click)="camera.click()">Take a photo</button>
                </div>
                <input #upload type="file" class="hidden" accept="image/jpeg,image/png,image/webp" (change)="onFile($event)" />
                <input #camera type="file" class="hidden" accept="image/*" capture="environment" (change)="onFile($event)" />
              </div>
            }
            @case ('crop') {
              @if (canvas(); as c) {
                <p class="mb-2 text-sm text-muted">Drag the box to focus on the item you want to find.</p>
                <sc-crop-canvas [source]="c" [crop]="crop()" (cropChange)="crop.set($event)" />
                <div class="mt-4 flex justify-end gap-2">
                  <button type="button" class="btn-outline" [disabled]="busy()" (click)="reset()">Choose another</button>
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
                      <a [routerLink]="['/product', r.slug]" class="block overflow-hidden rounded-lg border border-line hover:shadow-md" (click)="close()">
                        <img [src]="r.image_url || '/placeholder-product.svg'" [alt]="r.name" class="aspect-[3/4] w-full object-cover" loading="lazy" />
                        <span class="block p-2 text-sm">
                          <span class="line-clamp-2 font-medium">{{ r.name }}</span>
                          @if (r.price) { <span class="font-bold text-brand-600">{{ r.price | taka }}</span> }
                        </span>
                      </a>
                    </li>
                  }
                </ul>
              } @else {
                <p class="rounded-lg bg-brand-50 p-4 text-center text-sm">We could not find similar products. Try a clearer photo or crop closer to the item.</p>
              }
              <div class="mt-4 text-right"><button type="button" class="btn-outline" (click)="reset()">Search another photo</button></div>
            }
          }
          @if (busy() && step() === 'pick') { <p class="mt-3 text-center text-sm text-muted">Preparing your photo…</p> }
        </div>
      </div>
    }
  `,
})
export class ImageSearchDialogComponent {
  protected readonly store = inject(ImageSearchStore);
  private readonly toasts = inject(Toasts);
  private readonly gate = new RequestGate();

  protected readonly step = signal<Step>('pick');
  protected readonly dragging = signal(false);
  protected readonly busy = signal(false);
  protected readonly canvas = signal<HTMLCanvasElement | null>(null);
  protected readonly crop = signal<Rect>({ x: 0, y: 0, w: 1, h: 1 });
  protected readonly results = signal<readonly ImageSearchHit[]>([]);

  @HostListener('document:keydown.escape')
  protected onEscape(): void {
    if (this.store.open()) this.close();
  }

  @HostListener('document:paste', ['$event'])
  protected onPaste(event: ClipboardEvent): void {
    if (!this.store.open() || this.step() !== 'pick') return;
    const file = Array.from(event.clipboardData?.files ?? []).find((f) => f.type.startsWith('image/'));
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
    this.gate.invalidate();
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
    const token = this.gate.begin();
    this.busy.set(true);
    try {
      const blob = await cropToJpeg(source, this.crop());
      const hits = await this.store.search(blob);
      if (!this.gate.isCurrent(token)) return;
      this.results.set(hits);
      this.step.set('results');
    } catch (err) {
      if (this.gate.isCurrent(token)) this.toasts.error(imageSearchError(err));
    } finally {
      if (this.gate.isCurrent(token)) this.busy.set(false);
    }
  }

  private async load(file: File): Promise<void> {
    const problem = validateImageFile(file);
    if (problem) {
      this.toasts.error(FILE_PROBLEMS[problem]);
      return;
    }
    this.busy.set(true);
    try {
      const canvas = await decodeToCanvas(file);
      this.canvas.set(canvas);
      this.crop.set(fullCrop({ w: canvas.width, h: canvas.height }));
      this.step.set('crop');
    } catch {
      this.toasts.error('We could not read that photo. Please try a different one.');
    } finally {
      this.busy.set(false);
    }
  }
}
