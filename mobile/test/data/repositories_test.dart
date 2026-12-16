import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';

import 'package:shecozy_app/core/models.dart';
import 'package:shecozy_app/data/account_repository.dart';
import 'package:shecozy_app/data/catalog_repository.dart';
import 'package:shecozy_app/data/content_repository.dart';
import 'package:shecozy_app/data/order_repository.dart';

import '../helpers/fake_api.dart';

void main() {
  group('CatalogRepository', () {
    test('products sends filters as CSV params and returns facets', () async {
      // Arrange
      final server = FakeServer({
        'GET /products': (_) => ok([productJson(1)], meta: pageMeta(total: 30, facets: {
              'brands': [
                {'slug': 'cozy', 'name': 'Cozy', 'count': 1},
              ],
            })),
      });
      final repo = CatalogRepository(server.api);
      const query = ProductQuery(category: 'bras', sizes: {'m', 'l'}, sort: SortKey.priceAsc, inStock: true);

      // Act
      final page = await repo.products(query, page: 1);

      // Assert
      final params = server.calls.single.url.queryParameters;
      expect(params['category'], 'bras');
      expect(params['size'], 'l,m');
      expect(params['sort'], 'price_asc');
      expect(params['in_stock'], 'true');
      expect(page.items.single.id, 1);
      expect(page.hasMore, isTrue);
      expect(page.facets.brands.single.label, 'Cozy');
    });

    test('related falls back to top sellers when there are no related products', () async {
      final server = FakeServer({
        'GET /products/bra/related': (_) => ok({'related': <Object>[], 'top_selling': [productJson(9)]}),
      });
      final related = await CatalogRepository(server.api).related('bra');
      expect(related.single.id, 9);
    });

    test('categories are cached after the first load', () async {
      final server = FakeServer({
        'GET /categories': (_) => ok([
              {
                'id': 1,
                'slug': 'bras',
                'name_en': 'Bras',
                'children': [
                  {'id': 2, 'slug': 'tshirt-bras', 'name_en': 'T-shirt bras', 'children': <Object>[]},
                ],
              },
            ]),
      });
      final repo = CatalogRepository(server.api);
      final first = await repo.categories();
      await repo.categories();
      expect(first.single.children.single.slug, 'tshirt-bras');
      expect(server.calls, hasLength(1));
    });

    test('askQuestion posts the question body', () async {
      final server = FakeServer({'POST /products/bra/questions': (_) => ok({'id': 1, 'question': 'q?'})});
      await CatalogRepository(server.api).askQuestion('bra', 'Is it padded?');
      expect(jsonDecode(server.calls.single.body), {'question': 'Is it padded?'});
    });
  });

  group('AccountRepository', () {
    test('location lookups use the division/district query names', () async {
      final server = FakeServer({
        'GET /locations/districts': (_) => ok([
              {'id': 5, 'name_en': 'Dhaka', 'name_bn': 'ঢাকা'},
            ]),
        'GET /locations/areas': (_) => ok([
              {'id': 9, 'name_en': 'Gulshan', 'name_bn': 'গুলশান', 'shipping_zone_id': 1},
            ]),
      });
      final repo = AccountRepository(server.api);
      final districts = await repo.districts(3);
      final areas = await repo.areas(5);
      expect(server.calls[0].url.queryParameters, {'division': '3'});
      expect(server.calls[1].url.queryParameters, {'district': '5'});
      expect(districts.single.name, 'Dhaka');
      expect(areas.single.id, 9);
    });

    test('updateAddress PUTs the address body', () async {
      final server = FakeServer({
        'PUT /me/addresses/4': (r) => ok({...jsonDecode(r.body) as Map<String, dynamic>, 'id': 4}),
      });
      const input = AddressInput(
        label: 'Home',
        recipientName: 'Rina',
        phone: '01711000000',
        areaId: 9,
        addressLine: 'House 1, Road 2',
      );
      final saved = await AccountRepository(server.api).updateAddress(4, input);
      expect(saved.id, 4);
      expect(saved.areaId, 9);
    });
  });

  group('OrderRepository', () {
    test('track sends code and phone and parses the timeline', () async {
      final server = FakeServer({
        'GET /orders/track': (_) => ok({
              'code': 'SC100001',
              'status': 'shipped',
              'payment_status': 'unpaid',
              'created_at': '2026-01-01T10:00:00Z',
              'grand_total': '1200.00',
              'items': <Object>[],
              'history': [
                {'from_status': null, 'to_status': 'pending', 'note': null, 'created_at': '2026-01-01T10:00:00Z'},
                {'from_status': 'pending', 'to_status': 'shipped', 'note': null, 'created_at': '2026-01-02T10:00:00Z'},
              ],
              'shipments': <Object>[],
              'address_hint': 'Gulshan, Dhaka',
            }),
      });
      final order = await OrderRepository(server.api).track('sc100001', '01711000000');
      expect(server.calls.single.url.queryParameters, {'code': 'SC100001', 'phone': '01711000000'});
      expect(order.history.map((e) => e.toStatus), ['pending', 'shipped']);
      expect(order.address, 'Gulshan, Dhaka');
    });
  });

  group('ContentRepository / NotificationRepository', () {
    test('reads the unread count from meta facets', () async {
      final server = FakeServer({
        'GET /me/notifications': (_) => ok([
              {'id': 1, 'type': 'order', 'title': 'Shipped', 'body': 'b', 'data': {}, 'read_at': null, 'created_at': null},
            ], meta: pageMeta(total: 1, facets: {'unread': 1})),
      });
      final page = await NotificationRepository(server.api).list();
      expect(page.unread, 1);
      expect(page.items.single.title, 'Shipped');
    });

    test('registerDevice posts token and platform', () async {
      final server = FakeServer({'POST /me/devices': (_) => ok(null)});
      await NotificationRepository(server.api).registerDevice(token: 'token-1234567', platform: 'android');
      expect(jsonDecode(server.calls.single.body), {'token': 'token-1234567', 'platform': 'android', 'locale': 'en'});
    });

    test('public settings expose the WhatsApp number', () async {
      final server = FakeServer({'GET /settings/public': (_) => ok({'whatsapp_number': '01711000000'})});
      final settings = await ContentRepository(server.api).publicSettings();
      expect(settings.whatsappNumber, '01711000000');
    });
  });
}
