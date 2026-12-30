import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { PageHeadComponent } from './page-head';

describe('PageHeadComponent', () => {
  function create(inputs: Record<string, unknown>): HTMLElement {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(PageHeadComponent);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('shows the way to the page, ending with the page itself', () => {
    const host = create({
      title: 'Lace bras',
      trail: [{ name: 'Bras', link: ['/category', 'bras'] }],
    });
    const links = [...host.querySelectorAll('nav a')];
    expect(links.map((a) => [a.textContent?.trim(), a.getAttribute('href')])).toEqual([
      ['Home', '/'],
      ['Bras', '/category/bras'],
    ]);
    expect(host.querySelector('nav [aria-current="page"]')?.textContent?.trim()).toBe('Lace bras');
    expect(host.querySelector('h1')?.textContent?.trim()).toBe('Lace bras');
  });

  it('has a line of text only when there is one', () => {
    expect(create({ title: 'FAQ' }).querySelector('p')).toBeNull();
    TestBed.resetTestingModule();
    expect(
      create({ title: 'Bras', text: '20 products' }).querySelector('p')?.textContent,
    ).toContain('20 products');
  });
});
