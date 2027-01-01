import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';

import { Banner } from '../../core/api.types';
import { TPipe } from '../../core/t.pipe';
import { IconComponent } from '../../shared/icon';
import { BannerLinkComponent } from './banner-link';

const AUTOPLAY_MS = 6000;
const ARROW =
  'absolute top-1/2 hidden size-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 shadow-md transition hover:bg-white hover:text-brand-600 sm:flex';

/** The shop's own banners: swiped with a finger, moved with dots or arrows, or left to run by themselves. */
@Component({
  selector: 'sc-hero-slider',
  imports: [BannerLinkComponent, IconComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section
      class="relative"
      aria-roledescription="carousel"
      [attr.aria-label]="'slider.label' | t"
      (mouseenter)="isHeld.set(true)"
      (mouseleave)="isHeld.set(false)"
      (focusin)="isHeld.set(true)"
      (focusout)="isHeld.set(false)"
    >
      <div
        #track
        class="no-scrollbar flex snap-x snap-mandatory overflow-x-auto scroll-smooth rounded-[4px] bg-white shadow-sm"
        (scroll)="follow()"
      >
        @for (banner of banners(); track banner.id; let i = $index) {
          <div
            class="w-full shrink-0 snap-center"
            role="group"
            aria-roledescription="slide"
            [attr.aria-label]="'slider.position' | t: { n: i + 1, count: banners().length }"
          >
            <sc-banner-link [url]="banner.link_url">
              <picture>
                @if (hasPhonePictures()) {
                  <source media="(max-width: 639px)" [attr.srcset]="banner.image_mobile" />
                }
                <img
                  [src]="banner.image_desktop"
                  [alt]="banner.title || ('home.offer' | t)"
                  [attr.loading]="i ? 'lazy' : 'eager'"
                  [attr.fetchpriority]="i ? null : 'high'"
                  class="w-full object-cover lg:aspect-[1400/240]"
                  [class]="hasPhonePictures() ? 'aspect-[16/9]' : 'aspect-[16/7]'"
                />
              </picture>
            </sc-banner-link>
          </div>
        }
      </div>

      @if (banners().length > 1) {
        <button
          type="button"
          [class]="arrow + ' left-3'"
          [attr.aria-label]="'slider.previous' | t"
          (click)="go(index() - 1)"
        >
          <sc-icon name="chevron-left" />
        </button>
        <button
          type="button"
          [class]="arrow + ' right-3'"
          [attr.aria-label]="'slider.next' | t"
          (click)="go(index() + 1)"
        >
          <sc-icon name="chevron-right" />
        </button>
        <div class="absolute inset-x-0 bottom-2 z-10 flex items-center justify-center">
          @for (banner of banners(); track banner.id; let i = $index) {
            <button
              type="button"
              class="group flex h-6 items-center px-1"
              [attr.aria-label]="'slider.show' | t: { n: i + 1 }"
              [attr.aria-current]="i === index()"
              (click)="go(i)"
            >
              <span
                class="block h-2 rounded-full transition-all"
                [class]="
                  i === index() ? 'w-6 bg-bs-pink' : 'w-2 bg-white/80 shadow-xs group-hover:bg-white'
                "
              ></span>
            </button>
          }
          <button
            type="button"
            class="ml-1 flex size-6 items-center justify-center rounded-full bg-white/80 text-[#222222] shadow-xs transition hover:bg-white hover:text-bs-pink"
            [attr.aria-label]="(isPlaying() ? 'slider.pause' : 'slider.play') | t"
            (click)="isPlaying.set(!isPlaying())"
          >
            <sc-icon [name]="isPlaying() ? 'pause' : 'play'" class="size-3.5" />
          </button>
        </div>
      }
    </section>
  `,
})
export class HeroSliderComponent {
  private readonly track = viewChild.required<ElementRef<HTMLElement>>('track');

  readonly banners = input.required<readonly Banner[]>();

  /** All or none: a wide picture cropped to a square between square ones would lose its text. */
  protected readonly hasPhonePictures = computed(() => this.banners().every((b) => b.image_mobile));
  protected readonly index = signal(0);
  protected readonly isPlaying = signal(false);
  /** The mouse or the keyboard focus is on the banner. */
  protected readonly isHeld = signal(false);
  protected readonly arrow = ARROW;

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      this.isPlaying.set(!matchMedia('(prefers-reduced-motion: reduce)').matches);
      const timer = setInterval(() => this.playOn(), AUTOPLAY_MS);
      destroyRef.onDestroy(() => clearInterval(timer));
    });
  }

  protected follow(): void {
    const { scrollLeft, clientWidth } = this.track().nativeElement;
    if (clientWidth) this.index.set(Math.round(scrollLeft / clientWidth));
  }

  protected go(target: number): void {
    const count = this.banners().length;
    const track = this.track().nativeElement;
    track.scrollTo({ left: ((target + count) % count) * track.clientWidth });
  }

  private playOn(): void {
    if (this.isPlaying() && !this.isHeld() && this.banners().length > 1) this.go(this.index() + 1);
  }
}
