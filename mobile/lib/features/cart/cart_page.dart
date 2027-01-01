import 'package:material_ui/material_ui.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import 'package:shecozy_app/app/theme.dart';
import 'package:shecozy_app/core/models.dart';
import 'package:shecozy_app/core/widgets/common.dart';
import 'package:shecozy_app/core/widgets/shecozy_chrome.dart';
import 'package:shecozy_app/features/cart/cart_bloc.dart';
import 'package:shecozy_app/features/catalog/product_list_page.dart';

/// Cart page: Stitch editorial cart with discreet banner, thumbnail cards,
/// order summary card, and dedicated empty state.
class CartPage extends StatelessWidget {
  const CartPage({super.key});

  @override
  Widget build(BuildContext context) {
    final cart = context.watch<CartBloc>();
    final lines = cart.state.lines;
    final count = cart.state.itemCount;
    final cs = Theme.of(context).colorScheme;
    final theme = Theme.of(context);
    final subtotal = cart.state.subtotal;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Cart'),
        actions: [
          if (count > 0)
            Padding(
              padding: const EdgeInsets.only(right: 16),
              child: Center(
                child: Text(
                  '$count ${count == 1 ? 'item' : 'items'}',
                  style: theme.textTheme.labelMedium?.copyWith(
                    fontFeatures: const [FontFeature.tabularFigures()],
                  ),
                ),
              ),
            ),
        ],
      ),
      body: lines.isEmpty
          ? const _EmptyCart()
          : ListView(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 24),
              children: [
                const DiscreetTrustBanner(
                  text: 'Packed discreetly in a plain box · Pay via Cash on Delivery',
                ),
                const SizedBox(height: 14),
                for (final line in lines) ...[
                  _CartLineCard(line: line),
                  const SizedBox(height: 12),
                ],
                const SizedBox(height: 4),
                SheCozyCard(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Row(
                        children: [
                          Expanded(child: Text('Delivery', style: theme.textTheme.bodySmall)),
                          Text('Worked out at checkout', style: theme.textTheme.bodySmall),
                        ],
                      ),
                      const Padding(padding: EdgeInsets.symmetric(vertical: 12), child: Divider()),
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Text('Subtotal', style: theme.textTheme.titleMedium),
                          Text(
                            taka(subtotal.toStringAsFixed(2)),
                            style: theme.textTheme.headlineMedium?.copyWith(
                              color: cs.primary,
                              fontFeatures: const [FontFeature.tabularFigures()],
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 16),
                      FilledButton(
                        onPressed: () => Navigator.of(context).pushNamed('/checkout'),
                        child: const Text('Checkout (COD)'),
                      ),
                    ],
                  ),
                ),
              ],
            ),
    );
  }
}

class _CartLineCard extends StatelessWidget {
  const _CartLineCard({required this.line});
  final CartLine line;

  @override
  Widget build(BuildContext context) {
    final cart = context.read<CartBloc>();
    final cs = Theme.of(context).colorScheme;
    final theme = Theme.of(context);
    return SheCozyCard(
      padding: const EdgeInsets.all(12),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          ClipRRect(
            borderRadius: BorderRadius.circular(12),
            child: SizedBox.square(
              dimension: 80,
              child: NetImage(line.imageUrl),
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(
                      child: Text(
                        line.title,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: theme.textTheme.titleMedium,
                      ),
                    ),
                    IconButton(
                      visualDensity: VisualDensity.compact,
                      tooltip: 'Remove',
                      icon: Icon(Icons.delete_outline, size: 20, color: cs.onSurfaceVariant),
                      onPressed: () => cart.add(CartLineRemoved(line.variantId)),
                    ),
                  ],
                ),
                if (line.variantLabel != null && line.variantLabel!.isNotEmpty)
                  Text(line.variantLabel!, style: theme.textTheme.bodySmall),
                const SizedBox(height: 8),
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Flexible(
                      child: Text(
                        '${taka(line.price)} × ${line.qty}',
                        style: theme.textTheme.titleMedium?.copyWith(
                          color: cs.primary,
                          fontFeatures: const [FontFeature.tabularFigures()],
                        ),
                      ),
                    ),
                    Container(
                      decoration: BoxDecoration(
                        color: cs.surfaceContainerLow,
                        borderRadius: BorderRadius.circular(999),
                        border: Border.all(color: context.cozy.cardBorder),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          IconButton(
                            tooltip: 'One less',
                            constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
                            padding: EdgeInsets.zero,
                            icon: const Icon(Icons.remove, size: 16),
                            onPressed: line.qty <= 1
                                ? null
                                : () => cart.add(CartQtyChanged(line.variantId, line.qty - 1)),
                          ),
                          Padding(
                            padding: const EdgeInsets.symmetric(horizontal: 6),
                            child: Text(
                              '${line.qty}',
                              style: theme.textTheme.labelMedium?.copyWith(
                                fontFeatures: const [FontFeature.tabularFigures()],
                              ),
                            ),
                          ),
                          IconButton(
                            tooltip: 'One more',
                            constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
                            padding: EdgeInsets.zero,
                            icon: const Icon(Icons.add, size: 16),
                            onPressed: line.qty >= CartBloc.maxQty
                                ? null
                                : () => cart.add(CartQtyChanged(line.variantId, line.qty + 1)),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _EmptyCart extends StatelessWidget {
  const _EmptyCart();

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final theme = Theme.of(context);
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 64,
              height: 64,
              decoration: BoxDecoration(color: cs.surfaceContainerLow, shape: BoxShape.circle),
              child: Icon(Icons.shopping_bag_outlined, size: 30, color: cs.primary),
            ),
            const SizedBox(height: 16),
            Text('Your cart is empty', style: theme.textTheme.headlineMedium),
            const SizedBox(height: 8),
            Text(
              'Explore comfortable essentials delivered discreetly in plain packaging with Cash on Delivery.',
              textAlign: TextAlign.center,
              style: theme.textTheme.bodyMedium?.copyWith(color: cs.onSurfaceVariant),
            ),
            const SizedBox(height: 24),
            SizedBox(
              width: double.infinity,
              child: FilledButton(
                onPressed: () => Navigator.of(context).pushNamed(
                  '/products',
                  arguments: const ProductListArgs(
                    title: 'Best sellers',
                    query: ProductQuery(sort: SortKey.bestSelling),
                  ),
                ),
                child: const Text('Browse best sellers'),
              ),
            ),
            const SizedBox(height: 10),
            SizedBox(
              width: double.infinity,
              child: OutlinedButton(
                onPressed: () => Navigator.of(context).pushNamed('/wishlist'),
                child: const Text('View saved wishlist'),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
