import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Observable, Subject, of } from 'rxjs';

import { I18nStore } from '../../core/i18n.store';
import { OrderService } from '../../core/services';
import { wordsOf } from '../../testing/words-of';
import { TrackPage } from './track.page';

const RESULT = {
  code: 'SC100123',
  status: 'shipped',
  created_at: '2026-01-05T00:00:00Z',
  grand_total: '650.00',
  address_hint: 'Mirpur, Dhaka',
  address_hint_bn: 'মিরপুর, ঢাকা',
  items: [],
  history: [],
  shipments: [],
};

@Component({ template: '' })
class NextPage {}

describe('TrackPage', () => {
  const track = vi.fn((): Observable<typeof RESULT> => of(RESULT));

  beforeEach(() => track.mockClear());

  async function send(phone: string, code = 'sc100123'): Promise<ComponentFixture<TrackPage>> {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: OrderService, useValue: { track } }],
    });
    const fixture = TestBed.createComponent(TrackPage);
    fixture.componentRef.setInput('code', code);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const field = element.querySelector<HTMLInputElement>('input[type=tel]')!;
    field.value = phone;
    field.dispatchEvent(new Event('input'));
    element.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  it('finds the order from an SMS link and shows how far it is', async () => {
    const element = (await send('01712345678')).nativeElement as HTMLElement;

    expect(track).toHaveBeenCalledWith('SC100123', '+8801712345678');
    expect(element.querySelector('[aria-current=step]')?.textContent?.trim()).toBe('On the way');
  });

  it('takes both numbers in Bangla digits', async () => {
    await send('০১৭১২৩৪৫৬৭৮', 'SC১০০১২৩');

    expect(track).toHaveBeenCalledWith('SC100123', '+8801712345678');
  });

  it('moves the focus to the order it found, and back to the form', async () => {
    const fixture = await send('01712345678');
    const element = fixture.nativeElement as HTMLElement;
    expect(document.activeElement?.textContent?.trim()).toBe('Order SC100123');

    element.querySelector('button')!.click();
    await fixture.whenStable();
    expect(document.activeElement).toBe(element.querySelector('input'));
  });

  it('leaves the focus alone when the page opens', async () => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: OrderService, useValue: { track } }],
    });
    await TestBed.createComponent(TrackPage).whenStable();
    expect(document.activeElement).toBe(document.body);
  });

  it('says what is missing instead of asking the server', async () => {
    const element = (await send('123')).nativeElement as HTMLElement;

    expect(track).not.toHaveBeenCalled();
    expect(element.querySelector('[role=alert]')?.textContent).toContain('SC100123');
  });

  it('sums up the order in Bangla', async () => {
    const page = await send('01712345678');
    const root = page.nativeElement as HTMLElement;
    expect(wordsOf(root.querySelector('p'))).toContain('Delivering to Mirpur, Dhaka');
    TestBed.inject(I18nStore).set('bn');
    await page.whenStable();
    expect(wordsOf(root.querySelector('h1'))).toBe('অর্ডার SC100123');
    expect(wordsOf(root.querySelector('p'))).toBe(
      'অর্ডারের তারিখ: ৫ জানুয়ারি ২০২৬ · ৳৬৫০ · ডেলিভারি হবে: মিরপুর, ঢাকা',
    );
  });

  it('repeats what went wrong in the language that the shopper changes to', async () => {
    const page = await send('123');
    const problem = (): string => page.nativeElement.querySelector('[role=alert]')!.textContent;
    expect(problem()).toContain('Enter your order number');
    TestBed.inject(I18nStore).set('bn');
    await page.whenStable();
    expect(problem()).toContain('অর্ডার নম্বর (যেমন SC100123)');
  });

  it('names the list of items in the chosen language', async () => {
    const heading = (page: ComponentFixture<TrackPage>): string | undefined =>
      (page.nativeElement as HTMLElement).querySelector('section h2')?.textContent?.trim();
    const page = await send('01712345678');
    expect(heading(page)).toBe('Items in this order');

    TestBed.inject(I18nStore).set('bn');
    await page.whenStable();
    expect(heading(page)).toBe('এই অর্ডারের পণ্য');
  });

  describe('the link "Track order" in the menu', () => {
    let harness: RouterTestingHarness;
    const page = (): HTMLElement => harness.routeNativeElement!;
    const title = (): string | undefined => page().querySelector('h1')?.textContent?.trim();
    const code = (): HTMLInputElement => page().querySelector('input')!;
    const address = (): string => TestBed.inject(Router).url;
    let finishLoadingShop!: (page: typeof NextPage) => void;
    const shop = new Promise<typeof NextPage>((resolve) => (finishLoadingShop = resolve));

    async function openAndSend(url: string, typedCode?: string): Promise<void> {
      TestBed.configureTestingModule({
        providers: [
          provideRouter(
            [
              { path: 'track-order', component: TrackPage },
              { path: 'bag', component: NextPage },
              { path: 'shop', loadComponent: () => shop },
            ],
            withComponentInputBinding(),
          ),
          { provide: OrderService, useValue: { track } },
        ],
      });
      harness = await RouterTestingHarness.create(url);
      const phone = page().querySelector<HTMLInputElement>('input[type=tel]')!;
      phone.value = '01712345678';
      phone.dispatchEvent(new Event('input'));
      if (typedCode) {
        code().value = typedCode;
        code().dispatchEvent(new Event('input'));
      }
      page()
        .querySelector('form')!
        .dispatchEvent(new Event('submit', { cancelable: true }));
      await harness.fixture.whenStable();
    }

    it.each([
      ['a link in an SMS', '/track-order?code=SC100123', undefined],
      ['the form', '/track-order', 'sc100123'],
    ])('leads from an order found with %s to an empty form', async (_, url, typedCode) => {
      await openAndSend(url, typedCode);
      expect(title()).toBe('Order SC100123');

      await harness.navigateByUrl('/track-order');
      expect(title()).toBe('Track your order');
      expect(code().value).toBe('');
    });

    it('works because the address names the order that was found', async () => {
      await openAndSend('/track-order', 'sc100123');
      expect(title()).toBe('Order SC100123');
      expect(address()).toBe('/track-order?code=SC100123');
      expect(track).toHaveBeenCalledOnce();
    });

    it('leaves the next page alone when the shopper went on before the order was found', async () => {
      const answer = new Subject<typeof RESULT>();
      track.mockReturnValueOnce(answer);
      await openAndSend('/track-order', 'sc100123');
      await harness.navigateByUrl('/bag');

      answer.next(RESULT);
      await new Promise((done) => setTimeout(done)); // a navigation starts only after the answer
      await harness.fixture.whenStable();
      expect(address()).toBe('/bag');
    });

    it('lets the shopper go on to a page that is still loading when the order is found', async () => {
      const answer = new Subject<typeof RESULT>();
      track.mockReturnValueOnce(answer);
      await openAndSend('/track-order', 'sc100123');
      const moved = harness.navigateByUrl('/shop');

      answer.next(RESULT);
      await new Promise((done) => setTimeout(done));
      finishLoadingShop(NextPage);
      await moved;
      expect(address()).toBe('/shop');
    });
  });
});
