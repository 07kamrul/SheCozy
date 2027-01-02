const paisa = (amount: string): number => Math.round(Number(amount) * 100);

/** What the bag comes to before delivery, worked in whole paisa so that no fraction is lost. */
export function afterDiscount(subtotal: string, discount: string): string {
  return (Math.max(0, paisa(subtotal) - paisa(discount)) / 100).toFixed(2);
}
