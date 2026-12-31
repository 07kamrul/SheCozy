import 'package:material_ui/material_ui.dart';

import 'package:shecozy_app/core/models.dart';

/// Bottom sheet editing size / colour / brand / price / stock filters built from
/// the facets of the current listing. Pops with the new [ProductQuery].
class FilterSheet extends StatefulWidget {
  const FilterSheet({super.key, required this.query, required this.facets});
  final ProductQuery query;
  final Facets facets;

  static Future<ProductQuery?> show(BuildContext context, ProductQuery query, Facets facets) =>
      showModalBottomSheet<ProductQuery>(
        context: context,
        isScrollControlled: true,
        showDragHandle: true,
        builder: (_) => FilterSheet(query: query, facets: facets),
      );

  @override
  State<FilterSheet> createState() => _FilterSheetState();
}

class _FilterSheetState extends State<FilterSheet> {
  late ProductQuery _draft = widget.query;
  late final _min = TextEditingController(text: widget.query.priceMin?.toString() ?? '');
  late final _max = TextEditingController(text: widget.query.priceMax?.toString() ?? '');

  @override
  void dispose() {
    _min.dispose();
    _max.dispose();
    super.dispose();
  }

  Set<String> _toggled(Set<String> set, String value) =>
      set.contains(value) ? (Set.of(set)..remove(value)) : {...set, value};

  void _apply() {
    final min = int.tryParse(_min.text.trim());
    final max = int.tryParse(_max.text.trim());
    Navigator.of(context).pop(_draft.copyWith(priceMin: () => min, priceMax: () => max));
  }

  Widget _chips(String title, List<FacetValue> values, Set<String> selected, ProductQuery Function(Set<String>) on) {
    if (values.isEmpty) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.only(top: 12, bottom: 4),
          child: Text(title, style: Theme.of(context).textTheme.titleSmall),
        ),
        Wrap(
          spacing: 8,
          runSpacing: 4,
          children: [
            for (final v in values)
              FilterChip(
                avatar: v.colorHex == null ? null : CircleAvatar(backgroundColor: _hex(v.colorHex)),
                label: Text(v.count > 0 ? '${v.label} (${v.count})' : v.label),
                selected: selected.contains(v.value),
                onSelected: (_) => setState(() => _draft = on(_toggled(selected, v.value))),
              ),
          ],
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final f = widget.facets;
    final priceHint = f.priceMin != null && f.priceMax != null ? '${taka(f.priceMin!)} – ${taka(f.priceMax!)}' : null;
    return SafeArea(
      child: Padding(
        padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text('Filters', style: Theme.of(context).textTheme.titleLarge),
              _chips('Size', f.sizes, _draft.sizes, (s) => _draft.copyWith(sizes: s)),
              _chips('Colour', f.colors, _draft.colors, (s) => _draft.copyWith(colors: s)),
              _chips('Brand', f.brands, _draft.brands, (s) => _draft.copyWith(brands: s)),
              Padding(
                padding: const EdgeInsets.only(top: 12, bottom: 4),
                child: Text(priceHint == null ? 'Price' : 'Price ($priceHint)',
                    style: Theme.of(context).textTheme.titleSmall),
              ),
              Row(
                children: [
                  Expanded(child: _priceField(_min, 'Min')),
                  const SizedBox(width: 12),
                  Expanded(child: _priceField(_max, 'Max')),
                ],
              ),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: const Text('In stock only'),
                value: _draft.inStock,
                onChanged: (v) => setState(() => _draft = _draft.copyWith(inStock: v)),
              ),
              const SizedBox(height: 8),
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton(
                      onPressed: () => Navigator.of(context).pop(widget.query.cleared()),
                      child: const Text('Clear all'),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(child: FilledButton(onPressed: _apply, child: const Text('Apply'))),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _priceField(TextEditingController c, String label) => TextField(
        controller: c,
        keyboardType: TextInputType.number,
        decoration: InputDecoration(labelText: label, prefixText: '৳', border: const OutlineInputBorder(), isDense: true),
      );
}

Color? _hex(String? hex) {
  final clean = (hex ?? '').replaceFirst('#', '');
  final full = clean.length == 3 ? clean.split('').map((c) => '$c$c').join() : clean;
  final value = int.tryParse(full, radix: 16);
  return value == null || full.length != 6 ? null : Color(0xFF000000 | value);
}

/// Sort picker sheet; pops with the chosen [SortKey].
Future<SortKey?> showSortSheet(BuildContext context, SortKey current) => showModalBottomSheet<SortKey>(
      context: context,
      showDragHandle: true,
      builder: (context) => SafeArea(
        child: RadioGroup<SortKey>(
          groupValue: current,
          onChanged: (v) => Navigator.of(context).pop(v),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              for (final s in SortKey.values) RadioListTile<SortKey>(value: s, title: Text(s.label)),
            ],
          ),
        ),
      ),
    );
