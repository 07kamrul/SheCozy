import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Router, RouterLink, UrlTree } from '@angular/router';

export interface BannerLink {
  /** Address on another website, or null when the banner stays in the shop. */
  external: string | null;
  internal: UrlTree;
}

const ALL_PRODUCTS = '/shop';

/** Where a banner leads. An admin may type an address of the shop with filters, or a full web address. */
export function bannerLink(url: string | null, router: Router): BannerLink {
  const link = url?.trim() || ALL_PRODUCTS;
  const external = /^https?:\/\//i.test(link) ? link : null;
  return { external, internal: router.parseUrl(external ? ALL_PRODUCTS : link) };
}

/** Link around a banner's picture. Other websites open in a new tab, so the shop stays open. */
@Component({
  selector: 'sc-banner-link',
  imports: [NgTemplateOutlet, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <ng-template #picture><ng-content /></ng-template>
    @if (link().external; as url) {
      <a [href]="url" target="_blank" rel="noopener noreferrer" class="block size-full">
        <ng-container [ngTemplateOutlet]="picture" />
      </a>
    } @else {
      <a [routerLink]="link().internal" class="block size-full">
        <ng-container [ngTemplateOutlet]="picture" />
      </a>
    }
  `,
})
export class BannerLinkComponent {
  private readonly router = inject(Router);
  readonly url = input.required<string | null>();
  protected readonly link = computed(() => bannerLink(this.url(), this.router));
}
