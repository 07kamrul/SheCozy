import {
  DOCUMENT,
  EnvironmentProviders,
  PLATFORM_ID,
  inject,
  provideAppInitializer,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

import { PLACEHOLDER_IMAGE } from './brand';

const UPLOADS = '/media/';
// A logo that cannot be loaded shows its alt text, which is the shop's name.
const LOGOS = '/media/brand/';

function showPlaceholder(image: HTMLImageElement): void {
  if (!image.src.includes(UPLOADS) || image.src.includes(LOGOS)) return;
  image.removeAttribute('srcset');
  image.setAttribute('src', PLACEHOLDER_IMAGE);
}

/** Shows the placeholder for every uploaded photo that cannot be loaded, until the returned function is called. */
export function replaceMissingPhotos(document: Document): () => void {
  const onError = ({ target }: Event): void => {
    if (target instanceof HTMLImageElement) showPlaceholder(target);
  };
  document.addEventListener('error', onError, true); // these events do not bubble, so listen on the way down
  Array.from(document.images)
    .filter((image) => image.complete && image.naturalWidth === 0) // failed before the app started
    .forEach(showPlaceholder);
  return () => document.removeEventListener('error', onError, true);
}

/** Old orders, for example, can name a photo that was removed since. */
export function provideMissingPhotoPlaceholder(): EnvironmentProviders {
  return provideAppInitializer(() => {
    if (isPlatformBrowser(inject(PLATFORM_ID))) replaceMissingPhotos(inject(DOCUMENT));
  });
}
