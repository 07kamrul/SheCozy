import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { I18nStore } from '../../core/i18n.store';
import { ImageSearchDialogComponent } from './image-search-dialog';
import { ImageSearchHit, ImageSearchStore } from './image-search.store';

const HIT: ImageSearchHit = {
  slug: 'old-photo',
  name: 'From the old photo',
  name_bn: 'পুরোনো ছবির পণ্য',
  image_url: null,
  price: null,
  score: 1,
};

describe('ImageSearchDialogComponent', () => {
  it('keeps the focus inside while it is open and closes with Escape', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    const fixture = TestBed.createComponent(ImageSearchDialogComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    const store = TestBed.inject(ImageSearchStore);
    store.show();
    await fixture.whenStable();
    const dialog = (fixture.nativeElement as HTMLElement).querySelector('[role=dialog]')!;
    expect(dialog.contains(document.activeElement)).toBe(true);
    const buttons = dialog.querySelectorAll('button');
    buttons[buttons.length - 1].focus();
    buttons[buttons.length - 1].dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }),
    );
    expect(document.activeElement).toBe(buttons[0]);
    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await fixture.whenStable();
    expect(store.open()).toBe(false);
  });

  /** The test browser cannot draw. */
  function standInForDrawing(): void {
    const pen = { drawImage: vi.fn(), fillRect: vi.fn(), strokeRect: vi.fn() };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(pen as never);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) =>
      done(new Blob(['photo'])),
    );
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async () => ({ width: 300, height: 400, close: vi.fn() })),
    );
  }
  function choosePhoto(root: HTMLElement): void {
    const upload = root.querySelector('input')!;
    const photo = new File(['photo'], 'bra.jpg', { type: 'image/jpeg' });
    Object.defineProperty(upload, 'files', { value: [photo] });
    upload.dispatchEvent(new Event('change'));
  }
  const press = (root: HTMLElement, name: string): void =>
    [...root.querySelectorAll('button')].find((b) => b.textContent?.trim() === name)!.click();

  it('is in Bangla from the first step to the products it found', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    standInForDrawing();
    TestBed.inject(I18nStore).set('bn');
    const store = TestBed.inject(ImageSearchStore);
    vi.spyOn(store, 'search').mockResolvedValue([HIT]);
    const fixture = TestBed.createComponent(ImageSearchDialogComponent);
    const root = fixture.nativeElement as HTMLElement;
    const words = (): string => root.textContent!.replace('CTRL+V', '');
    store.show();
    await fixture.whenStable();
    expect(words()).toContain('ছবি আপলোড করুন');
    expect(words()).not.toMatch(/[a-z]/i);
    expect(root.querySelector('[role=dialog]')?.getAttribute('aria-label')).toBe('ছবি দিয়ে খুঁজুন');

    choosePhoto(root);
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(words()).toContain('একই রকম পণ্য খুঁজুন');
    });
    expect(words()).not.toMatch(/[a-z]/i);
    expect(root.querySelector('canvas')?.getAttribute('aria-label')).toContain('ছবির অংশ');

    press(root, 'একই রকম পণ্য খুঁজুন');
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(words()).toContain('পুরোনো ছবির পণ্য');
    });
    expect(words()).not.toMatch(/[a-z]/i);
  });

  it('leaves out results of a photo when the dialog was closed before they came', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    standInForDrawing();
    const store = TestBed.inject(ImageSearchStore);
    let answer!: (hits: ImageSearchHit[]) => void;
    vi.spyOn(store, 'search').mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const fixture = TestBed.createComponent(ImageSearchDialogComponent);
    const root = fixture.nativeElement as HTMLElement;
    store.show();
    await fixture.whenStable();

    choosePhoto(root);
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(root.textContent).toContain('Find similar products');
    });
    press(root, 'Find similar products');
    await vi.waitFor(() => expect(store.search).toHaveBeenCalledOnce());

    root.querySelector<HTMLButtonElement>('[aria-label=Close]')!.click();
    store.show();
    answer([HIT]);
    await new Promise((done) => setTimeout(done));
    await fixture.whenStable();

    expect(root.textContent).not.toContain(HIT.name);
    expect(root.textContent).toContain('Upload a photo');
  });
});
