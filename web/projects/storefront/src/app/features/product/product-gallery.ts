import { NgOptimizedImage } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';

import { ProductImage } from '../../core/api.types';
import { TPipe } from '../../core/t.pipe';
import { IconComponent } from '../../shared/icon';
import { parseVideoUrl } from './video-embed';

const SLIDE = 'relative aspect-[3/4] shrink-0 snap-start overflow-hidden';
/** On phones the edge of the next photo stays in sight, so that it is clear there are more. */
const ONE_OF_MANY = ' w-[calc(100%-1.5rem)] md:w-full';
const ONLY_ONE = ' w-full';
const ARROW =
  'absolute top-1/2 z-10 hidden size-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 shadow-md transition hover:bg-white hover:text-brand-600 md:flex';
const THUMB =
  'h-16 w-12 shrink-0 overflow-hidden rounded-lg border-2 transition lg:h-24 lg:w-[4.5rem]';

/**
 * Photos of a product, swiped with a finger or moved with arrows and small photos. A mouse enlarges the part
 * it is over. A video comes after the photos. Content, such as the heart, goes to the upper right corner.
 */
@Component({
  selector: 'sc-product-gallery',
  imports: [IconComponent, NgOptimizedImage, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <section
      class="lg:grid lg:grid-cols-[4.5rem_minmax(0,1fr)] lg:gap-3"
      [attr.aria-label]="'product.photos' | t: { name: name() }"
    >
      <div
        class="relative -mx-4 sm:mx-0"
        [class]="count() > 1 ? 'lg:col-start-2' : 'lg:col-span-full'"
      >
        <div
          #track
          class="no-scrollbar flex snap-x snap-mandatory gap-1.5 overflow-x-auto scroll-smooth sm:rounded-2xl md:gap-0"
          role="group"
          tabindex="0"
          [attr.aria-label]="'product.photos' | t: { name: name() }"
          (scroll)="follow()"
        >
          @for (photo of photos(); track photo.id; let i = $index) {
            <div
              [class]="slide() + ' cursor-zoom-in bg-brand-50'"
              role="group"
              aria-roledescription="slide"
              [attr.aria-label]="'slider.position' | t: { n: i + 1, count: count() }"
              (pointermove)="enlarge($event)"
              (pointerleave)="enlargedAt.set(null)"
            >
              <img
                [ngSrc]="photo.url"
                [alt]="photo.alt || name()"
                fill
                [priority]="photo.id === startedWith()"
                sizes="(max-width: 768px) 100vw, 45vw"
                class="object-cover transition-transform duration-150"
                [style.transform-origin]="enlargedAt()"
                [style.transform]="enlargedAt() && i === index() ? 'scale(1.8)' : null"
              />
            </div>
          }
          @if (video(); as film) {
            <div
              [class]="slide() + ' flex items-center justify-center bg-ink text-white'"
              role="group"
              aria-roledescription="slide"
              [attr.aria-label]="'slider.position' | t: { n: count(), count: count() }"
            >
              @if (!isVideoOpen()) {
                <sc-icon name="play" class="size-12" />
              } @else if (film.kind === 'embed') {
                <iframe
                  [src]="embedUrl()"
                  [title]="'product.video' | t"
                  class="absolute inset-0 size-full"
                  allow="encrypted-media; picture-in-picture; fullscreen"
                  referrerpolicy="strict-origin-when-cross-origin"
                  allowfullscreen
                ></iframe>
              } @else {
                <video
                  [src]="film.src"
                  controls
                  preload="none"
                  playsinline
                  class="absolute inset-0 size-full object-contain"
                ></video>
              }
            </div>
          }
        </div>

        @if (!isVideoOpen()) {
          @if (discount() > 0) {
            <span
              class="absolute left-3 top-3 rounded-full bg-brand-500 px-3 py-1 text-sm font-semibold text-white"
              >-{{ discount() }}%</span
            >
          }
          <div class="absolute top-3 md:right-3" [class]="count() > 1 ? 'right-9' : 'right-3'">
            <ng-content />
          </div>
          @if (count() > 1) {
            <span
              class="absolute bottom-3 left-3 rounded-full bg-ink/75 px-3 py-1 text-xs font-semibold text-white md:hidden"
              aria-hidden="true"
              >{{ index() + 1 }} / {{ count() }}</span
            >
          }
        }
        @if (count() > 1) {
          <button
            type="button"
            [class]="arrow + ' left-3'"
            [attr.aria-label]="'product.photoPrevious' | t"
            (click)="go(index() - 1)"
          >
            <sc-icon name="chevron-left" />
          </button>
          <button
            type="button"
            [class]="arrow + ' right-3'"
            [attr.aria-label]="'product.photoNext' | t"
            (click)="go(index() + 1)"
          >
            <sc-icon name="chevron-right" />
          </button>
        }
      </div>

      @if (count() > 1) {
        <div class="relative mt-2.5 lg:col-start-1 lg:row-start-1 lg:mt-0">
          <div
            #thumbs
            class="no-scrollbar relative flex gap-2 overflow-x-auto scroll-smooth p-0.5 lg:absolute lg:inset-0 lg:flex-col lg:overflow-y-auto"
          >
            @for (photo of photos(); track photo.id; let i = $index) {
              <button
                type="button"
                [class]="thumb + (i === index() ? ' border-brand-500' : idle)"
                [attr.aria-label]="'option.photo' | t: { n: i + 1 }"
                [attr.aria-current]="i === index()"
                (click)="go(i)"
              >
                <img [src]="photo.url" alt="" class="size-full object-cover" loading="lazy" />
              </button>
            }
            @if (video()) {
              <button
                type="button"
                [class]="
                  thumb +
                  ' flex items-center justify-center bg-ink text-white' +
                  (isVideoOpen() ? ' border-brand-500' : idle)
                "
                [attr.aria-label]="'product.video' | t"
                [attr.aria-current]="isVideoOpen()"
                (click)="go(photos().length)"
              >
                <sc-icon name="play" />
              </button>
            }
          </div>
        </div>
      }
    </section>
  `,
})
export class ProductGalleryComponent {
  private readonly sanitizer = inject(DomSanitizer);
  private readonly track = viewChild.required<ElementRef<HTMLElement>>('track');
  private readonly thumbs = viewChild<ElementRef<HTMLElement>>('thumbs');

  /** Those of the chosen colour first. At least one. */
  readonly photos = input.required<readonly ProductImage[]>();
  readonly name = input.required<string>();
  readonly videoUrl = input<string | null | undefined>(null);
  readonly discount = input(0);

  protected readonly arrow = ARROW;
  protected readonly thumb = THUMB;
  protected readonly idle = ' border-transparent hover:border-brand-200';

  protected readonly video = computed(() => parseVideoUrl(this.videoUrl()));
  /** Safe: built by parseVideoUrl from an allow-listed host and a validated video id. */
  protected readonly embedUrl = computed<SafeResourceUrl | null>(() => {
    const video = this.video();
    return video?.kind === 'embed'
      ? this.sanitizer.bypassSecurityTrustResourceUrl(video.src)
      : null;
  });
  protected readonly count = computed(() => this.photos().length + (this.video() ? 1 : 0));
  protected readonly slide = computed(() => SLIDE + (this.count() > 1 ? ONE_OF_MANY : ONLY_ONE));
  protected readonly index = signal(0);
  protected readonly isVideoOpen = computed(
    () => this.video() !== null && this.index() === this.photos().length,
  );
  /** Point of the photo under the mouse, as a CSS position. */
  protected readonly enlargedAt = signal<string | null>(null);

  /** The first photo of this product when it opened: the one to load before all others. */
  protected readonly startedWith = linkedSignal<readonly ProductImage[], number | undefined>({
    source: this.photos,
    computation: (photos, before) =>
      photos.some((photo) => photo.id === before?.value) ? before?.value : photos[0]?.id,
  });
  private readonly inFront = computed(() => this.photos()[0]?.id);
  private isStarted = false;

  constructor() {
    afterRenderEffect(() => {
      this.inFront();
      untracked(() => this.showFront());
    });
    afterRenderEffect(() => this.revealThumb(this.index()));
  }

  protected follow(): void {
    const step = this.step();
    if (step) this.index.set(Math.round(this.track().nativeElement.scrollLeft / step));
  }

  protected go(target: number): void {
    const left = ((target + this.count()) % this.count()) * this.step();
    this.track().nativeElement.scrollTo({ left });
  }

  /** From the left edge of one photo to that of the next. */
  private step(): number {
    const [first, second] = Array.from(
      this.track().nativeElement.children as HTMLCollectionOf<HTMLElement>,
    );
    return second ? second.offsetLeft - first.offsetLeft : 0;
  }

  protected enlarge(event: PointerEvent): void {
    if (event.pointerType !== 'mouse') return;
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const share = (at: number, start: number, size: number): string =>
      `${size ? ((at - start) / size) * 100 : 50}%`;
    this.enlargedAt.set(
      `${share(event.clientX, box.left, box.width)} ${share(event.clientY, box.top, box.height)}`,
    );
  }

  /** Another colour brought its photos to the front: show them at once, without sliding past the others. */
  private showFront(): void {
    if (this.isStarted) this.track().nativeElement.scrollTo({ left: 0, behavior: 'instant' });
    // The shopper may have swiped before the page was ready.
    else this.follow();
    this.isStarted = true;
  }

  /** Keeps the small photo of the open one in sight when there are many. */
  private revealThumb(index: number): void {
    const list = this.thumbs()?.nativeElement;
    const thumb = list?.children.item(index) as HTMLElement | null | undefined;
    if (!list || !thumb) return;
    list.scrollTo({
      left: thumb.offsetLeft - (list.clientWidth - thumb.clientWidth) / 2,
      top: thumb.offsetTop - (list.clientHeight - thumb.clientHeight) / 2,
    });
  }
}
