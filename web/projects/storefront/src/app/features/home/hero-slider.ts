import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  PLATFORM_ID,
  afterNextRender,
  inject,
  input,
  signal,
} from '@angular/core';
import { NgOptimizedImage, isPlatformBrowser } from '@angular/common';
import { RouterLink } from '@angular/router';

import { Banner } from '../../core/api.types';
import { I18nStore } from '../../core/i18n.store';

const AUTOPLAY_MS = 5000;

@Component({
  selector: 'sc-hero-slider',
  imports: [RouterLink, NgOptimizedImage],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (banners().length) {
      <section
        class="relative overflow-hidden rounded-lg bg-brand-50"
        aria-roledescription="carousel"
        aria-label="Promotions"
        (mouseenter)="paused.set(true)"
        (mouseleave)="paused.set(false)"
      >
        <div
          class="flex transition-transform duration-500"
          [style.transform]="'translateX(-' + index() * 100 + '%)'"
        >
          @for (b of banners(); track b.id; let i = $index) {
            <a
              [routerLink]="b.link_url || '/shop'"
              class="relative block aspect-[16/7] w-full shrink-0 sm:aspect-[16/5]"
              [attr.aria-hidden]="i !== index()"
              [tabindex]="i === index() ? 0 : -1"
            >
              <img
                [ngSrc]="b.image_desktop"
                [alt]="b.title || i18n.t('home.offer')"
                fill
                [priority]="i === 0"
                class="object-cover"
                sizes="100vw"
              />
            </a>
          }
        </div>
        @if (banners().length > 1) {
          <button
            class="absolute left-2 top-1/2 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/80 shadow hover:bg-white sm:flex"
            aria-label="Previous slide"
            (click)="go(index() - 1)"
          >
            ‹
          </button>
          <button
            class="absolute right-2 top-1/2 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/80 shadow hover:bg-white sm:flex"
            aria-label="Next slide"
            (click)="go(index() + 1)"
          >
            ›
          </button>
          <div class="absolute inset-x-0 bottom-2 flex justify-center gap-1.5">
            @for (b of banners(); track b.id; let i = $index) {
              <button
                class="h-2 rounded-full transition-all"
                [class]="i === index() ? 'w-6 bg-brand-500' : 'w-2 bg-white/80'"
                [attr.aria-label]="'Go to slide ' + (i + 1)"
                [attr.aria-current]="i === index()"
                (click)="go(i)"
              ></button>
            }
          </div>
        }
      </section>
    }
  `,
})
export class HeroSliderComponent {
  protected readonly i18n = inject(I18nStore);
  readonly banners = input<Banner[]>([]);
  protected readonly index = signal(0);
  protected readonly paused = signal(false);

  constructor() {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return;
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const timer = setInterval(() => {
        if (!this.paused() && this.banners().length > 1) this.go(this.index() + 1);
      }, AUTOPLAY_MS);
      destroyRef.onDestroy(() => clearInterval(timer));
    });
  }

  protected go(i: number): void {
    const n = this.banners().length;
    if (n) this.index.set(((i % n) + n) % n);
  }
}
