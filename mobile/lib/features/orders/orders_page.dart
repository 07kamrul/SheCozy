import 'package:material_ui/material_ui.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import 'package:shecozy_app/app/theme.dart';
import 'package:shecozy_app/core/models.dart';
import 'package:shecozy_app/core/widgets/common.dart';
import 'package:shecozy_app/core/widgets/shecozy_chrome.dart';
import 'package:shecozy_app/data/catalog_repository.dart';
import 'package:shecozy_app/data/order_repository.dart';
import 'package:shecozy_app/features/auth/auth_bloc.dart';

enum _OrderFilter { all, active, delivered }

StatusPillTone _statusTone(String status) {
  final s = status.toLowerCase();
  if (s == 'delivered') return StatusPillTone.success;
  if (s == 'cancelled' || s == 'returned') return StatusPillTone.neutral;
  return StatusPillTone.primary;
}

bool _isActiveOrder(String status) {
  final s = status.toLowerCase();
  return s != 'delivered' && s != 'cancelled' && s != 'returned';
}

/// Order history for the signed-in customer with Stitch status filters and cards.
class OrdersPage extends StatefulWidget {
  const OrdersPage({super.key});

  @override
  State<OrdersPage> createState() => _OrdersPageState();
}

class _OrdersPageState extends State<OrdersPage> {
  _OrderFilter _filter = _OrderFilter.all;

  @override
  Widget build(BuildContext context) {
    final signedIn = context.watch<AuthBloc>().state.isSignedIn;
    return Scaffold(
      appBar: AppBar(
        leading: const SheCozyBackButton(),
        title: const Text('My orders'),
        actions: [
          Padding(
            padding: const EdgeInsets.only(right: 12),
            child: OutlinedButton.icon(
              style: OutlinedButton.styleFrom(
                minimumSize: const Size(0, 36),
                padding: const EdgeInsets.symmetric(horizontal: 12),
              ),
              onPressed: () => Navigator.of(context).pushNamed('/track'),
              icon: const Icon(Icons.local_shipping_outlined, size: 16),
              label: const Text('Track'),
            ),
          ),
        ],
      ),
      body: !signedIn
          ? EmptyView(
              message: 'Sign in to see your orders, or track an order with its code.',
              icon: Icons.receipt_long_outlined,
              action: FilledButton(
                onPressed: () => Navigator.of(context).pushNamed('/login'),
                child: const Text('Sign in'),
              ),
            )
          : AsyncLoader<PagedList<OrderSummary>>(
              load: () => context.read<OrderRepository>().myOrders(),
              builder: (context, page, reload) {
                if (page.items.isEmpty) {
                  return const EmptyView(message: 'No orders yet.', icon: Icons.receipt_long_outlined);
                }
                final filtered = switch (_filter) {
                  _OrderFilter.all => page.items,
                  _OrderFilter.active => page.items.where((o) => _isActiveOrder(o.status)).toList(),
                  _OrderFilter.delivered =>
                    page.items.where((o) => o.status.toLowerCase() == 'delivered').toList(),
                };
                return RefreshIndicator(
                  onRefresh: reload,
                  child: ListView(
                    physics: const AlwaysScrollableScrollPhysics(),
                    padding: const EdgeInsets.only(top: 12, bottom: 24),
                    children: [
                      FilterChipStrip<_OrderFilter>(
                        items: _OrderFilter.values,
                        selected: _filter,
                        labelOf: (f) => switch (f) {
                          _OrderFilter.all => 'All (${page.items.length})',
                          _OrderFilter.active => 'Active',
                          _OrderFilter.delivered => 'Delivered',
                        },
                        onSelected: (f) => setState(() => _filter = f),
                      ),
                      const SizedBox(height: 12),
                      if (filtered.isEmpty)
                        const Padding(
                          padding: EdgeInsets.all(32),
                          child: EmptyView(message: 'No orders in this filter.', icon: Icons.receipt_long_outlined),
                        )
                      else
                        for (final o in filtered)
                          Padding(
                            padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
                            child: _OrderCard(
                              order: o,
                              onTap: () async {
                                await Navigator.of(context).pushNamed('/order/${o.code}');
                                await reload();
                              },
                            ),
                          ),
                    ],
                  ),
                );
              },
            ),
    );
  }
}

class _OrderCard extends StatelessWidget {
  const _OrderCard({required this.order, required this.onTap});
  final OrderSummary order;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final active = _isActiveOrder(order.status);
    final meta = [
      shortDate(DateTime.tryParse(order.createdAt)?.toLocal()),
      if (order.itemCount > 0) '${order.itemCount} ${order.itemCount == 1 ? 'item' : 'items'}',
    ].where((s) => s.isNotEmpty).join(' · ');

    return SheCozyCard(
      highlighted: active,
      padding: const EdgeInsets.all(14),
      onTap: onTap,
      child: Row(
        children: [
          ClipRRect(
            borderRadius: BorderRadius.circular(12),
            child: SizedBox.square(dimension: 52, child: NetImage(order.firstImage)),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        order.code,
                        style: SheCozyTheme.mono(context, fontSize: 13, weight: FontWeight.w600),
                      ),
                    ),
                    StatusPill(label: humanize(order.status), tone: _statusTone(order.status)),
                  ],
                ),
                const SizedBox(height: 6),
                Row(
                  children: [
                    Expanded(child: Text(meta, style: theme.textTheme.bodySmall)),
                    Text(
                      taka(order.grandTotal),
                      style: theme.textTheme.titleMedium?.copyWith(
                        color: theme.colorScheme.primary,
                        fontFeatures: const [FontFeature.tabularFigures()],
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
