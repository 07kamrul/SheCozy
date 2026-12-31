import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { ImageSearchDialogComponent } from './image-search-dialog';
import { ImageSearchHit, ImageSearchStore } from './image-search.store';

const HIT: ImageSearchHit = {
  slug: 'old-photo',
  name: 'From the old photo',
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

  it('leaves out results of a photo when the dialog was closed before they came', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    // The test browser cannot draw.
    const pen = { drawImage: vi.fn() } as unknown as CanvasRenderingContext2D;
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(pen as never);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) =>
      done(new Blob(['photo'])),
    );
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async () => ({ width: 300, height: 400, close: vi.fn() })),
    );
    const store = TestBed.inject(ImageSearchStore);
    let answer!: (hits: ImageSearchHit[]) => void;
    vi.spyOn(store, 'search').mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const fixture = TestBed.createComponent(ImageSearchDialogComponent);
    const root = fixture.nativeElement as HTMLElement;
    const press = (name: string): void =>
      [...root.querySelectorAll('button')].find((b) => b.textContent?.trim() === name)!.click();
    store.show();
    await fixture.whenStable();

    const upload = root.querySelector('input')!;
    const photo = new File(['photo'], 'bra.jpg', { type: 'image/jpeg' });
    Object.defineProperty(upload, 'files', { value: [photo] });
    upload.dispatchEvent(new Event('change'));
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(root.textContent).toContain('Find similar products');
    });
    press('Find similar products');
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
