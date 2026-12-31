import 'dart:convert';

import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';

import '../helpers/fake_api.dart';
import '../helpers/test_app.dart';

Map<String, FakeHandler> homeRoutes({int unread = 0}) => {
      'GET /home': (_) => ok({
            'banners': [
              {'id': 1, 'title': 'Winter sale', 'image_desktop': '', 'link_url': '/category/bras'},
            ],
            'side_banners': <Object>[],
            'sections': [
              {'id': 1, 'type': 'category_tiles', 'title_en': 'Shop by category', 'config': {}},
              {
                'id': 2,
                'type': 'flash_deal',
                'title_en': 'Flash deal',
                'config': {'tag': 'flash', 'ends_at': '2099-01-01T00:00:00Z'},
              },
              {'id': 3, 'type': 'product_grid', 'title_en': 'New arrivals', 'config': {'sort': 'newest', 'limit': 2}},
              {'id': 4, 'type': 'more_to_love', 'title_en': 'More to love', 'config': {}},
            ],
          }),
      'GET /categories': (_) => ok([
            {'id': 1, 'slug': 'bras', 'name_en': 'Bras', 'is_featured': true, 'children': <Object>[]},
          ]),
      'GET /products': (r) {
        final q = r.url.queryParameters;
        if (q['tag'] == 'flash') return ok([productJson(1, name: 'Flash Bra')], meta: pageMeta(total: 1));
        if (q['sort'] == 'newest') return ok([productJson(2, name: 'New Nighty')], meta: pageMeta(total: 1));
        return ok([productJson(3, name: 'Loved Panty')], meta: pageMeta(total: 1));
      },
      'GET /settings/public': (_) => ok({'whatsapp_number': '01711000000'}),
      'GET /me/wishlist': (_) => ok(<Object>[]),
      'GET /me/notifications': (_) => ok([
            for (var i = 0; i < unread; i++) {'id': i + 1, 'title': 'Shipped $i', 'body': 'b', 'data': {}, 'read_at': null},
          ], meta: pageMeta(total: unread, facets: {'unread': unread})),
      'POST /me/notifications/read-all': (_) => ok(null),
    };

void main() {
  testWidgets('home renders banners, category tiles and every section type', (tester) async {
    // Arrange + Act
    await pumpApp(tester, FakeServer(homeRoutes()));

    // Assert
    expect(find.text('Shop by category'), findsOneWidget);
    expect(find.text('Bras'), findsOneWidget);
    expect(find.textContaining('Flash deal'), findsOneWidget);
    expect(find.textContaining('Ends in'), findsOneWidget);
    expect(find.text('Flash Bra'), findsOneWidget);
    final scrollable = find.byType(Scrollable).first;
    await tester.scrollUntilVisible(find.text('New Nighty'), 300, scrollable: scrollable);
    expect(find.text('New arrivals'), findsOneWidget);
    await tester.scrollUntilVisible(find.text('Loved Panty'), 300, scrollable: scrollable);
    expect(find.text('More to love'), findsOneWidget);
  });

  testWidgets('bottom nav shows the cart badge and the WhatsApp button', (tester) async {
    // Arrange
    final cart = jsonEncode([
      {'variant_id': 1, 'title': 'Bra', 'price': '900', 'qty': 3},
    ]);

    // Act
    final external = await pumpApp(tester, FakeServer(homeRoutes()), prefs: {'cart_v1': cart});

    // Assert
    expect(find.descendant(of: find.byKey(const Key('nav-cart')), matching: find.text('3')), findsOneWidget);
    await tester.tap(find.byTooltip('Chat on WhatsApp'));
    await tester.pump();
    expect(external.opened.single.host, 'wa.me');
  });

  testWidgets('signed-in users see the unread badge and can mark all read', (tester) async {
    // Arrange
    final server = FakeServer(homeRoutes(unread: 2));
    await pumpApp(tester, server, accessToken: 'token');
    final badge = find.descendant(of: find.byKey(const Key('nav-notifications')), matching: find.text('2'));
    expect(badge, findsOneWidget);

    // Act
    await tester.tap(find.text('Alerts'));
    await settle(tester);
    await tester.tap(find.text('Mark all read'));
    await settle(tester);

    // Assert
    expect(server.callKeys, contains('POST /me/notifications/read-all'));
    expect(badge, findsNothing);
  });

  testWidgets('home shows a friendly error with retry when /home fails', (tester) async {
    final routes = homeRoutes()..['GET /home'] = (_) => const FakeReply(null, status: 503, error: 'Maintenance');
    await pumpApp(tester, FakeServer(routes));
    expect(find.text('Maintenance'), findsOneWidget);
    expect(find.text('Retry'), findsOneWidget);
  });
}
