import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ProductAttribute, Variant } from '../core/api.types';
import { OptionPickerComponent } from './option-picker';

const value = (id: number, label: string, color_hex: string | null = null) => ({
  id,
  value: label,
  label_en: label,
  label_bn: null,
  color_hex,
});
const SIZE: ProductAttribute = {
  id: 1,
  code: 'size',
  name_en: 'Size',
  name_bn: 'সাইজ',
  display: 'button',
  values: [value(11, '36B'), value(10, '34B')],
};
const COLOR: ProductAttribute = {
  id: 2,
  code: 'color',
  name_en: 'Color',
  name_bn: 'রং',
  display: 'swatch',
  values: [value(20, 'Rose', '#C2556F'), value(21, 'Ivory', '#FFFFF0')],
};
const variant = (id: number, in_stock: boolean, value_ids: number[]) =>
  ({ id, in_stock, value_ids }) as Variant;
const VARIANTS = [
  variant(1, true, [10, 20]),
  variant(2, false, [11, 20]),
  variant(3, true, [11, 21]),
];

describe('OptionPickerComponent', () => {
  function create(selection: Record<number, number>): ComponentFixture<OptionPickerComponent> {
    const fixture = TestBed.createComponent(OptionPickerComponent);
    fixture.componentRef.setInput('attributes', [SIZE, COLOR]);
    fixture.componentRef.setInput('variants', VARIANTS);
    fixture.componentRef.setInput('selection', selection);
    fixture.detectChanges();
    return fixture;
  }
  const labels = (fixture: ComponentFixture<OptionPickerComponent>): (string | null)[] =>
    [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')].map((button) =>
      button.getAttribute('aria-label'),
    );
  const button = (fixture: ComponentFixture<OptionPickerComponent>, label: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
      `button[aria-label="${label}"]`,
    );

  it('lists sizes in order and says which options are sold out', () => {
    expect(labels(create({ 2: 20 }))).toEqual(['34B', '36B (out of stock)', 'Rose', 'Ivory']);
  });

  it('marks what is chosen and names it beside the heading', () => {
    const fixture = create({ 1: 10, 2: 20 });
    expect(button(fixture, '34B')?.getAttribute('aria-pressed')).toBe('true');
    const legends = [...(fixture.nativeElement as HTMLElement).querySelectorAll('legend')].map(
      (l) => l.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(legends).toEqual(['Size: 34B', 'Color: Rose']);
  });

  it('reports a choice, also of a sold-out option, so a stock alert can be asked for', () => {
    const fixture = create({ 2: 20 });
    const chosen: unknown[] = [];
    fixture.componentInstance.chosen.subscribe((choice) => chosen.push(choice));
    button(fixture, '36B (out of stock)')?.click();
    expect(chosen).toEqual([{ attributeId: 1, valueId: 11 }]);
  });
});
