import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

import 'package:shecozy_app/core/models.dart';
import 'package:shecozy_app/features/cart/cart_bloc.dart';
import 'package:shecozy_app/features/checkout/checkout_page.dart';

import '../helpers/fake_api.dart';
import '../helpers/test_app.dart';

const _otpRequired = FakeReply(null, status: 403, error: 'Please verify your phone number', code: 'OTP_REQUIRED');

List<Map<String, Object?>> _place(int id, String name) => [
      {'id': id, 'name_en': name, 'name_bn': name},
    ];

/// A server that answers each order with the next of [answers]; null means the answer gets lost.
FakeServer _server(List<FakeReply?> answers) {
  var next = 0;
  return FakeServer({
    'GET /locations/divisions': (_) => ok(_place(1, 'Dhaka')),
    'GET /locations/districts': (_) => ok(_place(4, 'Gazipur')),
    'GET /locations/areas': (_) => ok(_place(9, 'Tongi')),
    'POST /auth/otp/request': (_) => ok({}),
    'POST /auth/otp/checkout-verify': (_) => ok({'otp_token': 'phone-is-verified'}),
    'POST /orders': (_) => answers[next++] ?? (throw http.ClientException('Connection closed')),
  });
}

Iterable<http.Request> _orders(FakeServer server) => server.calls.where((r) => r.url.path.endsWith('/orders'));
List<String?> _keys(FakeServer server) => [for (final r in _orders(server)) r.headers['Idempotency-Key']];

Future<CartBloc> _openCheckout(WidgetTester tester, FakeServer server) async {
  await pumpScreen(tester, server, CheckoutPage(api: server.api));
  final cart = tester.element(find.byType(CheckoutPage)).read<CartBloc>()
    ..add(const CartItemAdded(CartLine(variantId: 7, title: 'Soft bra', price: '650.00', qty: 2)));
  await settle(tester);

  Future<void> choose(String label, String name) async {
    await tester.tap(find.widgetWithText(DropdownButtonFormField<int>, label));
    await settle(tester, 12);
    await tester.tap(find.text(name).last);
    await settle(tester, 12);
  }

  await tester.enterText(find.widgetWithText(TextFormField, 'Full name'), 'Test Shopper');
  await tester.enterText(find.widgetWithText(TextFormField, 'Phone (01XXXXXXXXX)'), '01712345678');
  await choose('Division', 'Dhaka');
  await choose('District', 'Gazipur');
  await choose('Area', 'Tongi');
  await tester.enterText(find.widgetWithText(TextFormField, 'Address'), 'House 4, Road 7');
  return cart;
}

Future<void> _press(WidgetTester tester, String name) async {
  await tester.tap(find.text(name));
  await settle(tester, 12);
}

void main() {
  testWidgets('sends the items and a key with the order, then empties the bag', (tester) async {
    final server = _server([ok({})]);
    final cart = await _openCheckout(tester, server);
    await _press(tester, 'Place COD order');

    expect(jsonDecode(_orders(server).single.body)['items'], [
      {'variant_id': 7, 'qty': 2},
    ]);
    expect(_keys(server).single, matches(RegExp(r'^[0-9a-f]{32}$')));
    expect(cart.state.lines, isEmpty);
    expect(find.text('route:/orders'), findsOneWidget);
  });

  testWidgets('tries again with the same key when the answer got lost, so only one order is placed', (tester) async {
    final server = _server([null, ok({})]);
    final cart = await _openCheckout(tester, server);
    await _press(tester, 'Place COD order');
    expect(cart.state.lines, hasLength(1));

    await _press(tester, 'Place COD order');
    expect(_keys(server), hasLength(2));
    expect(_keys(server).first, isNotNull);
    expect(_keys(server).toSet(), hasLength(1));
  });

  testWidgets('keeps the key of a lost answer until the bag is emptied, also when the app starts again', (tester) async {
    final server = _server([null, ok({})]);
    final cart = await _openCheckout(tester, server);
    await _press(tester, 'Place COD order');
    final key = _keys(server).single;

    final prefs = await SharedPreferences.getInstance();
    final afterRestart = CartBloc(prefs: prefs);
    addTearDown(afterRestart.close);
    expect(cart.orderKey, key);
    expect(afterRestart.orderKey, key);

    await _press(tester, 'Place COD order');
    expect(cart.orderKey, isNot(key));
  });

  testWidgets('keeps the key when the address changed after a lost answer, and shows the order it placed',
      (tester) async {
    const placed = 'Your order SC100004 has already been placed.';
    final server = _server([
      null,
      const FakeReply(null, status: 409, error: placed, code: 'ORDER_ALREADY_PLACED'),
    ]);
    final cart = await _openCheckout(tester, server);
    await _press(tester, 'Place COD order');
    await tester.enterText(find.widgetWithText(TextFormField, 'Address'), 'House 5, Road 7');
    await _press(tester, 'Place COD order');

    expect(_keys(server).toSet(), hasLength(1));
    expect(cart.state.lines, isEmpty);
    expect(find.text(placed), findsOneWidget);
    expect(find.text('route:/orders'), findsOneWidget);
  });

  testWidgets('verifies the phone when the server asks, and places the order with the same key', (tester) async {
    final server = _server([_otpRequired, ok({})]);
    await _openCheckout(tester, server);
    await _press(tester, 'Place COD order');
    await tester.enterText(find.byType(TextField).last, '123456');
    await _press(tester, 'Verify');

    expect(_keys(server).toSet(), hasLength(1));
    expect(jsonDecode(_orders(server).last.body)['otp_token'], 'phone-is-verified');
    expect(find.text('route:/orders'), findsOneWidget);
  });

  testWidgets('says nothing was ordered and keeps the bag when the phone is not verified', (tester) async {
    final server = _server([_otpRequired, _otpRequired]);
    final cart = await _openCheckout(tester, server);
    await _press(tester, 'Place COD order');
    await _press(tester, 'Cancel');

    expect(_orders(server), hasLength(1));
    expect(cart.state.lines, hasLength(1));
    expect(find.text('route:/orders'), findsNothing);
    expect(find.text('Your order is not placed yet. Please verify your phone number.'), findsOneWidget);
  });

  testWidgets('keeps the bag when the server refuses the order', (tester) async {
    final server = _server([const FakeReply(null, status: 409, error: 'Sold out', code: 'OUT_OF_STOCK')]);
    final cart = await _openCheckout(tester, server);
    await _press(tester, 'Place COD order');

    expect(find.text('Sold out'), findsOneWidget);
    expect(cart.state.lines, hasLength(1));
  });
}
