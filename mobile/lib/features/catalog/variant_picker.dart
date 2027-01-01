import 'package:material_ui/material_ui.dart';

import 'package:shecozy_app/core/models.dart';

/// Attribute-based variant selection (size, colour...). Falls back to plain
/// variant-label chips when the product has no attributes.
class VariantPicker extends StatelessWidget {
  const VariantPicker({
    super.key,
    required this.product,
    required this.selection,
    required this.onSelectValue,
    required this.selectedVariantId,
    required this.onSelectVariant,
    this.onSizeChart,
  });
  final ProductDetail product;

  /// attribute id → value id
  final Map<int, int> selection;
  final void Function(int attributeId, int valueId) onSelectValue;
  final int? selectedVariantId;
  final ValueChanged<int> onSelectVariant;
  final VoidCallback? onSizeChart;

  @override
  Widget build(BuildContext context) {
    if (product.attributes.isEmpty) {
      if (product.variants.length < 2) return const SizedBox.shrink();
      return _group(context, 'Options', [
        for (final v in product.variants)
          ChoiceChip(
            label: Text(v.label.isEmpty ? 'Default' : v.label),
            selected: selectedVariantId == v.id,
            onSelected: v.inStock ? (_) => onSelectVariant(v.id) : null,
          ),
      ]);
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        for (final attr in product.attributes)
          _group(
            context,
            attr.name,
            [
              for (final value in attr.values)
                ChoiceChip(
                  avatar: value.colorHex == null ? null : CircleAvatar(backgroundColor: _parseHex(value.colorHex)),
                  // Sold-out values stay selectable so shoppers can ask to be notified.
                  label: Text(
                    value.label,
                    style: isValueAvailable(product, value.id)
                        ? null
                        : TextStyle(
                            decoration: TextDecoration.lineThrough,
                            color: Theme.of(context).colorScheme.onSurfaceVariant,
                          ),
                  ),
                  selected: selection[attr.id] == value.id,
                  onSelected: (_) => onSelectValue(attr.id, value.id),
                ),
            ],
            trailing: attr.code == 'size' && onSizeChart != null
                ? TextButton.icon(
                    onPressed: onSizeChart,
                    icon: const Icon(Icons.straighten, size: 18),
                    label: const Text('Size chart'),
                  )
                : null,
          ),
      ],
    );
  }

  Widget _group(BuildContext context, String title, List<Widget> chips, {Widget? trailing}) => Padding(
        padding: const EdgeInsets.only(top: 12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(children: [Expanded(child: Text(title, style: Theme.of(context).textTheme.titleSmall)), ?trailing]),
            const SizedBox(height: 4),
            Wrap(spacing: 8, runSpacing: 4, children: chips),
          ],
        ),
      );
}

Color? _parseHex(String? hex) {
  final clean = (hex ?? '').replaceFirst('#', '');
  final value = clean.length == 6 ? int.tryParse(clean, radix: 16) : null;
  return value == null ? null : Color(0xFF000000 | value);
}

/// Default selection: the first in-stock variant, else the first variant (so a
/// sold-out product can still offer notify-me).
Map<int, int> initialSelection(ProductDetail product) {
  final first = product.variants.where((v) => v.inStock).firstOrNull ?? product.variants.firstOrNull;
  if (first == null) return const {};
  return {
    for (final attr in product.attributes)
      for (final value in attr.values)
        if (first.valueIds.contains(value.id)) attr.id: value.id,
  };
}
