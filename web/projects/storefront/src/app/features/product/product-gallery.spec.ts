import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ProductImage } from '../../core/api.types';
import { I18nStore } from '../../core/i18n.store';
import { ProductGalleryComponent } from './product-gallery';

const photo = (id: number, color_value_id: number | null = null): ProductImage => ({
  id,
  url: `/media/${id}.webp`,
  alt: null,
  color_value_id,
});
const PHOTOS = [photo(1), photo(2), photo(3)];
/** From the left edge of one photo to that of the next. */
const STEP = 376;

describe('ProductGalleryComponent', () => {
  const realOffsetLeft = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetLeft')!;

  beforeEach(() => {
    // jsdom has no layout, so put the photos side by side and let "scrolling" happen at once.
    Object.defineProperty(HTMLElement.prototype, 'offsetLeft', {
      configurable: true,
      get(this: HTMLElement) {
        return [...(this.parentElement?.children ?? [])].indexOf(this) * STEP;
      },
    });
    HTMLElement.prototype.scrollTo = function (this: HTMLElement, to?: unknown) {
      this.scrollLeft = (to as ScrollToOptions).left ?? 0;
      this.dispatchEvent(new Event('scroll'));
    } as typeof HTMLElement.prototype.scrollTo;
  });
  afterEach(() => {
    Object.defineProperty(HTMLElement.prototype, 'offsetLeft', realOffsetLeft);
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo');
  });

  function create(
    inputs: Partial<{ photos: ProductImage[]; videoUrl: string }> = {},
  ): ComponentFixture<ProductGalleryComponent> {
    const fixture = TestBed.createComponent(ProductGalleryComponent);
    const all = { photos: PHOTOS, name: 'Lace Bra', ...inputs };
    for (const [name, value] of Object.entries(all)) fixture.componentRef.setInput(name, value);
    update(fixture);
    return fixture;
  }
  function update(fixture: ComponentFixture<ProductGalleryComponent>): void {
    fixture.detectChanges();
    TestBed.tick();
    fixture.detectChanges();
  }
  const host = (fixture: ComponentFixture<ProductGalleryComponent>): HTMLElement =>
    fixture.nativeElement as HTMLElement;
  function press(fixture: ComponentFixture<ProductGalleryComponent>, label: string): void {
    const button = host(fixture).querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
    if (!button) throw new Error(`no button "${label}"`);
    button.click();
    update(fixture);
  }
  const current = (fixture: ComponentFixture<ProductGalleryComponent>): string | null | undefined =>
    host(fixture).querySelector('button[aria-current=true]')?.getAttribute('aria-label');
  const slides = (fixture: ComponentFixture<ProductGalleryComponent>): (string | undefined)[] =>
    [...host(fixture).querySelectorAll('[aria-roledescription=slide]')].map((slide) =>
      slide.querySelector('img')?.src.split('/').pop(),
    );

  it('moves with the small photos and says which one is shown', () => {
    const fixture = create();
    expect(current(fixture)).toBe('Show photo 1');
    press(fixture, 'Show photo 3');
    expect(current(fixture)).toBe('Show photo 3');
    expect(host(fixture).textContent).toContain('3 / 3');
  });

  it('moves with the arrows, and from the last photo back to the first', () => {
    const fixture = create();
    press(fixture, 'Next photo');
    expect(current(fixture)).toBe('Show photo 2');
    press(fixture, 'Previous photo');
    press(fixture, 'Previous photo');
    expect(current(fixture)).toBe('Show photo 3');
  });

  function swipeTo(fixture: ComponentFixture<ProductGalleryComponent>, left: number): void {
    const track = host(fixture).querySelector<HTMLElement>('[tabindex="0"]')!;
    track.scrollLeft = left;
    track.dispatchEvent(new Event('scroll'));
    update(fixture);
  }

  it('follows a swipe', () => {
    const fixture = create();
    swipeTo(fixture, STEP);
    expect(current(fixture)).toBe('Show photo 2');
  });

  it('knows the last photo, which stops at the right edge with the one before it in sight', () => {
    const fixture = create();
    swipeTo(fixture, 2 * STEP - 24);
    expect(current(fixture)).toBe('Show photo 3');
  });

  it('needs no controls for a single photo', () => {
    const fixture = create({ photos: [photo(1)] });
    expect(host(fixture).querySelectorAll('button')).toHaveLength(0);
    expect(host(fixture).textContent).not.toContain('1 / 1');
  });

  it('starts again at the front when another colour brings other photos there', () => {
    const fixture = create();
    press(fixture, 'Show photo 2');
    fixture.componentRef.setInput('photos', [photo(3), photo(1), photo(2)]);
    update(fixture);
    expect(slides(fixture)).toEqual(['3.webp', '1.webp', '2.webp']);
    expect(current(fixture)).toBe('Show photo 1');
  });

  it('stays where it is when the photos come again in the same order', () => {
    const fixture = create();
    press(fixture, 'Show photo 2');
    fixture.componentRef.setInput('photos', [...PHOTOS]);
    update(fixture);
    expect(current(fixture)).toBe('Show photo 2');
  });

  it('shows a video after the photos and loads it only once it is opened', () => {
    const fixture = create({ videoUrl: 'https://youtu.be/dQw4w9WgXcQ' });
    expect(host(fixture).querySelector('iframe')).toBeNull();
    press(fixture, 'Product video');
    expect(host(fixture).querySelector('iframe')?.src).toContain('youtube-nocookie.com/embed/');
    press(fixture, 'Show photo 1');
    expect(host(fixture).querySelector('iframe')).toBeNull();
  });

  it('counts the photos in Bangla', () => {
    TestBed.inject(I18nStore).set('bn');
    const fixture = create();
    expect(host(fixture).textContent).toContain('১ / ৩');
    expect(host(fixture).querySelectorAll('[aria-roledescription=স্লাইড]')).toHaveLength(3);
  });

  it('enlarges the photo under a mouse, not under a finger', () => {
    const fixture = create();
    const move = (pointerType: string): string => {
      const event = new MouseEvent('pointermove', { bubbles: true });
      Object.defineProperty(event, 'pointerType', { value: pointerType });
      host(fixture).querySelector('[aria-roledescription=slide]')!.dispatchEvent(event);
      update(fixture);
      return host(fixture).querySelector('img')!.style.transform;
    };
    expect(move('touch')).toBe('');
    expect(move('mouse')).toBe('scale(1.8)');
  });
});
