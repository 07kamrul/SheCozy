import { TestBed } from '@angular/core/testing';

import { SkipLinkComponent } from './skip-link';

describe('SkipLinkComponent', () => {
  it('moves to the content instead of loading the home page', async () => {
    const main = document.createElement('main');
    main.id = 'main';
    main.tabIndex = -1;
    document.body.append(main);
    const fixture = TestBed.createComponent(SkipLinkComponent);
    await fixture.whenStable();
    const click = new MouseEvent('click', { cancelable: true, bubbles: true });

    (fixture.nativeElement as HTMLElement).querySelector('a')!.dispatchEvent(click);

    expect(click.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(main);
    main.remove();
  });
});
