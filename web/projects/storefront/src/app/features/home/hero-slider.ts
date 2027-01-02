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
  'absolute top-1/2 hidden size-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/40 bg-white/85 text-plum shadow-md backdrop-blur-sm transition duration-200 hover:bg-brand-500 hover:text-white sm:flex';

/** Editorial rounded hero carousel with frosted arrows and pill indicators. */
@Component({
  selector: 'sc-hero-slider',
  imports: [BannerLinkComponent, IconComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section
      class="relative"
      [attr.aria-roledescription]="'slider.carousel' | t"
      [attr.aria-label]="'slider.label' | t"
      (mouseenter)="isHeld.set(true)"
      (mouseleave)="isHeld.set(false)"
      (focusin)="isHeld.set(true)"
      (focusout)="isHeld.set(false)"
    >
      <div
        #track
        class="no-scrollbar flex snap-x snap-mandatory overflow-x-auto scroll-smooth rounded-3xl border border-line/50 bg-brand-50 shadow-md"
        (scroll)="follow()"
      >
        @for (banner of banners(); track banner.id; let i = $index) {
          <div
            class="w-full shrink-0 snap-center"
            role="group"
            [attr.aria-roledescription]="'slider.slide' | t"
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
                  class="w-full object-cover lg:aspect-[1400/320]"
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
          [class]="arrow + ' left-4'"
          [attr.aria-label]="'slider.previous' | t"
          (click)="go(index() - 1)"
        >
          <sc-icon name="chevron-left" />
        </button>
        <button
          type="button"
          [class]="arrow + ' right-4'"
          [attr.aria-label]="'slider.next' | t"
          (click)="go(index() + 1)"
        >
          <sc-icon name="chevron-right" />
        </button>
        <div class="absolute inset-x-0 bottom-3 z-10 flex items-center justify-center">
          <div
            class="inline-flex items-center rounded-full border border-white/25 bg-plum/45 px-2.5 py-1 backdrop-blur-sm"
          >
            @for (banner of banners(); track banner.id; let i = $index) {
              <button
                type="button"
                class="group flex h-5 items-center px-1"
                [attr.aria-label]="'slider.show' | t: { n: i + 1 }"
                [attr.aria-current]="i === index()"
                (click)="go(i)"
              >
                <span
                  class="block h-1.5 rounded-full transition-all duration-300"
                  [class]="
                    i === index() ? 'w-6 bg-white' : 'w-1.5 bg-white/55 group-hover:bg-white/90'
                  "
                ></span>
              </button>
            }
            <button
              type="button"
              class="ml-1 flex size-5 items-center justify-center rounded-full text-white/85 transition hover:bg-white/20 hover:text-white"
              [attr.aria-label]="(isPlaying() ? 'slider.pause' : 'slider.play') | t"
              (click)="isPlaying.set(!isPlaying())"
            >
              <sc-icon [name]="isPlaying() ? 'pause' : 'play'" class="size-3" />
            </button>
          </div>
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
