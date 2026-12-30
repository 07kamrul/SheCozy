import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { OrderService } from '../../core/services';
import { TrackPage } from './track.page';

const RESULT = {
  code: 'SC100123',
  status: 'shipped',
  created_at: '2026-01-05T00:00:00Z',
  grand_total: '650.00',
  address_hint: 'Mirpur, Dhaka',
  items: [],
  history: [],
  shipments: [],
};

describe('TrackPage', () => {
  const track = vi.fn(() => of(RESULT));

  async function send(phone: string): Promise<ComponentFixture<TrackPage>> {
    track.mockClear();
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: OrderService, useValue: { track } }],
    });
    const fixture = TestBed.createComponent(TrackPage);
    fixture.componentRef.setInput('code', 'sc100123');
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

  it('says what is missing instead of asking the server', async () => {
    const element = (await send('123')).nativeElement as HTMLElement;

    expect(track).not.toHaveBeenCalled();
    expect(element.querySelector('[role=alert]')?.textContent).toContain('SC100123');
  });
});
