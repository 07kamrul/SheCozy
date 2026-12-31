import 'package:material_ui/material_ui.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import 'package:shecozy_app/core/api.dart';
import 'package:shecozy_app/core/models.dart';
import 'package:shecozy_app/data/account_repository.dart';

/// Cascading division → district → area dropdowns. Reports the chosen area
/// (or null while incomplete) via [onAreaChanged].
class LocationPicker extends StatefulWidget {
  const LocationPicker({super.key, required this.onAreaChanged, this.areaHint});
  final ValueChanged<Place?> onAreaChanged;

  /// Shown when editing an existing address whose area is kept unless re-picked.
  final String? areaHint;

  @override
  State<LocationPicker> createState() => _LocationPickerState();
}

class _LocationPickerState extends State<LocationPicker> {
  List<Place> _divisions = const [];
  List<Place> _districts = const [];
  List<Place> _areas = const [];
  int? _division;
  int? _district;
  int? _area;
  bool _loading = false;
  String? _error;

  AccountRepository get _repo => context.read<AccountRepository>();

  @override
  void initState() {
    super.initState();
    _run(() async => _divisions = await _repo.divisions());
  }

  Future<void> _run(Future<void> Function() task) async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      await task();
    } on ApiException catch (e) {
      _error = e.message;
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _pickDivision(int? id) {
    setState(() {
      _division = id;
      _district = null;
      _area = null;
      _districts = const [];
      _areas = const [];
    });
    widget.onAreaChanged(null);
    if (id != null) _run(() async => _districts = await _repo.districts(id));
  }

  void _pickDistrict(int? id) {
    setState(() {
      _district = id;
      _area = null;
      _areas = const [];
    });
    widget.onAreaChanged(null);
    if (id != null) _run(() async => _areas = await _repo.areas(id));
  }

  void _pickArea(int? id) {
    setState(() => _area = id);
    widget.onAreaChanged(_areas.where((a) => a.id == id).firstOrNull);
  }

  Widget _dropdown(String label, List<Place> items, int? value, ValueChanged<int?> onChanged) =>
      DropdownButtonFormField<int>(
        key: ValueKey('$label-${items.length}'),
        initialValue: value,
        isExpanded: true,
        decoration: InputDecoration(labelText: label),
        items: [for (final p in items) DropdownMenuItem(value: p.id, child: Text(p.name))],
        onChanged: items.isEmpty ? null : onChanged,
      );

  @override
  Widget build(BuildContext context) {
    final error = _error;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (widget.areaHint != null && _area == null)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Text('Current area: ${widget.areaHint}. Choose below to change it.',
                style: Theme.of(context).textTheme.bodySmall),
          ),
        _dropdown('Division', _divisions, _division, _pickDivision),
        _dropdown('District', _districts, _district, _pickDistrict),
        _dropdown('Area', _areas, _area, _pickArea),
        if (_loading) const LinearProgressIndicator(),
        if (error != null)
          Row(
            children: [
              Expanded(child: Text(error, style: TextStyle(color: Theme.of(context).colorScheme.error))),
              TextButton(
                onPressed: () => _division == null
                    ? _run(() async => _divisions = await _repo.divisions())
                    : _pickDivision(_division),
                child: const Text('Retry'),
              ),
            ],
          ),
      ],
    );
  }
}
