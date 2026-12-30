import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SettingsApi } from '../../core/admin.services';
import { Setting } from '../../core/admin.types';
import { StoreSetupSection } from './store-setup.section';

describe('store profile colours', () => {
  const save = vi.fn(() => of(undefined));

  beforeEach(() => {
    save.mockClear();
    TestBed.configureTestingModule({ providers: [{ provide: SettingsApi, useValue: { save } }] });
  });

  const open = (store: Record<string, unknown> = {}): ComponentFixture<StoreSetupSection> => {
    const fixture = TestBed.createComponent(StoreSetupSection);
    const settings: Setting[] = [
      { key: 'store', value: { name_en: 'Rosalie', ...store }, is_public: true },
    ];
    fixture.componentRef.setInput('settings', settings);
    fixture.componentRef.setInput('canWrite', true);
    fixture.detectChanges();
    return fixture;
  };
  const page = (fixture: ComponentFixture<StoreSetupSection>): HTMLElement =>
    fixture.nativeElement as HTMLElement;
  const type = (
    fixture: ComponentFixture<StoreSetupSection>,
    label: string,
    value: string,
  ): void => {
    const field = page(fixture).querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
    field.value = value;
    field.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const saveButton = (fixture: ComponentFixture<StoreSetupSection>): HTMLButtonElement =>
    [...page(fixture).querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Save store settings'),
    )!;

  it('are readable by default', () => {
    expect(page(open()).querySelector('[role=status]')).toBeNull();
  });

  it('warn when white text on the buttons becomes hard to read', () => {
    const fixture = open();

    type(fixture, 'Buttons and links', '#f4a6b8');

    expect(page(fixture).querySelector('[role=status]')?.textContent).toContain(
      'White text on buttons',
    );
    expect(saveButton(fixture).disabled).toBe(false);
  });

  it('cannot be saved half typed', () => {
    const fixture = open();

    type(fixture, 'Buttons and links', '#f4a');

    expect(page(fixture).textContent).toContain('Six digits after a #');
    expect(saveButton(fixture).disabled).toBe(true);
  });

  it('are saved with the profile, and a reset brings back the default', async () => {
    const fixture = open({ color_button: '#205060' });

    page(fixture)
      .querySelector<HTMLButtonElement>('button[aria-label="Use the default: Buttons and links"]')!
      .click();
    fixture.detectChanges();
    saveButton(fixture).click();
    await fixture.whenStable();

    expect(save).toHaveBeenCalledWith(
      'store',
      expect.objectContaining({ name_en: 'Rosalie', color_button: '' }),
      true,
    );
  });
});
