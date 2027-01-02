import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { I18nStore } from '../../core/i18n.store';
import { CatalogService } from '../../core/services';
import { Toasts } from '../../core/toasts';
import { ImageSearchStore } from '../../shared/image-search/image-search.store';
import { wordsOf } from '../../testing/words-of';
import { FoundProduct, ProductFinderComponent } from './product-finder';

const hit = {
  slug: 'bra',
  name: 'Lace Bra',
  name_bn: 'লেইস ব্রা',
  image_url: null,
  price: '650.00',
};
const product = {
  slug: 'bra',
  name_en: 'Lace Bra',
  name_bn: null,
  images: [],
  price_min: '650.00',
  attributes: [],
  variants: [{ id: 5, label: '', price: '650.00', available: 3, in_stock: true, value_ids: [] }],
};

describe('ProductFinderComponent', () => {
  it('finds a product by a typed name and adds the only variant at once', async () => {
    vi.useFakeTimers();
    const suggest = vi.fn(() => of({ products: [hit], categories: [] }));
    TestBed.configureTestingModule({
      providers: [
        { provide: CatalogService, useValue: { suggest, product: () => of(product) } },
        { provide: ImageSearchStore, useValue: {} },
      ],
    });
    const fixture = TestBed.createComponent(ProductFinderComponent);
    const found: FoundProduct[] = [];
    fixture.componentInstance.found.subscribe((item) => found.push(item));
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const field = root.querySelector<HTMLInputElement>('input[type=search]')!;
    field.value = 'lace';
    field.dispatchEvent(new Event('input'));
    await vi.advanceTimersByTimeAsync(300);
    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('li button')!.click();
    await vi.advanceTimersByTimeAsync(0);
    vi.useRealTimers();
    expect(suggest).toHaveBeenCalledWith('lace');
    expect(found.map((item) => item.variantId)).toEqual([5]);
  });

  describe('with a photo', () => {
    const search = vi.fn(async (_photo: Blob) => [{ ...hit, score: 1 }]);
    const drawn = { width: 0, height: 0 };

    beforeEach(() => {
      search.mockClear();
      // The test browser cannot draw.
      const pen = { drawImage: vi.fn() } as unknown as CanvasRenderingContext2D;
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(pen as never);
      vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (
        this: HTMLCanvasElement,
        done,
        type,
      ) {
        Object.assign(drawn, { width: this.width, height: this.height });
        done(new Blob(['small'], { type }));
      });
      TestBed.configureTestingModule({
        providers: [
          { provide: CatalogService, useValue: { suggest: vi.fn() } },
          { provide: ImageSearchStore, useValue: { search } },
        ],
      });
    });
    afterEach(() => {
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    });

    async function upload(photo: File): Promise<HTMLElement> {
      const fixture = TestBed.createComponent(ProductFinderComponent);
      fixture.detectChanges();
      const root = fixture.nativeElement as HTMLElement;
      const input = root.querySelector<HTMLInputElement>('input[type=file]')!;
      Object.defineProperty(input, 'files', { value: [photo] });
      input.dispatchEvent(new Event('change'));
      await new Promise((done) => setTimeout(done));
      await fixture.whenStable();
      return root;
    }

    it('shrinks what a phone takes, which is more than the server accepts', async () => {
      const bitmap = { width: 4000, height: 3000, close: vi.fn() };
      vi.stubGlobal('createImageBitmap', async () => bitmap);
      const photo = new File([new Uint8Array(5 * 1024 * 1024)], 'bra.jpg', { type: 'image/jpeg' });

      const root = await upload(photo);

      expect(search).toHaveBeenCalledOnce();
      expect(search.mock.calls[0][0].size).toBe('small'.length);
      expect(search.mock.calls[0][0].type).toBe('image/jpeg');
      expect(drawn).toEqual({ width: 1280, height: 960 });
      expect(root.textContent).toContain('Lace Bra');
    });

    it('names what it found in Bangla, and says so when that is nothing', async () => {
      vi.stubGlobal('createImageBitmap', async () => ({ width: 8, height: 6, close: vi.fn() }));
      TestBed.inject(I18nStore).set('bn');
      const photo = new File(['photo'], 'bra.jpg', { type: 'image/jpeg' });

      const root = await upload(photo);
      expect(wordsOf(root.querySelector('li'))).toBe('লেইস ব্রা ৳৬৫০ + যোগ করুন');

      search.mockResolvedValueOnce([]);
      await upload(photo);
      expect(TestBed.inject(Toasts).items().at(-1)?.text).toBe('এই ছবির মতো কোনো পণ্য পাওয়া যায়নি।');
    });

    it('says so when the file is not a photo that the browser can read', async () => {
      vi.stubGlobal('createImageBitmap', () => Promise.reject(new Error('InvalidStateError')));
      await upload(new File(['text'], 'list.jpg', { type: 'image/jpeg' }));

      expect(search).not.toHaveBeenCalled();
      expect(TestBed.inject(Toasts).items().at(-1)?.text).toBe(
        'We could not read that photo. Please try a different one.',
      );
    });
  });
});
