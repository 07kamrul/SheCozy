import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PLACEHOLDER_IMAGE } from './brand';
import { replaceMissingPhotos } from './missing-photos';

const PHOTO = '/media/scraped/products/a.webp';

function addImage(src: string, state: Partial<HTMLImageElement> = {}): HTMLImageElement {
  const image = document.createElement('img');
  image.setAttribute('src', src);
  Object.entries(state).forEach(([name, value]) => Object.defineProperty(image, name, { value }));
  document.body.append(image);
  return image;
}

const fail = (image: HTMLImageElement): boolean => image.dispatchEvent(new Event('error'));

describe('replaceMissingPhotos', () => {
  let stop: () => void;

  beforeEach(() => {
    document.body.replaceChildren();
    stop = replaceMissingPhotos(document);
  });

  afterEach(() => stop());

  it('shows the placeholder for a photo that cannot be loaded', () => {
    const image = addImage(PHOTO);
    image.setAttribute('srcset', `${PHOTO} 640w`);

    fail(image);

    expect(image.getAttribute('src')).toBe(PLACEHOLDER_IMAGE);
    expect(image.hasAttribute('srcset')).toBe(false);
  });

  it('covers photos that failed before the page became interactive', () => {
    const failed = addImage(PHOTO, { complete: true, naturalWidth: 0 });
    const loaded = addImage(PHOTO, { complete: true, naturalWidth: 600 });
    const waiting = addImage(PHOTO, { complete: false, naturalWidth: 0 });

    stop();
    stop = replaceMissingPhotos(document);

    expect(failed.getAttribute('src')).toBe(PLACEHOLDER_IMAGE);
    expect([loaded, waiting].map((image) => image.getAttribute('src'))).toEqual([PHOTO, PHOTO]);
  });

  it.each(['/media/brand/logo.webp', '/brand/mark.v2.svg', PLACEHOLDER_IMAGE])(
    'leaves %s alone: a logo falls back to the shop name, and the placeholder must not repeat itself',
    (src) => {
      const image = addImage(src);
      const setAttribute = vi.spyOn(image, 'setAttribute');

      fail(image);

      expect(image.getAttribute('src')).toBe(src);
      expect(setAttribute).not.toHaveBeenCalled();
    },
  );

  it('ignores errors of other elements', () => {
    const video = document.createElement('video');
    video.setAttribute('src', '/media/clip.mp4');
    document.body.append(video);

    video.dispatchEvent(new Event('error'));

    expect(video.getAttribute('src')).toBe('/media/clip.mp4');
  });

  it('stops watching when told to', () => {
    const image = addImage(PHOTO);
    stop();

    fail(image);

    expect(image.getAttribute('src')).toBe(PHOTO);
  });
});
