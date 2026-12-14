import 'package:flutter_test/flutter_test.dart';

import 'package:shecozy_app/core/models.dart';

void main() {
  group('taka', () {
    test('formats whole amounts without decimals', () {
      expect(taka('1200'), '৳1200');
    });
    test('keeps decimals for fractional amounts', () {
      expect(taka('1200.5'), '৳1200.50');
    });
    test('falls back to 0 for garbage', () {
      expect(taka('abc'), '৳0');
    });
  });

  group('CartLine', () {
    test('json round-trips and computes line totals', () {
      final line = CartLine(variantId: 3, title: 'Bra', price: '950', qty: 2);
      final restored = CartLine.fromJson(line.toJson());
      expect(restored.variantId, 3);
      expect(restored.qty, 2);
      expect(restored.lineTotal, closeTo(1900, 0.01));
    });
  });

  group('ProductDetail', () {
    test('parses variants and in-stock state', () {
      final p = ProductDetail.fromJson({
        'slug': 'lace-bra',
        'name_en': 'Lace Bra',
        'description_html': '<p>x</p>',
        'images': [
          {'url': 'https://x/a.jpg'},
        ],
        'variants': [
          {'id': 1, 'label': 'M', 'price': '1200', 'available': 0},
          {'id': 2, 'label': 'L', 'price': '1200', 'available': 4},
        ],
      });
      expect(p.inStock, isTrue);
      expect(p.variants.length, 2);
      expect(p.imageUrls, ['https://x/a.jpg']);
    });
  });
}
