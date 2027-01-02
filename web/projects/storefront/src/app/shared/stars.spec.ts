import { ComponentFixture, TestBed } from '@angular/core/testing';

import { I18nStore } from '../core/i18n.store';
import { StarsComponent } from './stars';

describe('StarsComponent', () => {
  function create(rating: number, count: number | null): ComponentFixture<StarsComponent> {
    const fixture = TestBed.createComponent(StarsComponent);
    fixture.componentRef.setInput('rating', rating);
    fixture.componentRef.setInput('count', count);
    fixture.detectChanges();
    return fixture;
  }

  it('says the rating and how many there are', () => {
    const { textContent } = create(4.5, 12).nativeElement as HTMLElement;
    expect(textContent).toContain('Rated 4.5 out of 5');
    expect(textContent).toContain('(12)');
  });

  it('leaves out the count when it is not known, but not when it is zero', () => {
    expect(create(4, null).nativeElement.textContent).not.toContain('(');
    expect(create(0, 0).nativeElement.textContent).toContain('(0)');
  });

  it('writes the numbers in Bangla', () => {
    TestBed.inject(I18nStore).set('bn');
    const { textContent } = create(4.5, 12).nativeElement as HTMLElement;
    expect(textContent).toContain('৫-এর মধ্যে ৪.৫');
    expect(textContent).toContain('(১২)');
  });
});
