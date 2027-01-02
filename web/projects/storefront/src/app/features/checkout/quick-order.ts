import { firstValueFrom } from 'rxjs';

import { Place, ProductDetail } from '../../core/api.types';
import { PLACEHOLDER_IMAGE } from '../../core/brand';
import { Message, bothOf } from '../../core/i18n/message';
import { LocationService } from '../../core/services';
import { MAX_QTY } from '../../shared/qty-stepper';

export type QuickZone = 'inside_dhaka' | 'outside_dhaka';

/** One line of a 1-click order. */
export interface QuickOrderItem {
  variantId: number;
  productSlug: string;
  product: Message;
  option: Message;
  imageUrl: string;
  unitPrice: number;
  maxQty: number;
  qty: number;
}

/** The list with one more of this variant. */
export function withVariant(
  list: readonly QuickOrderItem[],
  product: ProductDetail,
  variantId: number,
): QuickOrderItem[] {
  const variant = product.variants.find((v) => v.id === variantId);
  if (!variant) return [...list];
  if (list.some((item) => item.variantId === variantId)) {
    return list.map((item) =>
      item.variantId === variantId ? { ...item, qty: Math.min(item.maxQty, item.qty + 1) } : item,
    );
  }
  return [
    ...list,
    {
      variantId,
      productSlug: product.slug,
      product: bothOf(product.name_en, product.name_bn),
      option: bothOf(variant.label, variant.label_bn),
      imageUrl: product.images[0]?.url || PLACEHOLDER_IMAGE,
      unitPrice: Number(variant.price) || 0,
      maxQty: Math.min(MAX_QTY, Math.max(1, variant.available)),
      qty: 1,
    },
  ];
}

export function withQty(
  list: readonly QuickOrderItem[],
  variantId: number,
  qty: number,
): QuickOrderItem[] {
  return list.map((item) =>
    item.variantId === variantId ? { ...item, qty: Math.max(1, Math.min(item.maxQty, qty)) } : item,
  );
}

const DHAKA_AND_SUBURBS = /^(dhaka|gazipur|narayanganj)$/i;

/**
 * An area inside Dhaka and one outside it, so that the delivery charge is known before the exact area is. They
 * are only for that: an order needs the area the shopper chose.
 */
export async function findQuickAreas(
  locations: Pick<LocationService, 'divisions' | 'districts' | 'areas'>,
): Promise<Record<QuickZone, number | null>> {
  const firstArea = async (district: Place | undefined): Promise<number | null> =>
    district ? ((await firstValueFrom(locations.areas(district.id)))[0]?.id ?? null) : null;

  const divisions = await firstValueFrom(locations.divisions());
  const dhaka = divisions.find((d) => /dhaka/i.test(d.name_en)) ?? divisions[0];
  if (!dhaka) return { inside_dhaka: null, outside_dhaka: null };

  const districts = await firstValueFrom(locations.districts(dhaka.id));
  const inside = await firstArea(districts.find((d) => /^dhaka$/i.test(d.name_en)) ?? districts[0]);
  let outside = await firstArea(districts.find((d) => !DHAKA_AND_SUBURBS.test(d.name_en)));
  const other = divisions.find((d) => !/dhaka/i.test(d.name_en));
  if (outside === null && other) {
    for (const district of await firstValueFrom(locations.districts(other.id))) {
      outside = await firstArea(district);
      if (outside !== null) break;
    }
  }
  return { inside_dhaka: inside, outside_dhaka: outside };
}
