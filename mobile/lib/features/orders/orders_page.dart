import 'package:material_ui/material_ui.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import 'package:shecozy_app/core/models.dart';
import 'package:shecozy_app/core/widgets/common.dart';
import 'package:shecozy_app/data/catalog_repository.dart';
import 'package:shecozy_app/data/order_repository.dart';
import 'package:shecozy_app/features/auth/auth_bloc.dart';

/// Order history for the signed-in customer; guests are pointed to tracking.
class OrdersPage extends StatelessWidget {
  const OrdersPage({super.key});

  @override
  Widget build(BuildContext context) {
    final signedIn = context.watch<AuthBloc>().state.isSignedIn;
    return Scaffold(
      appBar: AppBar(
        title: const Text('My orders'),
        actions: [
          TextButton(onPressed: () => Navigator.of(context).pushNamed('/track'), child: const Text('Track')),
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
                return RefreshIndicator(
                  onRefresh: reload,
                  child: ListView.separated(
                    itemCount: page.items.length,
                    separatorBuilder: (_, _) => const Divider(height: 1),
                    itemBuilder: (context, i) {
                      final o = page.items[i];
                      return ListTile(
                        leading: SizedBox.square(dimension: 48, child: NetImage(o.firstImage)),
                        title: Text(o.code),
                        subtitle: Text('${shortDate(DateTime.tryParse(o.createdAt)?.toLocal())}'
                            '${o.itemCount > 0 ? ' · ${o.itemCount} items' : ''}'),
                        trailing: Text('${humanize(o.status)}\n${taka(o.grandTotal)}', textAlign: TextAlign.right),
                        onTap: () async {
                          await Navigator.of(context).pushNamed('/order/${o.code}');
                          await reload();
                        },
                      );
                    },
                  ),
                );
              },
            ),
    );
  }
}
