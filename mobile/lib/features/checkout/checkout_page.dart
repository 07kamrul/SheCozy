import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import 'package:shecozy_app/core/api.dart';
import 'package:shecozy_app/core/models.dart';
import 'package:shecozy_app/features/cart/cart_bloc.dart';

/// Guest COD checkout: name, phone, area + address → server cart → POST /orders.
class CheckoutPage extends StatefulWidget {
  const CheckoutPage({super.key, required this.api});
  final ApiClient api;

  @override
  State<CheckoutPage> createState() => _CheckoutPageState();
}

class _CheckoutPageState extends State<CheckoutPage> {
  final _formKey = GlobalKey<FormState>();
  final _name = TextEditingController();
  final _phone = TextEditingController();
  final _address = TextEditingController();
  Future<List<AreaChoice>>? _areas;
  int? _areaId;
  bool _placing = false;

  @override
  void initState() {
    super.initState();
    _areas = _loadAreas();
  }

  @override
  void dispose() {
    _name.dispose();
    _phone.dispose();
    _address.dispose();
    super.dispose();
  }

  Future<List<AreaChoice>> _loadAreas() async {
    final divisions = await widget.api.get('/locations/divisions') as List<dynamic>;
    final out = <AreaChoice>[];
    for (final Map<String, dynamic> div in divisions) {
      final divId = div['id'] as int;
      final districts =
          await widget.api.get('/locations/districts', query: {'division_id': '$divId'}) as List<dynamic>;
      for (final Map<String, dynamic> dis in districts) {
        final disId = dis['id'] as int;
        final areas = await widget.api.get('/locations/areas', query: {'district_id': '$disId'}) as List<dynamic>;
        for (final Map<String, dynamic> j in areas) {
          out.add(AreaChoice(
            id: j['id'] as int,
            label: '${j['name']} — ${dis['name']}',
          ));
        }
      }
    }
    return out;
  }

  /// Creates a guest cart, fills it with the local lines, returns its token.
  Future<String> _syncCart(List<CartLine> lines) async {
    final cart = await widget.api.post('/cart') as Map<String, dynamic>;
    final token = cart['token'] as String?;
    if (token == null) throw ApiException('Could not create a cart session');
    final h = {'X-Cart-Token': token};
    for (final l in lines) {
      await widget.api.post('/cart/items', body: {'variant_id': l.variantId, 'qty': l.qty}, headers: h);
    }
    return token;
  }

  Future<void> _placeOrder() async {
    if (!_formKey.currentState!.validate() || _areaId == null) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Complete all fields')));
      return;
    }
    final cart = context.read<CartBloc>();
    final lines = cart.state.lines;
    if (lines.isEmpty) return;
    setState(() => _placing = true);
    try {
      final cartToken = await _syncCart(lines);
      final payload = {
        'customer': {'name': _name.text.trim(), 'phone': _phone.text.trim()},
        'address': {'area_id': _areaId, 'address_line': _address.text.trim()},
        'payment_method': 'cod',
      };
      var placed = false;
      String? otpToken;
      // The API requires phone OTP for new customers; verify once and retry.
      for (var attempt = 0; attempt < 2 && !placed; attempt++) {
        try {
          await widget.api.post('/orders', body: {
            ...payload,
            if (otpToken != null) 'otp_token': otpToken,
          }, headers: {'X-Cart-Token': cartToken});
          placed = true;
        } on ApiException catch (e) {
          if (!e.message.toLowerCase().contains('otp') || otpToken != null) rethrow;
          otpToken = await _verifyOtp();
        }
      }
      if (!mounted) return;
      cart.add(const CartCleared());
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(const SnackBar(content: Text('Order placed — we will call you to confirm')));
      Navigator.of(context).pushNamedAndRemoveUntil('/orders', (route) => route.isFirst);
    } on ApiException catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.message)));
    } finally {
      if (mounted) setState(() => _placing = false);
    }
  }

  /// Requests a checkout OTP and prompts for the 6-digit code.
  Future<String?> _verifyOtp() async {
    await widget.api.post('/auth/otp/request', body: {'phone': _phone.text.trim(), 'purpose': 'checkout'});
    if (!mounted) return null;
    final code = await showDialog<String>(
      context: context,
      builder: (context) {
        final controller = TextEditingController();
        return AlertDialog(
          title: const Text('Enter verification code'),
          content: TextField(
            controller: controller,
            keyboardType: TextInputType.number,
            maxLength: 6,
            autofocus: true,
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(context), child: const Text('Cancel')),
            FilledButton(
              onPressed: () => Navigator.pop(context, controller.text.trim()),
              child: const Text('Verify'),
            ),
          ],
        );
      },
    );
    if (code == null || !RegExp(r'^\d{6}$').hasMatch(code)) return null;
    final out = await widget.api.post('/auth/otp/checkout-verify', body: {
      'phone': _phone.text.trim(),
      'code': code,
      'purpose': 'checkout',
    }) as Map<String, dynamic>;
    return out['otp_token'] as String?;
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Checkout')),
      body: FutureBuilder<List<AreaChoice>>(
        future: _areas,
        builder: (context, snap) {
          final areas = snap.data ?? [];
          return Form(
            key: _formKey,
            child: ListView(
              padding: const EdgeInsets.all(16),
              children: [
                TextFormField(
                  controller: _name,
                  decoration: const InputDecoration(labelText: 'Full name'),
                  validator: (v) => (v == null || v.trim().length < 2) ? 'Enter your name' : null,
                ),
                TextFormField(
                  controller: _phone,
                  keyboardType: TextInputType.phone,
                  decoration: const InputDecoration(labelText: 'Phone (01XXXXXXXXX)'),
                  validator: (v) =>
                      RegExp(r'^(?:\+?88)?01[3-9]\d{8}$').hasMatch(v ?? '') ? null : 'Enter a valid BD phone',
                ),
                const SizedBox(height: 12),
                DropdownButtonFormField<int>(
                  initialValue: _areaId,
                  decoration: const InputDecoration(labelText: 'Area'),
                  items: [
                    for (final a in areas)
                      DropdownMenuItem(value: a.id, child: Text(a.label, overflow: TextOverflow.ellipsis)),
                  ],
                  onChanged: (v) => setState(() => _areaId = v),
                  validator: (v) => v == null ? 'Choose your area' : null,
                ),
                TextFormField(
                  controller: _address,
                  decoration: const InputDecoration(labelText: 'Address'),
                  validator: (v) => (v == null || v.trim().length < 5) ? 'Enter your full address' : null,
                ),
                const SizedBox(height: 16),
                FilledButton(
                  onPressed: _placing ? null : _placeOrder,
                  child: _placing
                      ? const SizedBox(height: 20, width: 20, child: CircularProgressIndicator(strokeWidth: 2))
                      : const Text('Place COD order'),
                ),
              ],
            ),
          );
        },
      ),
    );
  }
}

class AreaChoice {
  const AreaChoice({required this.id, required this.label});
  final int id;
  final String label;
}
