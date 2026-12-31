import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:shecozy_app/core/models.dart';
import 'package:shecozy_app/core/widgets/common.dart';
import 'package:shecozy_app/features/home/home_sections.dart';

const _phone = Size(400, 900);
const _tablet = Size(1000, 900);

// The addresses are empty so that no test touches the network: an empty phone
// address still counts as "has phone artwork".
const _withPhoneArt = HomeBanner(id: 1, imageUrl: '', phoneImageUrl: '');
const _wideOnly = HomeBanner(id: 2, imageUrl: '');

Future<void> _pump(WidgetTester tester, Widget child, Size screen) async {
  tester.view
    ..physicalSize = screen
    ..devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(MaterialApp(home: Scaffold(body: SingleChildScrollView(child: child))));
}

void main() {
  group('BannerCarousel', () {
    testWidgets('gives square phone artwork a square slot on a phone', (tester) async {
      await _pump(tester, const BannerCarousel(banners: [_withPhoneArt], autoplay: false), _phone);
      expect(tester.getSize(find.byType(NetImage)), const Size(400, 400));
    });

    testWidgets('gives wide artwork a 16:5 slot when any banner has no phone artwork', (tester) async {
      await _pump(tester, const BannerCarousel(banners: [_withPhoneArt, _wideOnly], autoplay: false), _phone);
      expect(tester.getSize(find.byType(NetImage)), const Size(400, 125));
    });

    testWidgets('uses the wide artwork on a tablet', (tester) async {
      await _pump(tester, const BannerCarousel(banners: [_withPhoneArt], autoplay: false), _tablet);
      expect(tester.getSize(find.byType(NetImage)), const Size(1000, 312.5));
    });
  });

  group('bannerImage', () {
    const banner = HomeBanner(id: 1, imageUrl: 'wide.jpg', phoneImageUrl: 'square.jpg');

    test('picks the artwork that fits the slot', () {
      expect(bannerImage(banner, usePhoneArt: true), 'square.jpg');
      expect(bannerImage(banner, usePhoneArt: false), 'wide.jpg');
    });
  });

  group('SideBanners', () {
    testWidgets('stacks two uncropped 16:5 banners on a phone', (tester) async {
      await _pump(tester, const SideBanners(banners: [_wideOnly, _wideOnly]), _phone);
      final first = tester.getRect(find.byType(NetImage).first);
      final second = tester.getRect(find.byType(NetImage).last);
      expect(first.width / first.height, closeTo(16 / 5, 0.01));
      expect(second.top, greaterThan(first.bottom));
      expect(second.left, first.left);
    });

    testWidgets('puts them side by side on a tablet', (tester) async {
      await _pump(tester, const SideBanners(banners: [_wideOnly, _wideOnly]), _tablet);
      final first = tester.getRect(find.byType(NetImage).first);
      final second = tester.getRect(find.byType(NetImage).last);
      expect(first.width / first.height, closeTo(16 / 5, 0.01));
      expect(second.top, first.top);
      expect(second.left, greaterThan(first.right));
    });
  });
}
