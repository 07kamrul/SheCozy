import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { Banner } from '../../core/api.types';
import { HeroSliderComponent } from './hero-slider';

const banner = (id: number, change: Partial<Banner> = {}): Banner => ({
  id,
  title: `Banner ${id}`,
  image_desktop: `/media/wide-${id}.webp`,
  image_mobile: null,
  link_url: null,
  ...change,
});

describe('HeroSliderComponent', () => {
  const WIDTH = 400;
  let wantsLessMotion = false;

  beforeEach(() => {
    vi.useFakeTimers();
    wantsLessMotion = false;
    vi.stubGlobal('matchMedia', () => ({ matches: wantsLessMotion }));
    // jsdom has no layout, so give it a width and let "scrolling" happen at once.
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
      configurable: true,
      get: () => WIDTH,
    });
    HTMLElement.prototype.scrollTo = function (this: HTMLElement, to?: unknown) {
      this.scrollLeft = (to as ScrollToOptions).left ?? 0;
      this.dispatchEvent(new Event('scroll'));
    } as typeof HTMLElement.prototype.scrollTo;
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(HTMLElement.prototype, 'clientWidth');
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo');
  });

  function create(banners: Banner[]): ComponentFixture<HeroSliderComponent> {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(HeroSliderComponent);
    fixture.componentRef.setInput('banners', banners);
    fixture.detectChanges();
    TestBed.tick();
    fixture.detectChanges();
    return fixture;
  }

  const button = (fixture: ComponentFixture<HeroSliderComponent>, label: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
      `button[aria-label="${label}"]`,
    );

  function current(fixture: ComponentFixture<HeroSliderComponent>): string | null | undefined {
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement)
      .querySelector('button[aria-current=true]')
      ?.getAttribute('aria-label');
  }

  it('needs no controls for a single banner', () => {
    const fixture = create([banner(1)]);
    expect((fixture.nativeElement as HTMLElement).querySelectorAll('button')).toHaveLength(0);
  });

  it('moves on by itself and starts again after the last banner', () => {
    const fixture = create([banner(1), banner(2)]);
    expect(current(fixture)).toBe('Show banner 1');
    vi.advanceTimersByTime(6000);
    expect(current(fixture)).toBe('Show banner 2');
    vi.advanceTimersByTime(6000);
    expect(current(fixture)).toBe('Show banner 1');
  });

  it('stays where it is once paused', () => {
    const fixture = create([banner(1), banner(2)]);
    button(fixture, 'Pause banners')!.click();
    vi.advanceTimersByTime(20000);
    expect(current(fixture)).toBe('Show banner 1');
    expect(button(fixture, 'Play banners')).not.toBeNull();
  });

  it('does not move by itself for people who asked for less motion', () => {
    wantsLessMotion = true;
    const fixture = create([banner(1), banner(2)]);
    vi.advanceTimersByTime(20000);
    expect(current(fixture)).toBe('Show banner 1');
  });

  it('uses the square phone pictures only when every banner has one', () => {
    const sources = (banners: Banner[]) =>
      (create(banners).nativeElement as HTMLElement).querySelectorAll('source').length;
    expect(sources([banner(1, { image_mobile: '/media/square-1.webp' }), banner(2)])).toBe(0);
    TestBed.resetTestingModule();
    const all = [1, 2].map((id) => banner(id, { image_mobile: `/media/square-${id}.webp` }));
    expect(sources(all)).toBe(2);
  });

  it('opens other websites in a new tab and keeps shop links inside', () => {
    const fixture = create([
      banner(1, { link_url: '/shop?tag=eid' }),
      banner(2, { link_url: 'https://example.com/sale' }),
    ]);
    const links = [...(fixture.nativeElement as HTMLElement).querySelectorAll('a')];
    expect(links.map((a) => [a.getAttribute('href'), a.target])).toEqual([
      ['/shop?tag=eid', ''],
      ['https://example.com/sale', '_blank'],
    ]);
  });
});
