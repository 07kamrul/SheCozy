/**
 * For tests: the words in an element as a shopper reads them, with one space between its parts.
 * `textContent` alone runs them together, as Angular drops the line breaks between elements.
 */
export function wordsOf(element: Element | null): string {
  if (!element) throw new Error('The element is not on the page.');
  const texts = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const parts: string[] = [];
  while (texts.nextNode()) parts.push(texts.currentNode.textContent ?? '');
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}
