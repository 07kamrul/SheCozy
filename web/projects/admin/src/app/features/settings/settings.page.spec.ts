import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Observable, defer, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';

import { AdminAuth } from '../../core/admin-auth';
import { CatalogAdminApi, SettingsApi } from '../../core/admin.services';
import { Setting } from '../../core/admin.types';
import { SettingsPage } from './settings.page';

/** Keeps the settings like the server does. */
class SettingsServer {
  isDown = false;
  private saved: readonly Setting[] = [
    { key: 'policies', value: { return_days: 3 }, is_public: true },
    { key: 'store', value: { name_en: 'Rosalie' }, is_public: true },
  ];

  list(): Observable<Setting[]> {
    return defer(() => (this.isDown ? throwError(() => new Error('down')) : of([...this.saved])));
  }

  save(key: string, value: unknown, is_public: boolean): Observable<Setting> {
    const setting = { key, value, is_public };
    this.saved = [...this.saved.filter((s) => s.key !== key), setting].sort((a, b) =>
      a.key.localeCompare(b.key),
    );
    return of(setting);
  }
}

describe('SettingsPage', () => {
  let server: SettingsServer;
  let fixture: ComponentFixture<SettingsPage>;
  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const field = (label: string): HTMLInputElement =>
    [...root().querySelectorAll('label')]
      .find((l) => l.querySelector('.label')?.textContent?.trim() === label)!
      .querySelector('input')!;
  const rawCards = (): HTMLElement[] => [
    ...root().querySelectorAll<HTMLElement>('details section'),
  ];
  const rawCard = (key: string): HTMLElement =>
    rawCards().find((card) => card.querySelector('h3')?.textContent === key)!;
  const raw = (key: string): HTMLTextAreaElement => rawCard(key).querySelector('textarea')!;

  beforeEach(async () => {
    server = new SettingsServer();
    TestBed.configureTestingModule({
      providers: [
        { provide: SettingsApi, useValue: server },
        { provide: CatalogAdminApi, useValue: {} },
        { provide: AdminAuth, useValue: { can: () => true } },
      ],
    });
    fixture = TestBed.createComponent(SettingsPage);
    await fixture.whenStable();
  });

  async function type(input: HTMLInputElement | HTMLTextAreaElement, text: string): Promise<void> {
    input.value = text;
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  }
  async function press(name: string, within: HTMLElement = root()): Promise<void> {
    const button = [...within.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === name,
    );
    button!.click();
    await new Promise((done) => setTimeout(done));
    await fixture.whenStable();
  }

  it('keeps what is typed in one card when another card is saved', async () => {
    await type(field('WhatsApp number'), '+8801811111111');
    await type(field('Store name (EN)'), 'Rosalie Dhaka');

    await press('Save store settings');

    expect(field('WhatsApp number').value).toBe('+8801811111111');
    expect(field('Store name (EN)').value).toBe('Rosalie Dhaka');
  });

  it('keeps unsaved JSON when a card is saved, and shows there what the card saved', async () => {
    await type(raw('policies'), '{"return_days": 14}');
    await type(field('Store name (EN)'), 'Rosalie Dhaka');

    await press('Save store settings');

    expect(raw('policies').value).toBe('{"return_days": 14}');
    expect(JSON.parse(raw('store').value)).toMatchObject({ name_en: 'Rosalie Dhaka' });
  });

  it('shows in the cards what was saved as JSON, so that they do not write old values back', async () => {
    await type(field('WhatsApp number'), '+8801811111111');
    await type(raw('store'), '{"name_en": "Rosalie Sylhet"}');

    await press('Save', rawCard('store'));

    expect(field('Store name (EN)').value).toBe('Rosalie Sylhet');
    expect(field('WhatsApp number').value).toBe('+8801811111111');

    await type(field('Store name (EN)'), 'Rosalie Dhaka');
    await press('Save store settings');

    expect(JSON.parse(raw('store').value)).toMatchObject({ name_en: 'Rosalie Dhaka' });
  });

  it('lists an added setting once after it is saved, beside one that is not', async () => {
    await press('Add setting');
    await type(rawCards()[0].querySelector('input')!, 'gift.note');
    await press('Add setting');
    await type(rawCards()[0].querySelector('input')!, 'gift.wrap');

    await press('Save', rawCards()[1]);

    expect(rawCards()).toHaveLength(4);
    expect(rawCards()[0].querySelector('input')!.value).toBe('gift.wrap');
    expect(raw('gift.note').value).toBe('""');
  });

  it('keeps everything typed when the settings cannot be read again', async () => {
    await type(field('WhatsApp number'), '+8801811111111');
    await type(field('Store name (EN)'), 'Rosalie Dhaka');
    server.isDown = true;

    await press('Save store settings');

    expect(root().textContent).toContain('Could not load settings.');
    expect(field('WhatsApp number').value).toBe('+8801811111111');

    server.isDown = false;
    await press('Retry');

    expect(root().textContent).not.toContain('Could not load settings.');
    expect(field('WhatsApp number').value).toBe('+8801811111111');
    expect(field('Store name (EN)').value).toBe('Rosalie Dhaka');
  });
});
