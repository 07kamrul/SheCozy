import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { EmptyStateComponent } from './state-views';

describe('EmptyStateComponent', () => {
  it('shows an icon, the text and a way on', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(EmptyStateComponent);
    fixture.componentRef.setInput('title', 'Your wishlist is empty');
    fixture.componentRef.setInput('icon', 'heart');
    fixture.componentRef.setInput('ctaLink', '/shop');
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('sc-icon svg')).not.toBeNull();
    expect(element.textContent).toContain('Your wishlist is empty');
    expect(element.querySelector('a')?.getAttribute('href')).toBe('/shop');
  });
});
