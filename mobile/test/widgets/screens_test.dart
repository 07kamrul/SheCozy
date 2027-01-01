import 'dart:convert';

import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:shecozy_app/core/models.dart';
import 'package:shecozy_app/features/auth/login_page.dart';
import 'package:shecozy_app/features/cart/cart_bloc.dart';
import 'package:shecozy_app/features/catalog/product_list_page.dart';
import 'package:shecozy_app/features/catalog/product_page.dart';
import 'package:shecozy_app/features/content/content_pages.dart';
import 'package:shecozy_app/features/orders/order_detail_page.dart';
import 'package:shecozy_app/features/orders/track_order_page.dart';
import 'package:shecozy_app/features/search/search_page.dart';

import '../helpers/fake_api.dart';
import '../helpers/test_app.dart';

Map<String, Object?> productDetailJson({int available = 3}) => {
      'id': 7,
      'slug': 'lace-bra',
      'name_en': 'Lace Bra',
      'description_html': '<p>Soft lace.</p>',
      'brand': {'slug': 'cozy', 'name': 'Cozy'},
      'images': <Object>[],
      'attributes': [
        {
          'id': 1,
          'code': 'size',
          'name_en': 'Size',
          'values': [
            {'id': 10, 'value': 'm', 'label_en': 'M'},
          ],
        },
      ],
      'variants': [
        {'id': 100, 'label': 'M', 'price': '900', 'available': available, 'value_ids': [10]},
      ],
      'price_min': '900',
      'price_max': '900',
      'avg_rating': '4.5',
      'review_count': 1,
      'size_chart': {
        'id': 1,
        'name': 'Bra sizes',
        'content': {
          'tabs': [
            {'title': 'Band', 'columns': ['Size', 'Underbust'], 'rows': [['M', '70-75']]},
          ],
        },
      },
    };

Map<String, FakeHandler> productRoutes({int available = 3}) => {
      'GET /products/lace-bra': (_) => ok(productDetailJson(available: available)),
      'GET /products/lace-bra/reviews': (_) => ok([
            {'id': 1, 'rating': 5, 'title': 'Lovely', 'body': 'Fits well', 'author_name': 'Rina', 'is_verified_purchase': true},
          ], meta: pageMeta(total: 1)),
      'GET /products/lace-bra/questions': (_) => ok([
            {'id': 1, 'question': 'Is it padded?', 'answer': 'Lightly padded.', 'author_name': 'Mita'},
          ], meta: pageMeta(total: 1)),
      'POST /products/lace-bra/questions': (_) => ok({'id': 2, 'question': 'q', 'answer': null}),
      'GET /products/lace-bra/related': (_) => ok({'related': [productJson(9, name: 'Matching Panty')], 'top_selling': <Object>[]}),
      'POST /products/lace-bra/stock-alerts': (_) => ok(null),
    };

void main() {
  group('ProductPage', () {
    testWidgets('shows variant picker, size chart, reviews, Q&A and related products', (tester) async {
      await pumpScreen(tester, FakeServer(productRoutes()), const ProductPage(slug: 'lace-bra'));

      expect(find.text('Cozy'), findsOneWidget);
      expect(find.widgetWithText(ChoiceChip, 'M'), findsOneWidget);
      expect(find.text('Buy now'), findsOneWidget);

      await tester.tap(find.text('Size chart'));
      await settle(tester);
      expect(find.text('Underbust'), findsOneWidget);
      await tester.tapAt(const Offset(10, 10));
      await settle(tester);

      final list = find.byType(Scrollable).first;
      await tester.scrollUntilVisible(find.text('Fits well'), 300, scrollable: list);
      await tester.scrollUntilVisible(find.text('A: Lightly padded.'), 300, scrollable: list);
      await tester.scrollUntilVisible(find.text('Matching Panty'), 300, scrollable: list);
    });

    testWidgets('buy now adds to cart and opens checkout', (tester) async {
      await pumpScreen(tester, FakeServer(productRoutes()), const ProductPage(slug: 'lace-bra'));
      final cart = tester.element(find.text('Buy now')).read<CartBloc>();
      await tester.tap(find.text('Buy now'));
      await settle(tester);
      // The cart shows the option on a line of its own.
      expect(cart.state.lines.single.title, 'Lace Bra');
      expect(cart.state.lines.single.variantLabel, isNotEmpty);
      expect(find.text('route:/checkout'), findsOneWidget);
    });

    testWidgets('sold-out variant offers notify-me and posts a stock alert', (tester) async {
      final server = FakeServer(productRoutes(available: 0));
      await pumpScreen(tester, server, const ProductPage(slug: 'lace-bra'));
      expect(find.text('Out of stock'), findsOneWidget);

      await tester.tap(find.text('Notify me when available'));
      await settle(tester);
      await tester.enterText(find.byType(TextField).last, '01711000000');
      await tester.tap(find.widgetWithText(FilledButton, 'Notify me'));
      await settle(tester);

      final call = server.calls.firstWhere((r) => r.url.path.endsWith('/stock-alerts'));
      expect(jsonDecode(call.body), {'variant_id': 100, 'phone': '01711000000'});
    });

    testWidgets('asking a question posts it', (tester) async {
      final server = FakeServer(productRoutes());
      await pumpScreen(tester, server, const ProductPage(slug: 'lace-bra'));
      final field = find.byKey(const Key('ask-question'));
      await tester.scrollUntilVisible(field, 300, scrollable: find.byType(Scrollable).first);
      await tester.enterText(field, 'Does it come in black?');
      await tester.tap(find.text('Submit question'));
      await settle(tester);
      expect(server.callKeys, contains('POST /products/lace-bra/questions'));
    });

    testWidgets('share sends the product link to the share sheet', (tester) async {
      final external = await pumpScreen(tester, FakeServer(productRoutes()), const ProductPage(slug: 'lace-bra'));
      await tester.tap(find.byTooltip('Share'));
      await tester.pump();
      expect(external.shared.single, contains('/product/lace-bra'));
    });
  });

  group('SearchPage', () {
    testWidgets('shows debounced suggestions and full results on submit', (tester) async {
      final server = FakeServer({
        'GET /search/suggest': (_) => ok({
              'products': [
                {'slug': 'lace-bra', 'name': 'Lace bra', 'image_url': null, 'price': '900'},
              ],
              'categories': [
                {'slug': 'bras', 'name': 'Bras'},
              ],
            }),
        'GET /products': (_) => ok([productJson(1, name: 'Lace Result')], meta: pageMeta(total: 1)),
      });
      await pumpScreen(tester, server, const SearchPage(debounce: Duration(milliseconds: 10)));

      await tester.enterText(find.byKey(const Key('search-field')), 'lace');
      await settle(tester);
      expect(find.text('Lace bra'), findsOneWidget);
      expect(find.text('Bras'), findsOneWidget);

      await tester.testTextInput.receiveAction(TextInputAction.search);
      await settle(tester);
      expect(find.text('Lace Result'), findsOneWidget);
      expect(server.calls.last.url.queryParameters['q'], 'lace');
    });
  });

  group('ProductListPage', () {
    testWidgets('filter sheet applies facet filters to the query', (tester) async {
      final server = FakeServer({
        'GET /products': (_) => ok([productJson(1)], meta: pageMeta(total: 1, facets: {
              'attributes': {
                'size': [
                  {'value': 'm', 'label': 'M', 'color_hex': null, 'count': 3},
                ],
              },
              'brands': <Object>[],
            })),
      });
      await pumpScreen(tester, server, const ProductListPage(title: 'Bras', query: ProductQuery(category: 'bras')));

      await tester.tap(find.text('Filter'));
      await settle(tester);
      await tester.tap(find.widgetWithText(FilterChip, 'M (3)'));
      await tester.pump();
      await tester.tap(find.text('Apply'));
      await settle(tester);

      expect(server.calls.last.url.queryParameters['size'], 'm');
      expect(server.calls.last.url.queryParameters['category'], 'bras');
    });
  });

  group('LoginPage', () {
    testWidgets('requests an OTP, verifies it and signs in', (tester) async {
      final server = FakeServer({
        'POST /auth/otp/request': (_) => ok(null),
        'POST /auth/otp/verify': (_) => ok({'access_token': 'a', 'refresh_token': 'r', 'expires_in': 900}),
      });
      await pumpScreen(tester, server, const LoginPage());

      await tester.enterText(find.byKey(const Key('login-phone')), '123');
      await tester.tap(find.text('Send code'));
      await tester.pump();
      expect(find.textContaining('valid mobile number'), findsOneWidget);

      await tester.enterText(find.byKey(const Key('login-phone')), '01711000000');
      await tester.tap(find.text('Send code'));
      await settle(tester);
      await tester.enterText(find.byKey(const Key('login-code')), '123456');
      await tester.tap(find.text('Verify & sign in'));
      await settle(tester);

      expect(server.callKeys, ['POST /auth/otp/request', 'POST /auth/otp/verify']);
    });

    testWidgets('shows the API error when the code request fails', (tester) async {
      final server = FakeServer({
        'POST /auth/otp/request': (_) => const FakeReply(null, status: 429, error: 'Too many attempts'),
      });
      await pumpScreen(tester, server, const LoginPage());
      await tester.enterText(find.byKey(const Key('login-phone')), '01711000000');
      await tester.tap(find.text('Send code'));
      await settle(tester);
      expect(find.text('Too many attempts'), findsOneWidget);
      expect(find.byKey(const Key('login-phone')), findsOneWidget);
    });
  });

  group('Orders', () {
    Map<String, Object?> orderJson(String status) => {
          'code': 'SC100001',
          'status': status,
          'payment_status': 'unpaid',
          'payment_method': 'cod',
          'grand_total': '1060.00',
          'subtotal': '1000.00',
          'shipping_fee': '60.00',
          'discount_total': '0',
          'address_text': 'Gulshan, Dhaka',
          'created_at': '2026-01-01T10:00:00Z',
          'items': [
            {'id': 5, 'product_name': 'Lace Bra', 'product_slug': 'lace-bra', 'variant_label': 'M', 'unit_price': '1000', 'qty': 1, 'line_total': '1000'},
          ],
          'history': [
            {'from_status': null, 'to_status': 'pending', 'note': null, 'created_at': '2026-01-01T10:00:00Z'},
          ],
          'shipments': <Object>[],
        };

    testWidgets('track order shows the timeline for a matching code and phone', (tester) async {
      final server = FakeServer({'GET /orders/track': (_) => ok(orderJson('shipped'))});
      await pumpScreen(tester, server, const TrackOrderPage());
      await tester.enterText(find.byKey(const Key('track-code')), 'SC100001');
      await tester.enterText(find.byKey(const Key('track-phone')), '01711000000');
      await tester.tap(find.text('Track'));
      await settle(tester);
      expect(find.text('Shipped'), findsWidgets);
      expect(find.text('Delivered'), findsOneWidget);
      expect(find.text('Cancel order'), findsNothing);
    });

    testWidgets('track order explains when nothing matches', (tester) async {
      final server = FakeServer({'GET /orders/track': (_) => const FakeReply(null, status: 404, error: 'nope')});
      await pumpScreen(tester, server, const TrackOrderPage());
      await tester.enterText(find.byKey(const Key('track-code')), 'SC100001');
      await tester.enterText(find.byKey(const Key('track-phone')), '01711000000');
      await tester.tap(find.text('Track'));
      await settle(tester);
      expect(find.text('No order matches this code and phone number.'), findsOneWidget);
    });

    testWidgets('pending order can be cancelled from the detail page', (tester) async {
      final server = FakeServer({
        'GET /me/orders/SC100001': (_) => ok(orderJson('pending')),
        'POST /me/orders/SC100001/cancel': (_) => ok(orderJson('cancelled')),
      });
      await pumpScreen(tester, server, const OrderDetailPage(code: 'SC100001'), signedIn: true);
      await tester.scrollUntilVisible(find.text('Cancel order'), 200, scrollable: find.byType(Scrollable).first);
      await tester.tap(find.text('Cancel order'));
      await settle(tester);
      await tester.tap(find.widgetWithText(FilledButton, 'Cancel order'));
      await settle(tester);
      expect(server.callKeys, contains('POST /me/orders/SC100001/cancel'));
    });

    testWidgets('delivered order can request a return', (tester) async {
      final server = FakeServer({
        'GET /me/orders/SC100001': (_) => ok(orderJson('delivered')),
        'POST /me/orders/SC100001/returns': (_) => ok({'code': 'RT1', 'status': 'requested'}),
      });
      await pumpScreen(tester, server, const OrderDetailPage(code: 'SC100001'), signedIn: true);
      await tester.scrollUntilVisible(find.text('Return or exchange'), 200, scrollable: find.byType(Scrollable).first);
      await tester.tap(find.text('Return or exchange'));
      await settle(tester);
      await tester.tap(find.byType(CheckboxListTile));
      await tester.pump();
      await tester.tap(find.text('Submit request'));
      await settle(tester);
      final call = server.calls.firstWhere((r) => r.url.path.endsWith('/returns'));
      expect((jsonDecode(call.body) as Map)['lines'], [
        {'order_item_id': 5, 'qty': 1},
      ]);
    });
  });

  group('Content', () {
    testWidgets('FAQ groups render and expand', (tester) async {
      final server = FakeServer({
        'GET /faqs': (_) => ok([
              {
                'group': 'delivery',
                'items': [
                  {'id': 1, 'question_en': 'How long is delivery?', 'answer_en': '<p>2-3 days</p>'},
                ],
              },
            ]),
      });
      await pumpScreen(tester, server, const FaqPage());
      expect(find.text('Delivery'), findsOneWidget);
      await tester.tap(find.text('How long is delivery?'));
      await settle(tester);
      expect(find.text('2-3 days'), findsOneWidget);
    });

    testWidgets('CMS page renders HTML as text', (tester) async {
      final server = FakeServer({
        'GET /pages/about-us': (_) => ok({'slug': 'about-us', 'title_en': 'About us', 'content_en': '<h2>Hello</h2><p>We are SheCozy.</p>'}),
      });
      await pumpScreen(tester, server, const CmsPageScreen(slug: 'about-us'));
      expect(find.text('About us'), findsOneWidget);
      expect(find.textContaining('We are SheCozy.'), findsOneWidget);
    });

    testWidgets('blog list links to posts', (tester) async {
      final server = FakeServer({
        'GET /blog/posts': (_) => ok([
              {'id': 1, 'slug': 'bra-fit', 'title': 'Finding your fit', 'excerpt': 'Guide', 'cover_url': null},
            ], meta: pageMeta(total: 1)),
      });
      await pumpScreen(tester, server, const BlogListPage());
      await tester.tap(find.text('Finding your fit'));
      await settle(tester);
      expect(find.text('route:/blog/bra-fit'), findsOneWidget);
    });
  });
}
