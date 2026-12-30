import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ProductAttribute, Variant } from '../../core/api.types';
import { OptionsDialogComponent } from './options-dialog';

const value = (id: number, label: string) => ({
  id,
  value: label,
  label_en: label,
  label_bn: null,
  color_hex: null,
});
const attribute = (id: number, name_en: string, values: ProductAttribute['values']) =>
  ({ id, code: name_en, name_en, name_bn: null, display: 'button', values }) as ProductAttribute;
const ATTRIBUTES = [
  attribute(1, 'Size', [value(10, '34B'), value(11, '36B')]),
  attribute(2, 'Color', [value(20, 'Rose')]),
];
const VARIANTS = [
  { id: 5, in_stock: true, value_ids: [10, 20] },
  { id: 6, in_stock: false, value_ids: [11, 20] },
] as Variant[];

describe('OptionsDialogComponent', () => {
  function create(selection: Record<number, number>): ComponentFixture<OptionsDialogComponent> {
    const fixture = TestBed.createComponent(OptionsDialogComponent);
    fixture.componentRef.setInput('attributes', ATTRIBUTES);
    fixture.componentRef.setInput('variants', VARIANTS);
    fixture.componentRef.setInput('selection', selection);
    fixture.componentRef.setInput('action', 'product.buyNow');
    fixture.detectChanges();
    return fixture;
  }
  const button = (fixture: ComponentFixture<OptionsDialogComponent>, name: string) =>
    [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')].find(
      (b) => (b.getAttribute('aria-label') ?? b.textContent ?? '').trim() === name,
    )!;

  it('names the options that are missing and waits for them', () => {
    const fixture = create({});
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Size and Color');
    expect(button(fixture, 'Buy now').disabled).toBe(true);
  });

  it('goes on once everything is chosen', () => {
    const fixture = create({ 1: 10, 2: 20 });
    const confirmed = vi.fn();
    fixture.componentInstance.confirmed.subscribe(confirmed);
    button(fixture, 'Buy now').click();
    expect(confirmed).toHaveBeenCalled();
  });

  it('does not go on with an option that is sold out', () => {
    const fixture = create({ 1: 11, 2: 20 });
    expect(button(fixture, 'Buy now').disabled).toBe(true);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Out of stock');
  });

  it('passes on what is chosen in it', () => {
    const fixture = create({});
    const chosen = vi.fn();
    fixture.componentInstance.chosen.subscribe(chosen);
    button(fixture, '34B').click();
    expect(chosen).toHaveBeenCalledWith({ attributeId: 1, valueId: 10 });
  });

  it('cannot be confirmed twice while the first time is on its way', () => {
    const fixture = create({ 1: 10, 2: 20 });
    fixture.componentRef.setInput('busy', true);
    fixture.detectChanges();
    expect(button(fixture, 'Buy now').disabled).toBe(true);
  });
});
