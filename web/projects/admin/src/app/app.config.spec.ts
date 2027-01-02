import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';

import { I18nStore, LOCALE_KEY } from '@shecozy/core/i18n.store';
import { appConfig } from './app.config';

describe('appConfig', () => {
  afterEach(() => {
    document.cookie = `${LOCALE_KEY}=; path=/; max-age=0`;
  });

  it('stays English for staff who read the shop in Bangla in the same browser', () => {
    document.cookie = `${LOCALE_KEY}=bn; path=/`;
    TestBed.configureTestingModule({
      providers: [...appConfig.providers, provideHttpClientTesting()],
    });

    expect(TestBed.inject(I18nStore).locale()).toBe('en');
  });
});
