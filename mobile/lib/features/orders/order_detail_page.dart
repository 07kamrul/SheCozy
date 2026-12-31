import 'package:material_ui/material_ui.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import 'package:shecozy_app/core/api.dart';
import 'package:shecozy_app/core/models.dart';
import 'package:shecozy_app/core/widgets/common.dart';
import 'package:shecozy_app/data/order_repository.dart';
import 'package:shecozy_app/features/orders/order_widgets.dart';

/// Signed-in order detail with timeline, cancel and return request.
class OrderDetailPage extends StatelessWidget {
  const OrderDetailPage({super.key, required this.code});
  final String code;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text('Order $code')),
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
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Row(
          children: [
            Expanded(child: Text(order.code, style: theme.textTheme.titleLarge)),
            Chip(label: Text(humanize(order.status))),
          ],
        ),
        if (order.createdAt != null) Text('Placed ${dateTime(order.createdAt)}'),
        if (order.paymentMethod.isNotEmpty || order.paymentStatus.isNotEmpty)
          Text('Payment: ${order.paymentMethod.toUpperCase()} · ${humanize(order.paymentStatus)}'),
        if (order.address.isNotEmpty) Text('Deliver to: ${order.address}'),
        const SizedBox(height: 16),
        Text('Status', style: theme.textTheme.titleMedium),
        const SizedBox(height: 8),
        StatusTimeline(status: order.status, history: order.history),
        for (final s in order.shipments)
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: const Icon(Icons.local_shipping_outlined),
            title: Text('${s.courier} · ${humanize(s.status)}'),
            subtitle: s.trackingCode == null ? null : Text('Tracking: ${s.trackingCode}'),
          ),
        const SizedBox(height: 8),
        OrderItemsCard(order: order),
        if (canAct && order.canCancel)
          OutlinedButton.icon(
            onPressed: () => _cancel(context),
            icon: const Icon(Icons.cancel_outlined),
            label: const Text('Cancel order'),
          ),
        if (canAct && order.canRequestReturn)
          OutlinedButton.icon(
            onPressed: () => _requestReturn(context),
            icon: const Icon(Icons.assignment_return_outlined),
            label: const Text('Return or exchange'),
          ),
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
