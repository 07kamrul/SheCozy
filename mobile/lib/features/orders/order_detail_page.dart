import 'package:material_ui/material_ui.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import 'package:shecozy_app/app/theme.dart';
import 'package:shecozy_app/core/api.dart';
import 'package:shecozy_app/core/models.dart';
import 'package:shecozy_app/core/widgets/common.dart';
import 'package:shecozy_app/core/widgets/shecozy_chrome.dart';
import 'package:shecozy_app/data/order_repository.dart';
import 'package:shecozy_app/features/orders/order_widgets.dart';

/// Signed-in order detail with timeline, cancel and return request.
class OrderDetailPage extends StatelessWidget {
  const OrderDetailPage({super.key, required this.code});
  final String code;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        leading: const SheCozyBackButton(),
        title: Text('Order $code'),
      ),
      body: AsyncLoader<OrderDetail>(
        load: () => context.read<OrderRepository>().myOrder(code),
        builder: (context, order, reload) => OrderDetailView(order: order, onChanged: reload),
      ),
    );
  }
}

/// Shared body for order detail and guest tracking. Actions show only when
/// [onChanged] is provided (signed-in owner).
class OrderDetailView extends StatelessWidget {
  const OrderDetailView({super.key, required this.order, this.onChanged});
  final OrderDetail order;
  final Future<void> Function()? onChanged;

  Future<void> _cancel(BuildContext context) async {
    final reason = await showDialog<String>(context: context, builder: (_) => const _CancelDialog());
    if (reason == null || !context.mounted) return;
    final messenger = ScaffoldMessenger.of(context);
    try {
      await context.read<OrderRepository>().cancel(order.code, reason);
      messenger.showSnackBar(const SnackBar(content: Text('Your order was cancelled')));
      await onChanged?.call();
    } on ApiException catch (e) {
      messenger.showSnackBar(SnackBar(content: Text(e.message)));
    }
  }

  Future<void> _requestReturn(BuildContext context) async {
    final request = await ReturnRequestSheet.show(context, order);
    if (request == null || !context.mounted) return;
    final messenger = ScaffoldMessenger.of(context);
    try {
      final code = await context.read<OrderRepository>().requestReturn(order.code, request);
      messenger.showSnackBar(SnackBar(content: Text('Request $code submitted. We will call you shortly.')));
      await onChanged?.call();
    } on ApiException catch (e) {
      messenger.showSnackBar(SnackBar(content: Text(e.message)));
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final canAct = onChanged != null;
    final tone = switch (order.status.toLowerCase()) {
      'delivered' => StatusPillTone.success,
      'cancelled' || 'returned' => StatusPillTone.neutral,
      _ => StatusPillTone.primary,
    };
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 24),
      children: [
        SheCozyCard(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      order.code,
                      style: SheCozyTheme.mono(context, fontSize: 16, weight: FontWeight.w600),
                    ),
                  ),
                  StatusPill(label: humanize(order.status), tone: tone),
                ],
              ),
              if (order.createdAt != null) ...[
                const SizedBox(height: 6),
                Text('Placed ${dateTime(order.createdAt)}', style: theme.textTheme.bodySmall),
              ],
              if (order.paymentMethod.isNotEmpty || order.paymentStatus.isNotEmpty) ...[
                const SizedBox(height: 4),
                Text(
                  'Payment: ${order.paymentMethod.toUpperCase()} · ${humanize(order.paymentStatus)}',
                  style: theme.textTheme.bodyMedium,
                ),
              ],
              if (order.address.isNotEmpty) ...[
                const SizedBox(height: 4),
                Text('Deliver to: ${order.address}', style: theme.textTheme.bodyMedium),
              ],
            ],
          ),
        ),
        const SizedBox(height: 12),
        SheCozyOrderStepper(status: order.status),
        const SizedBox(height: 12),
        SheCozyCard(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Order status', style: theme.textTheme.titleMedium),
              const SizedBox(height: 10),
              StatusTimeline(status: order.status, history: order.history),
              for (final s in order.shipments) ...[
                const Divider(height: 20),
                Row(
                  children: [
                    Icon(Icons.local_shipping_outlined, size: 18, color: theme.colorScheme.primary),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text('${s.courier} · ${humanize(s.status)}', style: theme.textTheme.titleMedium),
                          if (s.trackingCode != null)
                            Text('Tracking: ${s.trackingCode}', style: SheCozyTheme.mono(context)),
                        ],
                      ),
                    ),
                  ],
                ),
              ],
            ],
          ),
        ),
        const SizedBox(height: 12),
        OrderItemsCard(order: order),
        if (canAct && order.canCancel) ...[
          const SizedBox(height: 12),
          OutlinedButton.icon(
            onPressed: () => _cancel(context),
            icon: const Icon(Icons.cancel_outlined),
            label: const Text('Cancel order'),
          ),
        ],
        if (canAct && order.canRequestReturn) ...[
          const SizedBox(height: 12),
          OutlinedButton.icon(
            onPressed: () => _requestReturn(context),
            icon: const Icon(Icons.assignment_return_outlined),
            label: const Text('Return or exchange'),
          ),
        ],
      ],
    );
  }
}

class _CancelDialog extends StatefulWidget {
  const _CancelDialog();

  @override
  State<_CancelDialog> createState() => _CancelDialogState();
}

class _CancelDialogState extends State<_CancelDialog> {
  /// Backend minimum reason length.
  static const int _minReason = 3;
  final _reason = TextEditingController(text: 'Changed my mind');

  @override
  void dispose() {
    _reason.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
        title: const Text('Cancel this order?'),
        content: TextField(controller: _reason, decoration: const InputDecoration(labelText: 'Reason')),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context), child: const Text('Keep order')),
          FilledButton(
            onPressed: () {
              final reason = _reason.text.trim();
              if (reason.length >= _minReason) Navigator.pop(context, reason);
            },
            child: const Text('Cancel order'),
          ),
        ],
      );
}
