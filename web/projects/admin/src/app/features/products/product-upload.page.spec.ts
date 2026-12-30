import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiFailure } from '@shecozy/core/api';
import { CatalogAdminApi } from '../../core/admin.services';
import { ProductListInput, ProductListItem, ProductListResult } from '../../core/admin.types';
import { ProductUploadPage } from './product-upload.page';

const PRODUCT: ProductListItem = {
  row: 2,
  id: null,
  name: 'Rose lace bra',
  category: 'Padded Bra',
  photos: ['front.png', 'back.png'],
  variants: [{ size: '34B', color: 'Rose', price: '850.00', compare_at_price: null, stock: 6 }],
};
const FITS: ProductListResult = {
  products: [PRODUCT],
  errors: [],
  notices: [],
  new_sizes: [],
  new_colors: [],
  is_saved: false,
};
const photo = (name: string): File => new File(['x'], name, { type: 'image/png' });

describe('ProductUploadPage', () => {
  let fixture: ComponentFixture<ProductUploadPage>;
  let page: HTMLElement;
  const importProducts = vi.fn<(input: ProductListInput) => Observable<ProductListResult>>();
  const upload = vi.fn<(file: File, folder: string) => Observable<{ url: string }>>();

  beforeEach(async () => {
    URL.createObjectURL = vi.fn(() => 'blob:photo');
    URL.revokeObjectURL = vi.fn();
    importProducts.mockReset().mockReturnValue(of(FITS));
    upload.mockReset().mockImplementation((file) => of({ url: `/media/products/${file.name}` }));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: CatalogAdminApi, useValue: { importProducts, upload } },
      ],
    });
    fixture = TestBed.createComponent(ProductUploadPage);
    page = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
  });

  async function settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  }

  async function choose(field: number, ...files: File[]): Promise<void> {
    const input = page.querySelectorAll<HTMLInputElement>('input[type=file]')[field];
    Object.defineProperty(input, 'files', { value: files, configurable: true });
    input.dispatchEvent(new Event('change'));
    await settle();
  }

  async function chooseEverything(): Promise<void> {
    await choose(0, new File(['name,price'], 'mine.csv'));
    await choose(1, photo('front.png'), photo('back.png'), photo('not-in-the-list.png'));
  }

  const button = (text: string): HTMLButtonElement =>
    [...page.querySelectorAll('button')].find((each) => each.textContent?.includes(text))!;

  async function press(text: string): Promise<void> {
    button(text).click();
    await settle();
  }

  it('checks the list as soon as it is chosen, without saving', async () => {
    await choose(0, new File(['name,price'], 'mine.csv'));

    expect(importProducts).toHaveBeenCalledExactlyOnceWith({
      csv: 'name,price',
      photos: {},
      publish: false,
      dry_run: true,
    });
    expect(page.textContent).toContain('Rose lace bra');
  });

  it('cannot save while the list has mistakes', async () => {
    const errors = [{ row: 3, message: 'Write the price.' }];
    importProducts.mockReturnValue(of({ ...FITS, errors }));

    await chooseEverything();

    expect(page.textContent).toContain('Write the price.');
    expect(button('Add as drafts').disabled).toBe(true);
  });

  it('uploads only the photos in the list, then saves drafts with their addresses', async () => {
    await chooseEverything();
    importProducts.mockClear().mockReturnValue(of({ ...FITS, is_saved: true }));

    await press('Add as drafts');

    expect(upload.mock.calls.map(([file]) => file.name)).toEqual(['front.png', 'back.png']);
    expect(importProducts).toHaveBeenCalledExactlyOnceWith({
      csv: 'name,price',
      photos: {
        'front.png': '/media/products/front.png',
        'back.png': '/media/products/back.png',
        'not-in-the-list.png': null,
      },
      publish: false,
      dry_run: false,
    });
    expect(page.textContent).toContain('1 product was saved as drafts');
  });

  it('continues with the photos that are left after one could not be uploaded', async () => {
    await chooseEverything();
    importProducts.mockClear().mockReturnValue(of({ ...FITS, is_saved: true }));
    const failure = new ApiFailure('NETWORK', 'Network error.', 0);
    upload.mockImplementation((file) =>
      file.name === 'back.png'
        ? throwError(() => failure)
        : of({ url: `/media/products/${file.name}` }),
    );

    await press('Add as drafts');
    expect(importProducts).not.toHaveBeenCalled();

    upload.mockClear().mockImplementation((file) => of({ url: `/media/products/${file.name}` }));
    await press('Add as drafts');

    expect(upload.mock.calls.map(([file]) => file.name)).toEqual(['back.png']);
    expect(importProducts).toHaveBeenCalledTimes(1);
  });

  it('shows what does not fit when the shop changed since the check', async () => {
    await chooseEverything();
    const errors = [{ row: 2, message: 'You already have a product with this name.' }];
    importProducts.mockReturnValue(of({ ...FITS, errors }));

    await press('Add as drafts');

    expect(page.textContent).toContain('You already have a product with this name.');
    expect(button('Add as drafts').disabled).toBe(true);
  });

  it('starts the next list as drafts again', async () => {
    await chooseEverything();
    page.querySelector<HTMLInputElement>('input[type=checkbox]')!.click();
    await settle();
    importProducts.mockReturnValue(of({ ...FITS, is_saved: true }));
    await press('Add and put on sale');
    expect(page.textContent).toContain('1 product was added and put on sale');

    importProducts.mockReturnValue(of(FITS));
    await press('Upload another list');
    await chooseEverything();

    expect(button('Add as drafts')).toBeDefined();
  });
});
