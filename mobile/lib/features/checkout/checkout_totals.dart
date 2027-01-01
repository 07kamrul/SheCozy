import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:material_ui/material_ui.dart';

import 'package:shecozy_app/core/load_status.dart';
import 'package:shecozy_app/core/models.dart';
import 'package:shecozy_app/core/widgets/shecozy_chrome.dart';
import 'package:shecozy_app/features/cart/cart_bloc.dart';
import 'package:shecozy_app/features/checkout/quote_cubit.dart';

/// Top of the checkout: how many items, and the total once the server worked it out.
class CheckoutHeaderCard extends StatelessWidget {
  const CheckoutHeaderCard({super.key});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final cart = context.watch<CartBloc>().state;
    final quote = context.watch<QuoteCubit>().state.quote;
    return SheCozyCard(
      color: theme.colorScheme.surfaceContainerLow,
      padding: const EdgeInsets.all(14),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  '${cart.itemCount} ${cart.itemCount == 1 ? 'item' : 'items'} in your bag',
                  style: theme.textTheme.titleMedium,
                  overflow: TextOverflow.ellipsis,
                ),
                const SizedBox(height: 2),
                Text(
                  quote == null ? 'Plus delivery, once you choose your area' : 'Total with plain-box delivery',
                  style: theme.textTheme.bodySmall,
                ),
              ],
            ),
          ),
          const SizedBox(width: 12),
          Text(
            taka(quote?.grandTotal ?? cart.subtotal.toStringAsFixed(2)),
            style: theme.textTheme.headlineMedium?.copyWith(
              color: theme.colorScheme.primary,
              fontFeatures: const [FontFeature.tabularFigures()],
            ),
          ),
        ],
      ),
    );
  }
}

/// How the total is made up, or why it is not known.
class CheckoutBreakdown extends StatelessWidget {
  const CheckoutBreakdown({super.key, required this.onRetry});
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    final state = context.watch<QuoteCubit>().state;
    final quote = state.quote;
    return SheCozyCard(
      child: switch (state.status) {
        LoadStatus.initial => const Text('Choose your area to see the delivery charge and the total.'),
        LoadStatus.loading => const LinearProgressIndicator(),
        LoadStatus.failure => _failure(context, state.error),
        LoadStatus.success => quote == null ? const SizedBox.shrink() : _rows(context, quote),
      },
    );
  }

  Widget _failure(BuildContext context, String? error) => Row(
        children: [
          Expanded(child: Text('We could not work out the delivery charge. ${error ?? ''}'.trim())),
          TextButton(onPressed: onRetry, child: const Text('Try again')),
        ],
      );

  Widget _rows(BuildContext context, CheckoutQuote quote) {
    final theme = Theme.of(context);
    final couponError = quote.couponError;
    Widget row(String label, String value, {TextStyle? style}) => Padding(
          padding: const EdgeInsets.symmetric(vertical: 3),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [Expanded(child: Text(label, style: style)), Text(value, style: style)],
          ),
        );
    final isFree = (num.tryParse(quote.shippingFee) ?? 0) == 0;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        row('Subtotal', taka(quote.subtotal)),
        if (quote.hasDiscount) row('Discount', '−${taka(quote.discountTotal)}'),
        row('Delivery', isFree ? 'Free' : taka(quote.shippingFee)),
        const Padding(padding: EdgeInsets.symmetric(vertical: 8), child: Divider()),
        row('To pay on delivery', taka(quote.grandTotal), style: theme.textTheme.titleMedium),
        if (couponError != null) Text(couponError, style: TextStyle(color: theme.colorScheme.error)),
      ],
    );
  }
}
