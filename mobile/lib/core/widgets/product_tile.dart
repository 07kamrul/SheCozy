import 'package:material_ui/material_ui.dart';

import 'package:shecozy_app/app/theme.dart';
import 'package:shecozy_app/core/models.dart';
import 'package:shecozy_app/core/widgets/common.dart';
import 'package:shecozy_app/features/account/wishlist_actions.dart';

const SliverGridDelegate kProductGridDelegate = SliverGridDelegateWithMaxCrossAxisExtent(
  maxCrossAxisExtent: 220,
  mainAxisSpacing: 14,
  crossAxisSpacing: 14,
  childAspectRatio: 0.59,
);

const double kCarouselTileWidth = 162;
const double kCarouselHeight = 282;

/// Editorial Luxury product card: 18px radius, subtle ambient shadow, 4:5 portrait image,
/// frosted discount pill, circular wishlist heart, BDT price & champagne star rating.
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
    return DecoratedBox(
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(18),
        boxShadow: [
          BoxShadow(
            color: cozy.ambientShadow,
            blurRadius: 16,
            offset: const Offset(0, 6),
          ),
        ],
      ),
      child: Material(
        color: cs.surfaceContainerLowest,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(18),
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
                    DecoratedBox(
                      decoration: BoxDecoration(color: cs.surfaceContainerLow),
                      child: NetImage(product.imageUrl),
                    ),
                    if (product.discountPercent > 0)
                      Positioned(
                        left: 10,
                        top: 10,
                        child: _DiscountBadge(
                          text: '-${product.discountPercent}%',
                          bg: cs.primary,
                          fg: cs.onPrimary,
                        ),
                      ),
                    if (!product.inStock)
                      Positioned(
                        left: 10,
                        bottom: 10,
                        child: _DiscountBadge(
                          text: 'Sold out',
                          bg: cs.inverseSurface.withValues(alpha: 0.88),
                          fg: cs.onInverseSurface,
                        ),
                      ),
                    Positioned(
                      right: 8,
                      top: 8,
                      child: DecoratedBox(
                        decoration: BoxDecoration(
                          color: cs.surfaceContainerLowest.withValues(alpha: 0.92),
                          shape: BoxShape.circle,
                          border: Border.all(color: cs.outlineVariant.withValues(alpha: 0.45)),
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
                padding: const EdgeInsets.fromLTRB(12, 10, 12, 12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      product.name,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.titleMedium,
                    ),
                    const SizedBox(height: 6),
                    PriceText(price: product.price, compareAt: product.compareAtPrice),
                    if (product.reviewCount > 0) ...[
                      const SizedBox(height: 4),
                      Row(
                        children: [
                          Icon(Icons.star_rounded, size: 14, color: cozy.champagne),
                          const SizedBox(width: 3),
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
        decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(999)),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
          child: Text(
            text,
            style: Theme.of(context).textTheme.labelSmall?.copyWith(
                  color: fg,
                  fontSize: 10.5,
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
