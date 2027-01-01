import 'package:material_ui/material_ui.dart';

import 'package:shecozy_app/core/models.dart';
import 'package:shecozy_app/core/widgets/common.dart';

/// Order progress: the happy-path steps with reached ones highlighted, followed
/// by the raw status history (including cancellations / failures).
class StatusTimeline extends StatelessWidget {
  const StatusTimeline({super.key, required this.status, required this.history});
  final String status;
  final List<StatusEvent> history;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final reachedIndex = kOrderFlow.indexOf(status);
    final offFlow = reachedIndex < 0;
    final reachedAt = {for (final e in history) e.toStatus: e.createdAt};
    final steps = offFlow ? [...kOrderFlow.where(reachedAt.containsKey), status] : kOrderFlow;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (var i = 0; i < steps.length; i++)
          _Step(
            label: humanize(steps[i]),
            time: dateTime(reachedAt[steps[i]]),
            isDone: offFlow || i <= reachedIndex,
            isCurrent: steps[i] == status,
            isLast: i == steps.length - 1,
            color: offFlow && steps[i] == status ? scheme.error : scheme.primary,
          ),
        for (final e in history.where((e) => e.note != null && e.note!.isNotEmpty))
          Padding(
            padding: const EdgeInsets.only(left: 32, top: 4),
            child: Text('${humanize(e.toStatus)}: ${e.note}', style: Theme.of(context).textTheme.bodySmall),
          ),
      ],
    );
  }
}

class _Step extends StatelessWidget {
  const _Step({
    required this.label,
    required this.time,
    required this.isDone,
    required this.isCurrent,
    required this.isLast,
    required this.color,
  });
  final String label;
  final String time;
  final bool isDone;
  final bool isCurrent;
  final bool isLast;
  final Color color;

  @override
  Widget build(BuildContext context) {
    final muted = Theme.of(context).colorScheme.outlineVariant;
    return IntrinsicHeight(
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          SizedBox(
            width: 24,
            child: Column(
              children: [
                Icon(isDone ? Icons.check_circle : Icons.radio_button_unchecked, size: 20, color: isDone ? color : muted),
                if (!isLast) Expanded(child: VerticalDivider(width: 2, thickness: 2, color: isDone ? color : muted)),
              ],
            ),
          ),
          const SizedBox(width: 8),
          Expanded(
            child: Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(label, style: TextStyle(fontWeight: isCurrent ? FontWeight.bold : FontWeight.normal)),
                  if (time.isNotEmpty) Text(time, style: Theme.of(context).textTheme.bodySmall),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// Line items + totals.
class OrderItemsCard extends StatelessWidget {
  const OrderItemsCard({super.key, required this.order});
  final OrderDetail order;

  @override
  Widget build(BuildContext context) {
    Widget row(String label, String value, {bool bold = false}) => Padding(
          padding: const EdgeInsets.symmetric(vertical: 2),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(label),
              Text(value, style: bold ? const TextStyle(fontWeight: FontWeight.bold) : null),
            ],
          ),
        );
    final hasDiscount = (double.tryParse(order.discountTotal) ?? 0) > 0;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            for (final item in order.items)
              ListTile(
                contentPadding: EdgeInsets.zero,
                leading: SizedBox.square(dimension: 48, child: NetImage(item.imageUrl)),
                title: Text(item.productName),
                subtitle: Text('${item.variantLabel}  ·  ${taka(item.unitPrice)} × ${item.qty}'),
                trailing: Text(taka(item.lineTotal)),
                onTap: item.productSlug.isEmpty
                    ? null
                    : () => Navigator.of(context).pushNamed('/product/${item.productSlug}'),
              ),
            const Divider(),
            if (order.items.isNotEmpty) ...[
              row('Subtotal', taka(order.subtotal)),
              if (hasDiscount) row('Discount', '-${taka(order.discountTotal)}'),
              row('Delivery', taka(order.shippingFee)),
            ],
            row('Total', taka(order.grandTotal), bold: true),
          ],
        ),
      ),
    );
  }
}

/// Collects a return / exchange request for a delivered order.
class ReturnRequestSheet extends StatefulWidget {
  const ReturnRequestSheet({super.key, required this.order});
  final OrderDetail order;

  static Future<ReturnRequest?> show(BuildContext context, OrderDetail order) => showModalBottomSheet<ReturnRequest>(
        context: context,
        isScrollControlled: true,
        showDragHandle: true,
        builder: (_) => ReturnRequestSheet(order: order),
      );

  @override
  State<ReturnRequestSheet> createState() => _ReturnRequestSheetState();
}

class _ReturnRequestSheetState extends State<ReturnRequestSheet> {
  ReturnType _type = ReturnType.returnItem;
  ReturnReason _reason = ReturnReason.wrongSize;
  Set<int> _items = const {};
  final _note = TextEditingController();

  static const Map<ReturnReason, String> _reasonLabels = {
    ReturnReason.wrongSize: 'Wrong size',
    ReturnReason.damaged: 'Damaged',
    ReturnReason.wrongItem: 'Wrong item',
    ReturnReason.other: 'Other',
  };

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final lines = {for (final i in widget.order.items.where((i) => _items.contains(i.id))) i.id: i.qty};
    return SafeArea(
      child: Padding(
        padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text('Return or exchange', style: Theme.of(context).textTheme.titleLarge),
              const SizedBox(height: 8),
              SegmentedButton<ReturnType>(
                segments: const [
                  ButtonSegment(value: ReturnType.returnItem, label: Text('Return')),
                  ButtonSegment(value: ReturnType.exchange, label: Text('Exchange')),
                ],
                selected: {_type},
                onSelectionChanged: (s) => setState(() => _type = s.first),
              ),
              const SizedBox(height: 8),
              for (final item in widget.order.items)
                CheckboxListTile(
                  contentPadding: EdgeInsets.zero,
                  value: _items.contains(item.id),
                  title: Text(item.productName),
                  subtitle: Text('${item.variantLabel} × ${item.qty}'),
                  onChanged: (v) => setState(
                    () => _items = v == true ? {..._items, item.id} : (Set.of(_items)..remove(item.id)),
                  ),
                ),
              DropdownButtonFormField<ReturnReason>(
                initialValue: _reason,
                decoration: const InputDecoration(labelText: 'Reason'),
                items: [
                  for (final e in _reasonLabels.entries) DropdownMenuItem(value: e.key, child: Text(e.value)),
                ],
                onChanged: (v) => setState(() => _reason = v ?? _reason),
              ),
              TextField(
                controller: _note,
                maxLines: 3,
                minLines: 1,
                decoration: const InputDecoration(labelText: 'Details (optional)'),
              ),
              const SizedBox(height: 16),
              FilledButton(
                onPressed: lines.isEmpty
                    ? null
                    : () => Navigator.of(context).pop(
                          ReturnRequest(type: _type, reason: _reason, lines: lines, description: _note.text.trim()),
                        ),
                child: const Text('Submit request'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
