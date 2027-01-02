import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { Api } from '../../core/api';
import { I18nStore } from '../../core/i18n.store';
import { ContentService } from '../../core/services';
import { ContactPage } from './contact.page';

const SAVED = {
  whatsapp_number: '01811-111111',
  store: {
    phone: '+8801811111111',
    email: 'care@shop.test',
    address: 'Dhaka',
    address_bn: 'ঢাকা',
  },
};

describe('ContactPage', () => {
  const contact = vi.fn(() => of(null));

  function open(settings: object): ComponentFixture<ContactPage> {
    contact.mockClear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: Api, useValue: { get: () => of(settings) } },
        { provide: ContentService, useValue: { contact } },
      ],
    });
    const fixture = TestBed.createComponent(ContactPage);
    fixture.detectChanges();
    return fixture;
  }
  const links = (page: ComponentFixture<ContactPage>): string[] =>
    [...(page.nativeElement as HTMLElement).querySelectorAll('a')].map((a) => a.href);
  const text = (page: ComponentFixture<ContactPage>): string =>
    (page.nativeElement as HTMLElement).textContent ?? '';

  it('links to every saved contact, with the country code WhatsApp needs', () => {
    const page = open(SAVED);

    expect(links(page)).toEqual(
      expect.arrayContaining([
        'tel:+8801811111111',
        'https://wa.me/8801811111111',
        'mailto:care@shop.test',
      ]),
    );
    expect(text(page)).toContain('Dhaka');
  });

  it('shows no contact that is not saved', () => {
    const page = open({});

    expect(links(page).filter((href) => /tel:|wa\.me|mailto:/.test(href))).toEqual([]);
    expect(text(page)).not.toContain('Reach us directly');
  });

  it('is available in Bangla, including the notes beside wrong fields', async () => {
    const page = open(SAVED);
    TestBed.inject(I18nStore).set('bn');
    const form = (page.nativeElement as HTMLElement).querySelector('form')!;
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    page.detectChanges();

    expect((page.nativeElement as HTMLElement).querySelector('h1')?.textContent).toContain(
      'যোগাযোগ',
    );
    expect(
      (page.nativeElement as HTMLElement).querySelector('.field-error')?.textContent,
    ).toContain('নাম');
    expect(contact).not.toHaveBeenCalled();
    expect(text(page)).toContain('ঢাকা');
    expect(text(page)).not.toContain('Dhaka');
  });
});
