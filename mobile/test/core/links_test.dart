import 'package:flutter_test/flutter_test.dart';

import 'package:shecozy_app/core/external.dart';
import 'package:shecozy_app/core/links.dart';

void main() {
  group('ExternalActions.productUrl', () {
    test('uses the canonical storefront origin by default', () {
      const actions = ExternalActions();
      expect(
        actions.productUrl('lace-bra').toString(),
        'https://www.shecozybd.com/product/lace-bra',
      );
    });
  });

  group('inAppRoute', () {
    test('routes both www and apex storefront URLs in-app', () {
      expect(inAppRoute('https://www.shecozybd.com/product/lace-bra'), '/product/lace-bra');
      expect(inAppRoute('https://shecozybd.com/product/lace-bra'), '/product/lace-bra');
      expect(inAppRoute('https://shecozybd.com/shop'), '/products');
      expect(inAppRoute('/category/bras'), '/category/bras');
    });

    test('treats api subdomain and third-party hosts as external links', () {
      expect(inAppRoute('https://api.shecozybd.com/product/lace-bra'), isNull);
      expect(inAppRoute('https://example.com/product/lace-bra'), isNull);
    });
  });
}
