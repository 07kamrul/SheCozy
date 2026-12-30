import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ProductCard } from '../core/api.types';
import { ProductRowComponent } from './product-row';

const PRODUCTS: readonly ProductCard[] = [];

describe('ProductRowComponent', () => {
  const sizes = { clientWidth: 400, scrollWidth: 400 };

  beforeEach(() => {
    for (const name of ['clientWidth', 'scrollWidth'] as const) {
      Object.defineProperty(HTMLElement.prototype, name, {
        configurable: true,
        get: () => sizes[name],
      });
    }
  });

  afterEach(() => {
    // The two getters above hide the ones of Element; without them those are back.
    Reflect.deleteProperty(HTMLElement.prototype, 'clientWidth');
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollWidth');
  });

  async function create(scrollWidth: number): Promise<ComponentFixture<ProductRowComponent>> {
    sizes.scrollWidth = scrollWidth;
    const fixture = TestBed.createComponent(ProductRowComponent);
    fixture.componentRef.setInput('products', null);
    fixture.componentRef.setInput('label', 'New Arrivals');
    await fixture.whenStable();
    return fixture;
  }

  const buttons = (fixture: ComponentFixture<ProductRowComponent>): (string | null)[] =>
    [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')].map((button) =>
      button.getAttribute('aria-label'),
    );

  it('shows no arrows when all products fit', async () => {
    expect(buttons(await create(400))).toEqual([]);
  });

  it('offers only the direction in which there is more to see', async () => {
    const fixture = await create(1000);
    expect(buttons(fixture)).toEqual(['Show more products']);

    const track = (fixture.nativeElement as HTMLElement).querySelector('[role=group]')!;
    track.scrollLeft = 300;
    track.dispatchEvent(new Event('scroll'));
    await fixture.whenStable();
    expect(buttons(fixture)).toEqual(['Show previous products', 'Show more products']);

    track.scrollLeft = 600;
    track.dispatchEvent(new Event('scroll'));
    await fixture.whenStable();
    expect(buttons(fixture)).toEqual(['Show previous products']);
  });

  it('measures again when the products arrive', async () => {
    const fixture = await create(1000);
    sizes.scrollWidth = 400;
    fixture.componentRef.setInput('products', [...PRODUCTS]);
    await fixture.whenStable();
    expect(buttons(fixture)).toEqual([]);
  });
});
