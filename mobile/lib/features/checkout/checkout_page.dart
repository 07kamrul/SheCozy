import 'package:material_ui/material_ui.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import 'package:shecozy_app/app/theme.dart';
import 'package:shecozy_app/core/api.dart';
import 'package:shecozy_app/core/json.dart';
import 'package:shecozy_app/core/models.dart';
import 'package:shecozy_app/core/widgets/shecozy_chrome.dart';
import 'package:shecozy_app/data/order_repository.dart';
import 'package:shecozy_app/features/account/location_picker.dart';
import 'package:shecozy_app/features/cart/cart_bloc.dart';
import 'package:shecozy_app/features/checkout/checkout_totals.dart';
import 'package:shecozy_app/features/checkout/quote_cubit.dart';

const _otpRequired = 'OTP_REQUIRED';
const _alreadyPlaced = 'ORDER_ALREADY_PLACED';

/// The order of this key is over, so ordering the same again is a new order.
const _orderOver = {'ORDER_CANCELLED', 'ORDER_ALREADY_SENT'};

/// An order the server has: what to tell the shopper, how many pieces of each variant are in it, and its code when
/// it is new.
typedef _Placed = ({String message, Map<int, int> pieces, String? code});

/// Guest COD checkout: name, phone, area + address → POST /orders with the items of the local cart.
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
  final _coupon = TextEditingController();
  late final QuoteCubit _quote = QuoteCubit(OrderRepository(widget.api));
  int? _areaId;
  bool _placing = false;

  @override
  void dispose() {
    _quote.close();
    _name.dispose();
    _phone.dispose();
    _address.dispose();
    _coupon.dispose();
    super.dispose();
  }

  void _refreshQuote() => _quote.refresh(
        areaId: _areaId,
        lines: context.read<CartBloc>().state.lines,
        coupon: _coupon.text.trim(),
        phone: isValidBdPhone(_phone.text) ? _phone.text.trim() : null,
      );

  Map<String, Object?> _orderFor(List<CartLine> lines) => {
        'customer': {'name': _name.text.trim(), 'phone': _phone.text.trim()},
        'address': {'area_id': _areaId, 'address_line': _address.text.trim()},
        'payment_method': 'cod',
        if (_coupon.text.trim().isNotEmpty) 'coupon_code': _coupon.text.trim(),
        'items': [
          for (final l in lines) {'variant_id': l.variantId, 'qty': l.qty},
        ],
      };

  Future<void> _placeOrder() async {
    if (!_formKey.currentState!.validate() || _areaId == null) {
      _say('Complete all fields');
      return;
    }
    final cart = context.read<CartBloc>();
    final lines = cart.state.lines;
    if (lines.isEmpty) return;
    setState(() => _placing = true);
    try {
      final placed = await _submit(lines, cart.orderKey);
      if (!mounted) return;
      if (placed == null) {
        _say('Your order is not placed yet. Please verify your phone number.');
        return;
      }
      final isMoreInBag = lines.any((l) => l.qty > (placed.pieces[l.variantId] ?? 0));
      cart.add(CartOrdered(placed.pieces));
      final code = placed.code;
      if (isMoreInBag) {
        _say('${placed.message} What you added later is still in your bag.');
      } else if (code == null) {
        _say(placed.message);
      }
      Navigator.of(context)
          .pushNamedAndRemoveUntil(code == null ? '/orders' : '/order/$code/success', (route) => route.isFirst);
    } on ApiException catch (e) {
      if (_orderOver.contains(e.code)) cart.add(const CartOrderOver());
      if (mounted) _say(e.message);
    } finally {
      if (mounted) setState(() => _placing = false);
    }
  }

  /// Places the order, or returns null when the phone was not verified. An earlier try whose answer got lost may
  /// have placed one already, with what was in the bag then.
  Future<_Placed?> _submit(List<CartLine> lines, String key) async {
    final order = _orderFor(lines);
    String? code;
    try {
      code = await _post(order, key);
    } on ApiException catch (e) {
      if (e.code == _alreadyPlaced) return (message: e.message, pieces: _piecesIn(e.details), code: null);
      if (e.code != _otpRequired) rethrow;
      final otpToken = await _verifyOtp();
      if (otpToken == null) return null;
      code = await _post({...order, 'otp_token': otpToken}, key);
    }
    return (
      message: 'Order placed — we will call you to confirm',
      pieces: {for (final l in lines) l.variantId: l.qty},
      code: code,
    );
  }

  static Map<int, int> _piecesIn(Json order) => Map.fromEntries(
        jList(order['items'], (item) => MapEntry(jInt(item, 'variant_id'), jInt(item, 'qty'))),
      );

  /// Returns the code of the new order.
  Future<String?> _post(Map<String, Object?> order, String key) async =>
      switch (await widget.api.post('/orders', body: order, headers: {'Idempotency-Key': key})) {
        {'order': {'code': final String code}} => code,
        _ => null,
      };

  void _say(String message) => ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(message)));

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
    final cs = Theme.of(context).colorScheme;
    final theme = Theme.of(context);

    return BlocProvider.value(
      value: _quote,
      child: BlocListener<CartBloc, CartState>(
        listener: (_, _) => _refreshQuote(),
        child: Scaffold(
          appBar: AppBar(leading: const SheCozyBackButton(), title: const Text('Checkout')),
          body: Form(
            key: _formKey,
            child: ListView(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 24),
              children: [
                const CheckoutHeaderCard(),
                const SizedBox(height: 20),
                Text('Delivery details', style: theme.textTheme.titleLarge),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _name,
                  decoration: const InputDecoration(labelText: 'Full name'),
                  validator: (v) => (v == null || v.trim().length < 2) ? 'Enter your name' : null,
                ),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _phone,
                  keyboardType: TextInputType.phone,
                  style: SheCozyTheme.mono(context, fontSize: 15),
                  decoration: const InputDecoration(labelText: 'Phone (01XXXXXXXXX)'),
                  validator: (v) => isValidBdPhone(v) ? null : 'Enter a valid BD phone',
                ),
                const SizedBox(height: 12),
                LocationPicker(
                  onAreaChanged: (a) {
                    _areaId = a?.id;
                    _refreshQuote();
                  },
                ),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _address,
                  decoration: const InputDecoration(labelText: 'Address'),
                  validator: (v) => (v == null || v.trim().length < 5) ? 'Enter your full address' : null,
                ),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _coupon,
                  textCapitalization: TextCapitalization.characters,
                  onChanged: (_) => _refreshQuote(),
                  decoration: const InputDecoration(
                    labelText: 'Coupon code (optional)',
                    prefixIcon: Icon(Icons.local_offer_outlined, size: 18),
                  ),
                ),
                const SizedBox(height: 20),
                Text('Payment method', style: theme.textTheme.titleLarge),
                const SizedBox(height: 10),
                SheCozyCard(
                  highlighted: true,
                  padding: const EdgeInsets.all(14),
                  child: Row(
                    children: [
                      Container(
                        width: 40,
                        height: 40,
                        decoration: BoxDecoration(color: cs.secondaryContainer, borderRadius: BorderRadius.circular(12)),
                        child: Icon(Icons.payments_outlined, color: cs.onSecondaryContainer),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text('Cash on Delivery (COD)', style: theme.textTheme.titleMedium),
                            Text('Pay when your plain box arrives', style: theme.textTheme.bodySmall),
                          ],
                        ),
                      ),
                      Icon(Icons.check_circle, color: cs.primary),
                    ],
                  ),
                ),
                const SizedBox(height: 12),
                CheckoutBreakdown(onRetry: _refreshQuote),
              ],
            ),
          ),
          bottomNavigationBar: StickyActionDock(
            child: SizedBox(
              width: double.infinity,
              child: FilledButton(
                onPressed: _placing ? null : _placeOrder,
                child: _placing
                    ? const SizedBox(height: 20, width: 20, child: CircularProgressIndicator(strokeWidth: 2))
                    : const Text('Place COD order'),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
