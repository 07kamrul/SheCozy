import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { AuthStore } from '../../core/auth.store';
import { I18nStore } from '../../core/i18n.store';
import { CatalogService } from '../../core/services';
import { ProductQaComponent } from './product-qa';

const QUESTION = {
  id: 1,
  question: 'Is it soft?',
  answer: 'Yes, very.',
  author_name: 'Rima',
  created_at: '2026-03-09T06:00:00Z',
};

describe('ProductQaComponent', () => {
  const askQuestion = vi.fn(() => of(null));

  async function open(question = QUESTION): Promise<ComponentFixture<ProductQaComponent>> {
    askQuestion.mockClear();
    const questions = { items: [question], meta: { page: 1, limit: 5, total: 1 } };
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthStore, useValue: { isLoggedIn: signal(true) } },
        { provide: CatalogService, useValue: { questions: () => of(questions), askQuestion } },
      ],
    });
    const fixture = TestBed.createComponent(ProductQaComponent);
    fixture.componentRef.setInput('slug', 'lace-bra');
    await fixture.whenStable();
    return fixture;
  }
  const host = (page: ComponentFixture<ProductQaComponent>): HTMLElement => page.nativeElement;

  it('says when a question was asked, in the language of the shopper', async () => {
    const page = await open();
    expect(host(page).querySelector('li')?.textContent).toContain('9 Mar 2026');

    TestBed.inject(I18nStore).set('bn');
    await page.whenStable();

    expect(host(page).querySelector('li')?.textContent).toContain('৯ মার্চ ২০২৬');
  });

  it('names a shopper who gave no name in the language of the page', async () => {
    const page = await open({ ...QUESTION, author_name: 'Customer' });
    const who = (): string | undefined => host(page).querySelector('li p + p')?.textContent?.trim();
    expect(who()).toMatch(/^Customer/);

    TestBed.inject(I18nStore).set('bn');
    await page.whenStable();

    expect(who()).toMatch(/^ক্রেতা/);
  });

  async function ask(page: ComponentFixture<ProductQaComponent>, question: string): Promise<void> {
    host(page).querySelector('button')!.click();
    await page.whenStable();
    const box = host(page).querySelector('textarea')!;
    box.value = question;
    box.dispatchEvent(new Event('input'));
    host(page)
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { cancelable: true }));
    await page.whenStable();
  }

  it('says what is wrong with a question in the language that the shopper changes to', async () => {
    const page = await open();
    await ask(page, 'Hi');
    const problem = (): string => host(page).querySelector('[role=alert]')!.textContent;
    expect(problem()).toBe('Please write at least 5 characters.');

    TestBed.inject(I18nStore).set('bn');
    await page.whenStable();

    expect(problem()).toBe('অন্তত ৫টি অক্ষর লিখুন।');
    expect(askQuestion).not.toHaveBeenCalled();
  });

  it('sends a question and says that it is checked first', async () => {
    const page = await open();
    await ask(page, 'Does it come in black?');

    expect(askQuestion).toHaveBeenCalledWith('lace-bra', {
      question: 'Does it come in black?',
      guest_name: null,
    });
    expect(host(page).querySelector('[role=status]')?.textContent).toContain('Thank you');
  });
});
