import { TestBed } from '@angular/core/testing';

import { I18nStore } from '../core/i18n.store';
import { PaginationComponent } from './pagination';

describe('PaginationComponent', () => {
  function create(page: number, total: number): { host: HTMLElement; asked: number[] } {
    const fixture = TestBed.createComponent(PaginationComponent);
    const asked: number[] = [];
    fixture.componentInstance.pageChange.subscribe((n) => asked.push(n));
    fixture.componentRef.setInput('page', page);
    fixture.componentRef.setInput('total', total);
    fixture.componentRef.setInput('limit', 10);
    fixture.detectChanges();
    return { host: fixture.nativeElement as HTMLElement, asked };
  }

  it('shows nothing when everything fits on one page', () => {
    expect(create(1, 10).host.querySelector('nav')).toBeNull();
  });

  it('shows the pages around the current one, and the first and last', () => {
    const { host } = create(6, 200);
    const labels = [...host.querySelectorAll('nav > *')].map((el) => el.textContent?.trim());
    expect(labels).toEqual(['Previous', '1', '…', '4', '5', '6', '7', '8', '…', '20', 'Next']);
    expect(host.querySelector('[aria-current="page"]')?.textContent?.trim()).toBe('6');
  });

  it('numbers the pages in Bangla', () => {
    TestBed.inject(I18nStore).set('bn');
    const { host } = create(1, 30);
    const labels = [...host.querySelectorAll('nav > *')].map((el) => el.textContent?.trim());
    expect(labels).toEqual(['আগের', '১', '২', '৩', 'পরের']);
    expect(host.querySelector('[aria-current="page"]')?.getAttribute('aria-label')).toBe('পৃষ্ঠা ১');
  });

  it('asks for another page, but not before the first or after the last', () => {
    const { host, asked } = create(1, 30);
    const [previous, , second] = host.querySelectorAll('button');
    expect(previous.disabled).toBe(true);
    second.click();
    [...host.querySelectorAll('button')].at(-1)!.click();
    expect(asked).toEqual([2, 2]);
  });
});
