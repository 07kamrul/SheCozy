import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:shecozy_app/core/models.dart';
import 'package:shecozy_app/features/cart/cart_bloc.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  Future<CartBloc> make() async {
    SharedPreferences.setMockInitialValues({});
    final prefs = await SharedPreferences.getInstance();
    return CartBloc(prefs: prefs);
  }

  final line = CartLine(
    variantId: 1,
    title: 'Lace Bra M/Red',
    price: '1200',
    qty: 1,
  );

  test('adding the same variant merges quantities', () async {
    final bloc = await make();
    bloc.add(CartItemAdded(line));
    bloc.add(CartItemAdded(line));
    await Future<void>.delayed(Duration.zero);
    expect(bloc.state.itemCount, 2);
    await bloc.close();
  });

  test('quantity clamps between 1 and 10', () async {
    final bloc = await make();
    bloc.add(CartItemAdded(line));
    bloc.add(CartQtyChanged(1, 99));
    await Future<void>.delayed(Duration.zero);
    expect(bloc.state.itemCount, 10);
    bloc.add(CartQtyChanged(1, 0));
    await Future<void>.delayed(Duration.zero);
    expect(bloc.state.itemCount, 1);
    await bloc.close();
  });

  test('removing clears the line; a new bloc restores from persisted storage', () async {
    final bloc = await make();
    bloc.add(CartItemAdded(line));
    await Future<void>.delayed(Duration.zero);
    bloc.add(const CartLineRemoved(1));
    await Future<void>.delayed(Duration.zero);
    expect(bloc.state.lines, isEmpty);

    // A fresh bloc restores from persisted storage.
    SharedPreferences.setMockInitialValues({
      'cart_v1': jsonEncode([
        {'variant_id': 2, 'title': 'Slip Nighty', 'price': '950', 'qty': 2},
      ]),
    });
    final prefs = await SharedPreferences.getInstance();
    final restored = CartBloc(prefs: prefs);
    expect(restored.state.itemCount, 2);
    expect(restored.state.subtotal, closeTo(1900, 0.01));
    await restored.close();
    await bloc.close();
  });
}
