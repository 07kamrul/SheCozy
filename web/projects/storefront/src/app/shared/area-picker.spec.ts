import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Observable, of, throwError } from 'rxjs';

import { Area, Place } from '../core/api.types';
import { LocationService } from '../core/services';
import { AreaPickerComponent } from './area-picker';

const SYLHET: Place = { id: 2, name_en: 'Sylhet', name_bn: 'সিলেট' } as Place;
const ZINDABAZAR = { id: 222, name_en: 'Zindabazar', name_bn: 'জিন্দাবাজার' } as Area;
const offline = (): Observable<never> => throwError(() => new Error('offline'));

describe('AreaPickerComponent', () => {
  const locations = {
    divisions: vi.fn((): Observable<Place[]> => of([SYLHET])),
    districts: vi.fn((): Observable<Place[]> => of([{ ...SYLHET, id: 21 }])),
    areas: vi.fn((): Observable<Area[]> => of([ZINDABAZAR])),
  };
  let fixture: ComponentFixture<AreaPickerComponent>;

  beforeEach(() => {
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      providers: [{ provide: LocationService, useValue: locations }],
    });
  });

  async function open(): Promise<void> {
    fixture = TestBed.createComponent(AreaPickerComponent);
    await fixture.whenStable();
  }
  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const lists = (): HTMLSelectElement[] => [...root().querySelectorAll('select')];
  const names = (list: HTMLSelectElement): string[] => [...list.options].map((o) => o.text);
  const problem = (): string | undefined =>
    root().querySelector('[role=alert]')?.textContent?.replace(/\s+/g, ' ').trim();
  async function choose(list: number, value: number): Promise<void> {
    lists()[list].value = String(value);
    lists()[list].dispatchEvent(new Event('change'));
    await fixture.whenStable();
  }

  it('gives the area that was chosen', async () => {
    await open();
    const picked = vi.fn();
    fixture.componentInstance.picked.subscribe(picked);
    await choose(0, 2);
    await choose(1, 21);
    await choose(2, 222);
    expect(fixture.componentInstance.areaId()).toBe(222);
    expect(picked).toHaveBeenCalledWith(ZINDABAZAR);
  });

  it('says so when the divisions cannot be loaded, and loads them on request', async () => {
    locations.divisions.mockImplementationOnce(offline);
    await open();
    expect(problem()).toContain('Could not load locations');
    expect(names(lists()[0])).toEqual(['Select division']);

    root().querySelector('button')!.click();
    await fixture.whenStable();
    expect(problem()).toBeUndefined();
    expect(names(lists()[0])).toEqual(['Select division', 'Sylhet']);
  });

  it('keeps the division when only its districts cannot be loaded', async () => {
    locations.districts.mockImplementationOnce(offline);
    await open();
    await choose(0, 2);
    expect(problem()).toContain('Could not load locations');
    expect(lists()[0].value).toBe('2');

    root().querySelector('button')!.click();
    await fixture.whenStable();
    expect(names(lists()[1])).toEqual(['Select district', 'Sylhet']);
    expect(lists()[0].value).toBe('2');
    expect(locations.divisions).toHaveBeenCalledOnce();
  });
});
