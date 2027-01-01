import 'package:material_ui/material_ui.dart';

import 'package:shecozy_app/app/theme.dart';
import 'package:shecozy_app/core/models.dart';
import 'package:shecozy_app/core/widgets/common.dart';
import 'package:shecozy_app/features/account/wishlist_actions.dart';

const SliverGridDelegate kProductGridDelegate = SliverGridDelegateWithMaxCrossAxisExtent(
  maxCrossAxisExtent: 220,
  mainAxisSpacing: 12,
  crossAxisSpacing: 12,
  childAspectRatio: 0.62,
);

const double kCarouselTileWidth = 156;
const double kCarouselHeight = 268;

/// Editorial Stitch product card: 16px radius, 1px outlineVariant border,
/// aspect-square image, discount badge, circular wishlist heart, BDT price & rating.
class ProductTile extends StatelessWidget {
  const ProductTile({super.key, required this.product, this.footer});
  final ProductCard product;

  /// Optional bottom action (e.g., "Move to cart" on Wishlist).
  final Widget? footer;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final cs = theme.colorScheme;
    final cozy = context.cozy;
    return Material(
      color: cs.surfaceContainerLowest,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: BorderSide(color: cozy.cardBorder),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: () => Navigator.of(context).pushNamed('/product/${product.slug}'),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Expanded(
              child: Stack(
                fit: StackFit.expand,
                children: [
                  NetImage(product.imageUrl),
                  if (product.discountPercent > 0)
                    Positioned(
                      left: 8,
                      top: 8,
                      child: _DiscountBadge(
                        text: '-${product.discountPercent}%',
                        bg: cs.secondaryContainer,
                        fg: cs.onSecondaryContainer,
                      ),
                    ),
                  if (!product.inStock)
                    Positioned(
                      left: 8,
                      bottom: 8,
                      child: _DiscountBadge(
                        text: 'Sold out',
                        bg: cs.inverseSurface.withValues(alpha: 0.85),
                        fg: cs.onInverseSurface,
                      ),
                    ),
                  Positioned(
                    right: 6,
                    top: 6,
                    child: DecoratedBox(
                      decoration: BoxDecoration(
                        color: cs.surfaceContainerLowest.withValues(alpha: 0.9),
                        shape: BoxShape.circle,
                        border: Border.all(color: cs.outlineVariant.withValues(alpha: 0.4)),
                      ),
                      child: SizedBox(
                        width: 34,
                        height: 34,
                        child: Center(child: WishlistButton(product: product, compact: true)),
                      ),
                    ),
                  ),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(10, 10, 10, 10),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    product.name,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: theme.textTheme.titleMedium,
                  ),
                  const SizedBox(height: 4),
                  PriceText(price: product.price, compareAt: product.compareAtPrice),
                  if (product.reviewCount > 0) ...[
                    const SizedBox(height: 4),
                    Row(
                      children: [
                        Icon(Icons.star_rounded, size: 14, color: cozy.warning),
                        const SizedBox(width: 2),
                        Text(
                          '${product.rating.toStringAsFixed(1)} (${product.reviewCount})',
                          style: theme.textTheme.bodySmall?.copyWith(
                            fontFeatures: const [FontFeature.tabularFigures()],
                          ),
                        ),
                      ],
                    ),
                  ],
                  if (footer != null) ...[
                    const SizedBox(height: 8),
                    footer!,
                  ],
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _DiscountBadge extends StatelessWidget {
  const _DiscountBadge({required this.text, required this.bg, required this.fg});
  final String text;
  final Color bg;
  final Color fg;

  @override
  Widget build(BuildContext context) => DecoratedBox(
        decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(6)),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 3),
          child: Text(
            text,
            style: Theme.of(context).textTheme.labelSmall?.copyWith(
                  color: fg,
                  fontSize: 11,
                  fontFeatures: const [FontFeature.tabularFigures()],
                ),
          ),
        ),
      );
}

/// Sliver grid of product tiles.
class ProductSliverGrid extends StatelessWidget {
  const ProductSliverGrid({super.key, required this.products});
  final List<ProductCard> products;

  @override
  Widget build(BuildContext context) => SliverPadding(
        padding: const EdgeInsets.symmetric(horizontal: 16),
        sliver: SliverGrid(
          gridDelegate: kProductGridDelegate,
          delegate: SliverChildBuilderDelegate(
            (context, i) => ProductTile(product: products[i]),
            childCount: products.length,
          ),
        ),
      );
}

/// Horizontally scrolling row of product tiles.
class ProductCarousel extends StatelessWidget {
  const ProductCarousel({super.key, required this.products});
  final List<ProductCard> products;

  @override
  Widget build(BuildContext context) => SizedBox(
        height: kCarouselHeight,
        child: ListView.separated(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.symmetric(horizontal: 16),
          itemCount: products.length,
          separatorBuilder: (_, _) => const SizedBox(width: 12),
          itemBuilder: (context, i) => SizedBox(width: kCarouselTileWidth, child: ProductTile(product: products[i])),
        ),
      );
}
