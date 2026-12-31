import 'package:material_ui/material_ui.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import 'package:shecozy_app/core/api.dart';
import 'package:shecozy_app/core/models.dart';
import 'package:shecozy_app/data/account_repository.dart';
import 'package:shecozy_app/features/account/location_picker.dart';

/// Create or edit an address; pops `true` when saved.
class AddressFormPage extends StatefulWidget {
  const AddressFormPage({super.key, this.address});
  final Address? address;

  @override
  State<AddressFormPage> createState() => _AddressFormPageState();
}

class _AddressFormPageState extends State<AddressFormPage> {
  final _formKey = GlobalKey<FormState>();
  late final _label = TextEditingController(text: widget.address?.label ?? 'Home');
  late final _name = TextEditingController(text: widget.address?.recipientName ?? '');
  late final _phone = TextEditingController(text: widget.address?.phone ?? '');
  late final _line = TextEditingController(text: widget.address?.addressLine ?? '');
  late final _landmark = TextEditingController(text: widget.address?.landmark ?? '');
  late bool _isDefault = widget.address?.isDefault ?? false;
  late int? _areaId = widget.address?.areaId;
  bool _saving = false;

  @override
  void dispose() {
    for (final c in [_label, _name, _phone, _line, _landmark]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _save() async {
    final areaId = _areaId;
    final messenger = ScaffoldMessenger.of(context);
    if (!(_formKey.currentState?.validate() ?? false)) return;
    if (areaId == null) {
      messenger.showSnackBar(const SnackBar(content: Text('Choose your division, district and area')));
      return;
    }
    final input = AddressInput(
      label: _label.text.trim().isEmpty ? 'Home' : _label.text.trim(),
      recipientName: _name.text.trim(),
      phone: _phone.text.trim(),
      areaId: areaId,
      addressLine: _line.text.trim(),
      landmark: _landmark.text.trim(),
      isDefault: _isDefault,
    );
    setState(() => _saving = true);
    final repo = context.read<AccountRepository>();
    final existing = widget.address;
    try {
      if (existing == null) {
        await repo.addAddress(input);
      } else {
        await repo.updateAddress(existing.id, input);
      }
      if (mounted) Navigator.of(context).pop(true);
    } on ApiException catch (e) {
      messenger.showSnackBar(SnackBar(content: Text(e.message)));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final existing = widget.address;
    return Scaffold(
      appBar: AppBar(title: Text(existing == null ? 'New address' : 'Edit address')),
      body: Form(
        key: _formKey,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            TextFormField(controller: _label, decoration: const InputDecoration(labelText: 'Label (Home, Office…)')),
            TextFormField(
              controller: _name,
              textCapitalization: TextCapitalization.words,
              decoration: const InputDecoration(labelText: 'Recipient name'),
              validator: (v) => (v ?? '').trim().length < 2 ? 'Enter the recipient name' : null,
            ),
            TextFormField(
              controller: _phone,
              keyboardType: TextInputType.phone,
              decoration: const InputDecoration(labelText: 'Phone (01XXXXXXXXX)'),
              validator: (v) => isValidBdPhone(v) ? null : 'Enter a valid mobile number',
            ),
            LocationPicker(
              areaHint: existing == null ? null : '#${existing.areaId}',
              onAreaChanged: (a) => _areaId = a?.id ?? existing?.areaId,
            ),
            TextFormField(
              controller: _line,
              decoration: const InputDecoration(labelText: 'House, road, block'),
              validator: (v) => (v ?? '').trim().length < 5 ? 'Enter your full address' : null,
            ),
            TextFormField(controller: _landmark, decoration: const InputDecoration(labelText: 'Landmark (optional)')),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('Default address'),
              value: _isDefault,
              onChanged: (v) => setState(() => _isDefault = v),
            ),
            const SizedBox(height: 12),
            FilledButton(onPressed: _saving ? null : _save, child: const Text('Save address')),
          ],
        ),
      ),
    );
  }
}
