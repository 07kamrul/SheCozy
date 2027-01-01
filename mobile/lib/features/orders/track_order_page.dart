import 'package:material_ui/material_ui.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import 'package:shecozy_app/app/theme.dart';
import 'package:shecozy_app/core/api.dart';
import 'package:shecozy_app/core/models.dart';
import 'package:shecozy_app/core/widgets/shecozy_chrome.dart';
import 'package:shecozy_app/features/orders/order_detail_page.dart';
import 'package:shecozy_app/data/order_repository.dart';

/// Guest order tracking by order code + phone (`/orders/track`).
class TrackOrderPage extends StatefulWidget {
  const TrackOrderPage({super.key, this.initialCode});
  final String? initialCode;

  @override
  State<TrackOrderPage> createState() => _TrackOrderPageState();
}

class _TrackOrderPageState extends State<TrackOrderPage> {
  final _formKey = GlobalKey<FormState>();
  late final _code = TextEditingController(text: widget.initialCode ?? '');
  final _phone = TextEditingController();
  bool _loading = false;
  OrderDetail? _order;
  String? _error;

  @override
  void dispose() {
    _code.dispose();
    _phone.dispose();
    super.dispose();
  }

  Future<void> _track() async {
    if (!(_formKey.currentState?.validate() ?? false)) return;
    FocusScope.of(context).unfocus();
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final order = await context.read<OrderRepository>().track(_code.text, _phone.text);
      if (mounted) setState(() => _order = order);
    } on ApiException catch (e) {
      if (mounted) {
        setState(() {
          _order = null;
          _error = e.statusCode == 404 ? 'No order matches this code and phone number.' : e.message;
        });
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final order = _order;
    final error = _error;
    return Scaffold(
      appBar: AppBar(
        leading: const SheCozyBackButton(),
        title: const Text('Track order'),
      ),
      body: Column(
        children: [
          Form(
            key: _formKey,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
              child: SheCozyCard(
                padding: const EdgeInsets.all(16),
                child: Column(
                  children: [
                    TextFormField(
                      key: const Key('track-code'),
                      controller: _code,
                      style: SheCozyTheme.mono(context, fontSize: 15),
                      textCapitalization: TextCapitalization.characters,
                      decoration: const InputDecoration(labelText: 'Order code (e.g. SC100001)'),
                      validator: (v) => (v == null || v.trim().length < 4) ? 'Enter your order code' : null,
                    ),
                    const SizedBox(height: 12),
                    TextFormField(
                      key: const Key('track-phone'),
                      controller: _phone,
                      style: SheCozyTheme.mono(context, fontSize: 15),
                      keyboardType: TextInputType.phone,
                      decoration: const InputDecoration(labelText: 'Phone used for the order'),
                      validator: (v) => isValidBdPhone(v) ? null : 'Enter a valid mobile number',
                    ),
                    const SizedBox(height: 14),
                    SizedBox(
                      width: double.infinity,
                      child: FilledButton(
                        onPressed: _loading ? null : _track,
                        child: _loading
                            ? const SizedBox.square(dimension: 20, child: CircularProgressIndicator(strokeWidth: 2))
                            : const Text('Track'),
                      ),
                    ),
                    if (error != null)
                      Padding(
                        padding: const EdgeInsets.only(top: 12),
                        child: Text(error, style: TextStyle(color: Theme.of(context).colorScheme.error)),
                      ),
                  ],
                ),
              ),
            ),
          ),
          if (order != null) Expanded(child: OrderDetailView(order: order)),
        ],
      ),
    );
  }
}
