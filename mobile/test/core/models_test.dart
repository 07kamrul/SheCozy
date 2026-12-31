import 'package:flutter_test/flutter_test.dart';

import 'package:shecozy_app/core/models.dart';

void main() {
  group('ProductCard', () {
    test('parses the API card shape with decimal strings', () {
      final card = ProductCard.fromJson({
        'id': 7,
        'slug': 'lace-bra',
        'name_en': 'Lace Bra',
        'image_url': null,
        'price': '1200.00',
        'compare_at_price': '1500.00',
        'discount_percent': 20,
        'avg_rating': '4.5',
        'review_count': 3,
        'in_stock': false,
        'tags': ['new'],
      });
      expect(card.id, 7);
      expect(card.price, '1200.00');
      expect(card.rating, 4.5);
      expect(card.inStock, isFalse);
      expect(card.tags, ['new']);
    });
  });

  group('Facets', () {
    test('reads attribute, brand and price facets', () {
      final f = Facets.fromJson({
        'attributes': {
          'size': [
            {'value': 'm', 'label': 'M', 'color_hex': null, 'count': 4},
          ],
          'color': [
            {'value': 'red', 'label': 'Red', 'color_hex': '#f00', 'count': 2},
          ],
        },
        'brands': [
          {'slug': 'cozy', 'name': 'Cozy', 'count': 9},
        ],
        'price': {'min': '300', 'max': '2500'},
      });
      expect(f.sizes.single.label, 'M');
      expect(f.colors.single.colorHex, '#f00');
      expect(f.brands.single.value, 'cozy');
      expect(f.priceMax, '2500');
      expect(f.isEmpty, isFalse);
    });
  });

  group('HomePayload', () {
    test('keeps known section types, side banners and drops unknown types', () {
      final home = HomePayload.fromJson({
        'banners': [
          {'id': 1, 'image_desktop': 'd.jpg', 'image_mobile': 'm.jpg', 'link_url': '/category/bras'},
        ],
        'side_banners': [
          {'id': 2, 'image_desktop': 's.jpg'},
        ],
        'sections': [
          {'id': 1, 'type': 'flash_deal', 'title_en': 'Flash', 'config': {'tag': 'flash', 'ends_at': '2030-01-01T00:00:00Z'}},
          {'id': 2, 'type': 'more_to_love', 'title_en': 'More', 'config': {}},
          {'id': 3, 'type': 'mystery', 'config': {}},
        ],
      });
      expect(home.banners.single.imageUrl, 'd.jpg');
      expect(home.banners.single.phoneImageUrl, 'm.jpg');
      expect(home.sideBanners.single.imageUrl, 's.jpg');
      expect(home.sideBanners.single.phoneImageUrl, isNull);
      expect(home.sections.map((s) => s.type), [HomeSectionType.flashDeal, HomeSectionType.moreToLove]);
      expect(home.sections.first.endsAt, isNotNull);
    });
  });

  group('resolveVariant', () {
    final product = ProductDetail.fromJson({
      'slug': 'bra',
      'name_en': 'Bra',
      'attributes': [
        {
          'id': 1,
          'code': 'size',
          'name_en': 'Size',
          'values': [
            {'id': 10, 'label_en': 'M'},
            {'id': 11, 'label_en': 'L'},
          ],
        },
        {
          'id': 2,
          'code': 'color',
          'name_en': 'Color',
          'values': [
            {'id': 20, 'label_en': 'Red'},
          ],
        },
      ],
      'variants': [
        {'id': 100, 'label': 'M / Red', 'price': '900', 'available': 0, 'value_ids': [10, 20]},
        {'id': 101, 'label': 'L / Red', 'price': '950', 'available': 3, 'value_ids': [11, 20]},
      ],
    });

    test('returns null until every attribute is chosen', () {
      expect(resolveVariant(product, {1: 11}), isNull);
    });

    test('returns the variant matching all chosen values', () {
      expect(resolveVariant(product, {1: 11, 2: 20})?.id, 101);
    });

    test('marks values without stock as unavailable', () {
      expect(isValueAvailable(product, 10), isFalse);
      expect(isValueAvailable(product, 11), isTrue);
    });
  });

  group('OrderDetail', () {
    test('only pending/confirmed unpaid orders can be cancelled; delivered can be returned', () {
      final pending = OrderDetail.fromJson({'code': 'SC1', 'status': 'pending', 'payment_status': 'unpaid', 'grand_total': '10'});
      final paid = OrderDetail.fromJson({'code': 'SC2', 'status': 'confirmed', 'payment_status': 'paid', 'grand_total': '10'});
      final delivered = OrderDetail.fromJson({'code': 'SC3', 'status': 'delivered', 'grand_total': '10'});
      expect(pending.canCancel, isTrue);
      expect(paid.canCancel, isFalse);
      expect(delivered.canCancel, isFalse);
      expect(delivered.canRequestReturn, isTrue);
    });

    test('the other pieces can still be returned after one came back, but not a parcel that never arrived', () {
      OrderDetail returned(List<String> steps) => OrderDetail.fromJson({
            'code': 'SC4',
            'status': 'returned',
            'grand_total': '10',
            'history': [
              for (final step in steps) {'to_status': step},
            ],
          });
      expect(returned(['shipped', 'delivered', 'returned']).canRequestReturn, isTrue);
      expect(returned(['shipped', 'delivery_failed', 'returned']).canRequestReturn, isFalse);
    });

    test('ReturnRequest serialises to the API body', () {
      const r = ReturnRequest(type: ReturnType.exchange, reason: ReturnReason.wrongSize, lines: {5: 1});
      expect(r.toJson(), {
        'type': 'exchange',
        'reason': 'wrong_size',
        'lines': [
          {'order_item_id': 5, 'qty': 1},
        ],
      });
    });
  });

  group('PublicSettings', () {
    test('builds a wa.me link from a local number', () {
      final s = PublicSettings.fromJson({'whatsapp_number': '01711-000000'});
      expect(s.whatsappUri().toString(), 'https://wa.me/8801711000000');
    });

    test('has no link when the number is not set', () {
      expect(PublicSettings.fromJson({}).whatsappUri(), isNull);
    });
  });

  group('AppNotification', () {
    test('routes to the order it references', () {
      final n = AppNotification.fromJson({'id': 1, 'title': 't', 'body': 'b', 'data': {'order_code': 'SC9'}});
      expect(n.route, '/order/SC9');
      expect(n.isRead, isFalse);
      expect(n.markedRead(DateTime(2026)).isRead, isTrue);
    });
  });

  group('format', () {
    test('htmlToText keeps paragraphs and list bullets', () {
      expect(htmlToText('<p>Hello &amp; welcome</p><ul><li>One</li></ul>'), 'Hello & welcome\n\n• One');
    });

    test('countdown pads hours, minutes and seconds', () {
      expect(countdown(const Duration(hours: 1, minutes: 2, seconds: 3)), '01:02:03');
      expect(countdown(const Duration(days: 2, hours: 1)), '2d 01:00:00');
    });

    test('humanize turns snake case into a label', () {
      expect(humanize('delivery_failed'), 'Delivery failed');
    });

    test('validates Bangladeshi phone numbers', () {
      expect(isValidBdPhone('01711000000'), isTrue);
      expect(isValidBdPhone('12345'), isFalse);
    });
  });
}
