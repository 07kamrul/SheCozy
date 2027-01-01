import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'package:shecozy_app/app/theme.dart';
import 'package:shecozy_app/core/widgets/common.dart';
import 'package:shecozy_app/features/cart/cart_page.dart';
import 'package:shecozy_app/features/catalog/categories_page.dart';

import '../helpers/fake_api.dart';
import '../helpers/test_app.dart';

NavigatorState _navigator(WidgetTester tester) => tester.state<NavigatorState>(find.byType(Navigator).first);

String _bag({int qty = 2}) => jsonEncode([
      {'variant_id': 7, 'title': 'Soft bra', 'price': '650.00', 'qty': qty, 'variant_label': '34B / Blush'},
    ]);

Future<void> _openCart(WidgetTester tester, {int qty = 2}) async {
  await pumpApp(tester, FakeServer({}), prefs: {'cart_v1': _bag(qty: qty)});
  await tester.tap(find.byKey(const Key('nav-cart')));
  await settle(tester);
}

void main() {
  group('collections', () {
    testWidgets('open the products of the campaign, not of a tag', (tester) async {
      final server = FakeServer({
        'GET /collections/eid-sale': (_) => ok({
              'slug': 'eid-sale',
              'name': 'Eid Sale',
              'products': [productJson(1, name: 'Eid Bra')],
            }, meta: pageMeta(total: 1)),
      });
      await pumpApp(tester, server);
      _navigator(tester).pushNamed('/collections/eid-sale');
      await settle(tester, 12);

      expect(find.text('Eid Sale'), findsOneWidget);
      expect(find.text('Eid Bra'), findsOneWidget);
      expect(find.text('Filter'), findsNothing);
      expect(server.calls.where((r) => r.url.queryParameters.containsKey('tag')), isEmpty);
    });

    testWidgets('say so when they ended', (tester) async {
      final server = FakeServer({
        'GET /collections/gone': (_) => const FakeReply(null, status: 404, error: 'Collection not found'),
      });
      await pumpApp(tester, server);
      _navigator(tester).pushNamed('/collections/gone');
      await settle(tester, 12);
      expect(find.text('Collection not found'), findsOneWidget);
    });
  });

  group('thank-you page', () {
    testWidgets('sends guests to order tracking', (tester) async {
      await pumpApp(tester, FakeServer({}));
      _navigator(tester).pushNamed('/order/SC100009/success');
      await settle(tester, 12);
      expect(find.text('SC100009'), findsOneWidget);

      await tester.tap(find.text('Track order'));
      await settle(tester, 12);
      expect(find.byKey(const Key('track-code')), findsOneWidget);
    });

    testWidgets('lets signed-in customers open the order', (tester) async {
      final server = FakeServer({});
      await pumpApp(tester, server, accessToken: 'token');
      _navigator(tester).pushNamed('/order/SC100009/success');
      await settle(tester, 12);
      await tester.tap(find.text('View order'));
      await settle(tester, 12);
      expect(server.callKeys, contains('GET /me/orders/SC100009'));
    });
  });

  group('cart', () {
    testWidgets('shows the price of the items and leaves delivery to the checkout', (tester) async {
      await _openCart(tester);
      final cart = find.byType(CartPage);
      expect(find.descendant(of: cart, matching: find.text('৳1300')), findsOneWidget);
      expect(find.text('৳1360'), findsNothing);
      expect(find.text('Worked out at checkout'), findsOneWidget);
      expect(find.text('34B / Blush'), findsOneWidget);
    });

    testWidgets('has labelled quantity buttons of at least 48 pixels', (tester) async {
      await _openCart(tester);
      for (final name in ['One less', 'One more']) {
        final size = tester.getSize(find.byTooltip(name));
        expect(size.width, greaterThanOrEqualTo(48));
        expect(size.height, greaterThanOrEqualTo(48));
      }
      await tester.tap(find.byTooltip('One more'));
      await settle(tester);
      expect(find.text('৳650 × 3'), findsOneWidget);
    });

    testWidgets('does not go below one piece', (tester) async {
      await _openCart(tester, qty: 1);
      final button = find.ancestor(of: find.byIcon(Icons.remove), matching: find.byType(IconButton));
      expect(tester.widget<IconButton>(button).onPressed, isNull);
    });
  });

  testWidgets('categories count their subcategories as such', (tester) async {
    final child = {'id': 2, 'slug': 'lace', 'name_en': 'Lace', 'children': <Object>[]};
    final server = FakeServer({
      'GET /categories': (_) => ok([
            {'id': 1, 'slug': 'bras', 'name_en': 'Bras', 'children': [child]},
          ]),
    });
    await pumpScreen(tester, server, const CategoriesPage());
    expect(find.text('1 subcategory'), findsOneWidget);
  });

  testWidgets('empty and error icons can be seen in dark mode', (tester) async {
    await tester.pumpWidget(MaterialApp(
      theme: SheCozyTheme.dark(),
      home: const Column(children: [EmptyView(message: 'None'), ErrorView(message: 'Failed')]),
    ));
    final colors = tester.widgetList<Icon>(find.byType(Icon)).map((icon) => icon.color);
    expect(colors, everyElement(SheCozyTheme.darkScheme.onSurfaceVariant));
  });

  test('every font of the theme comes with the app', () {
    final pubspec = File('pubspec.yaml').readAsStringSync();
    for (final family in [SheCozyTheme.displayFont, SheCozyTheme.bodyFont, SheCozyTheme.monoFont]) {
      expect(pubspec, contains(RegExp('^ +- family: $family\$', multiLine: true)));
    }
    final files = RegExp(r'^ +- asset: (fonts/\S+)', multiLine: true).allMatches(pubspec);
    expect(files, isNotEmpty);
    for (final file in files) {
      expect(File(file.group(1)!).existsSync(), isTrue, reason: file.group(1));
    }
  });
}
