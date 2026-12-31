import 'package:material_ui/material_ui.dart';

import 'package:shecozy_app/core/models.dart';
import 'package:shecozy_app/core/widgets/common.dart';
import 'package:shecozy_app/features/account/wishlist_actions.dart';

const SliverGridDelegate kProductGridDelegate = SliverGridDelegateWithMaxCrossAxisExtent(
  maxCrossAxisExtent: 220,
  mainAxisSpacing: 12,
  crossAxisSpacing: 12,
  childAspectRatio: 0.62,
);

const double kCarouselTileWidth = 150;
const double kCarouselHeight = 260;

/// Product card with image, discount badge, price and wishlist heart.
class ProductTile extends StatelessWidget {
  const ProductTile({super.key, required this.product});
  final ProductCard product;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Card(
      clipBehavior: Clip.antiAlias,
      margin: EdgeInsets.zero,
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
                      left: 6,
                      top: 6,
                      child: _Badge(text: '-${product.discountPercent}%', color: theme.colorScheme.primary),
                    ),
                  if (!product.inStock)
                    const Positioned(left: 6, bottom: 6, child: _Badge(text: 'Sold out', color: Colors.black54)),
                  Positioned(right: 0, top: 0, child: WishlistButton(product: product, compact: true)),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.all(8),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(product.name, maxLines: 2, overflow: TextOverflow.ellipsis, style: theme.textTheme.labelLarge),
                  const SizedBox(height: 4),
                  PriceText(price: product.price, compareAt: product.compareAtPrice),
                  if (product.reviewCount > 0)
                    Row(
                      children: [
                        const Icon(Icons.star, size: 14, color: Colors.amber),
                        Text(' ${product.rating.toStringAsFixed(1)} (${product.reviewCount})',
                            style: theme.textTheme.bodySmall),
                      ],
                    ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _Badge extends StatelessWidget {
  const _Badge({required this.text, required this.color});
  final String text;
  final Color color;

  @override
  Widget build(BuildContext context) => DecoratedBox(
        decoration: BoxDecoration(color: color, borderRadius: BorderRadius.circular(4)),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
          child: Text(text, style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.bold)),
        ),
      );
}

/// Sliver grid of product tiles.
class ProductSliverGrid extends StatelessWidget {
  const ProductSliverGrid({super.key, required this.products});
  final List<ProductCard> products;

  @override
  Widget build(BuildContext context) => SliverPadding(
        padding: const EdgeInsets.symmetric(horizontal: 12),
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
          padding: const EdgeInsets.symmetric(horizontal: 12),
          itemCount: products.length,
          separatorBuilder: (_, _) => const SizedBox(width: 10),
          itemBuilder: (context, i) => SizedBox(width: kCarouselTileWidth, child: ProductTile(product: products[i])),
        ),
      );
}
