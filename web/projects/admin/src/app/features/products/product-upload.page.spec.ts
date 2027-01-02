import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NEVER, Observable, Subject, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiFailure } from '@shecozy/core/api';
import { Toasts } from '@shecozy/core/toasts';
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

    const error = vi.spyOn(TestBed.inject(Toasts), 'error');
    await press('Add as drafts');
    expect(importProducts).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledWith(expect.objectContaining({ en: 'back.png: Network error.' }));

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

  it('finishes the photos on their way after one failed, so none is sent twice', async () => {
    await chooseEverything();
    importProducts.mockClear().mockReturnValue(of({ ...FITS, is_saved: true }));
    const slow = new Subject<{ url: string }>();
    upload.mockImplementation((file) =>
      file.name === 'front.png'
        ? throwError(() => new ApiFailure('NETWORK', 'Network error.', 0))
        : slow,
    );

    await press('Add as drafts');
    expect(button('Uploading').disabled).toBe(true);
    slow.next({ url: '/media/products/back.png' });
    slow.complete();
    await settle();

    upload.mockClear().mockImplementation((file) => of({ url: `/media/products/${file.name}` }));
    await press('Add as drafts');
    expect(upload.mock.calls.map(([file]) => file.name)).toEqual(['front.png']);
  });

  it('saves nothing once the page is closed', async () => {
    await chooseEverything();
    importProducts.mockClear();
    const slow = new Subject<{ url: string }>();
    upload.mockReturnValue(slow);
    await press('Add as drafts');

    fixture.destroy();
    slow.next({ url: '/media/products/a.png' });
    slow.complete();
    await new Promise((resolve) => setTimeout(resolve));

    expect(importProducts).not.toHaveBeenCalled();
  });

  it('asks before leaving, but only while products are being added', async () => {
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const closeTab = (): boolean =>
      window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
    await chooseEverything();
    expect(fixture.componentInstance.canLeave()).toBe(true);
    expect(closeTab()).toBe(true);
    expect(ask).not.toHaveBeenCalled();

    upload.mockReturnValue(NEVER);
    await press('Add as drafts');

    expect(fixture.componentInstance.canLeave()).toBe(false);
    expect(closeTab()).toBe(false);
    ask.mockRestore();
  });

  it('says to look at the product list when the answer to a save got lost', async () => {
    await chooseEverything();
    const error = vi.spyOn(TestBed.inject(Toasts), 'error');
    importProducts.mockReturnValue(
      throwError(() => new ApiFailure('NETWORK', 'Network error.', 0)),
    );

    await press('Add as drafts');

    expect(error).toHaveBeenCalledWith(
      expect.objectContaining({ en: expect.stringContaining('may have been added') }),
    );
  });

  it('says why the list could not be checked', async () => {
    const refusal = new ApiFailure('VALIDATION_ERROR', 'The list is too long.', 422);
    importProducts.mockReturnValue(throwError(() => refusal));

    await choose(0, new File(['name,price'], 'mine.csv'));

    expect(page.textContent).toContain('The list is too long.');
  });
});
