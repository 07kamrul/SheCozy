import 'dart:async';

import 'package:flutter_test/flutter_test.dart';

import 'package:shecozy_app/core/load_status.dart';
import 'package:shecozy_app/core/models.dart';
import 'package:shecozy_app/core/push_service.dart';
import 'package:shecozy_app/data/account_repository.dart';
import 'package:shecozy_app/data/catalog_repository.dart';
import 'package:shecozy_app/data/content_repository.dart';
import 'package:shecozy_app/features/account/wishlist_cubit.dart';
import 'package:shecozy_app/features/catalog/product_list_cubit.dart';
import 'package:shecozy_app/features/home/home_cubit.dart';
import 'package:shecozy_app/features/notifications/notifications_cubit.dart';
import 'package:shecozy_app/features/search/search_cubit.dart';

import '../helpers/fake_api.dart';

class _FakePush implements PushService {
  _FakePush(this._token);
  final String? _token;
  @override
  Future<String?> token() async => _token;
  @override
  Stream<String> get onTokenRefresh => const Stream.empty();
  @override
  Stream<PushMessage> get onMessage => const Stream.empty();
}

void main() {
  group('ProductListCubit', () {
    FakeServer pagedServer() => FakeServer({
          'GET /products': (r) {
            final page = int.parse(r.url.queryParameters['page'] ?? '1');
            return ok([productJson(page * 10 + 1), productJson(page * 10 + 2)],
                meta: pageMeta(page: page, limit: 2, total: 4));
          },
        });

    test('loads the first page then appends the next on loadMore', () async {
      final cubit = ProductListCubit(CatalogRepository(pagedServer().api), const ProductQuery(limit: 2));
      await cubit.load();
      expect(cubit.state.status, LoadStatus.success);
      expect(cubit.state.hasMore, isTrue);

      await cubit.loadMore();
      expect(cubit.state.items.map((p) => p.id), [11, 12, 21, 22]);
      expect(cubit.state.hasMore, isFalse);

      await cubit.loadMore(); // exhausted: no extra request
      expect(cubit.state.items, hasLength(4));
      await cubit.close();
    });

    test('changing the sort reloads from page one', () async {
      final server = pagedServer();
      final cubit = ProductListCubit(CatalogRepository(server.api), const ProductQuery(limit: 2));
      await cubit.load();
      await cubit.setSort(SortKey.priceDesc);
      expect(server.calls.last.url.queryParameters['sort'], 'price_desc');
      expect(server.calls.last.url.queryParameters['page'], '1');
      expect(cubit.state.query.sort, SortKey.priceDesc);
      await cubit.close();
    });

    test('reports a friendly error on failure', () async {
      final server = FakeServer({'GET /products': (_) => const FakeReply(null, status: 500, error: 'Server down')});
      final cubit = ProductListCubit(CatalogRepository(server.api), const ProductQuery());
      await cubit.load();
      expect(cubit.state.status, LoadStatus.failure);
      expect(cubit.state.error, 'Server down');
      await cubit.close();
    });
  });

  group('SearchCubit', () {
    test('debounces keystrokes into a single suggest request', () async {
      final server = FakeServer({
        'GET /search/suggest': (r) => ok({
              'products': [
                {'slug': 'lace-bra', 'name': 'Lace bra', 'image_url': null, 'price': '900'},
              ],
              'categories': <Object>[],
            }),
      });
      final cubit = SearchCubit(CatalogRepository(server.api), debounce: const Duration(milliseconds: 20));

      cubit.onQueryChanged('la');
      cubit.onQueryChanged('lac');
      cubit.onQueryChanged('lace');
      await Future<void>.delayed(const Duration(milliseconds: 80));

      expect(server.calls, hasLength(1));
      expect(server.calls.single.url.queryParameters['q'], 'lace');
      expect(cubit.state.suggestions.products.single.slug, 'lace-bra');
      await cubit.close();
    });

    test('does not query for fewer than two characters', () async {
      final server = FakeServer({});
      final cubit = SearchCubit(CatalogRepository(server.api), debounce: Duration.zero);
      cubit.onQueryChanged('l');
      await Future<void>.delayed(const Duration(milliseconds: 10));
      expect(server.calls, isEmpty);
      expect(cubit.state.isLoading, isFalse);
      await cubit.close();
    });
  });

  group('HomeCubit', () {
    test('loads home payload and still succeeds when categories fail', () async {
      final server = FakeServer({
        'GET /home': (_) => ok({
              'banners': <Object>[],
              'sections': [
                {'id': 1, 'type': 'product_grid', 'title_en': 'New', 'config': {'sort': 'newest'}},
              ],
            }),
        'GET /categories': (_) => const FakeReply(null, status: 500, error: 'boom'),
      });
      final cubit = HomeCubit(CatalogRepository(server.api));
      await cubit.load();
      expect(cubit.state.status, LoadStatus.success);
      expect(cubit.state.payload.sections.single.title, 'New');
      expect(cubit.state.categories, isEmpty);
      expect(cubit.state.generation, 1);
      expect(server.calls.first.url.queryParameters['platform'], 'app');
      await cubit.close();
    });
  });

  group('WishlistCubit', () {
    test('rolls back an optimistic toggle when the API fails', () async {
      final server = FakeServer({
        'GET /me/wishlist': (_) => ok(<Object>[]),
        'POST /me/wishlist/5': (_) => const FakeReply(null, status: 500, error: 'Try later'),
      });
      final cubit = WishlistCubit(AccountRepository(server.api));
      await cubit.load();
      final error = await cubit.toggle(ProductCard.fromJson(productJson(5)));
      expect(error, 'Try later');
      expect(cubit.state.contains(5), isFalse);
      await cubit.close();
    });

    test('adds then removes a product', () async {
      final server = FakeServer({
        'POST /me/wishlist/5': (_) => ok(null),
        'DELETE /me/wishlist/5': (_) => ok(null),
      });
      final cubit = WishlistCubit(AccountRepository(server.api));
      final card = ProductCard.fromJson(productJson(5));
      await cubit.toggle(card);
      expect(cubit.state.ids, {5});
      await cubit.toggle(card);
      expect(cubit.state.ids, isEmpty);
      await cubit.close();
    });
  });

  group('NotificationsCubit', () {
    FakeServer inbox() => FakeServer({
          'GET /me/notifications': (_) => ok([
                {'id': 1, 'title': 'A', 'body': 'a', 'data': {}, 'read_at': null},
                {'id': 2, 'title': 'B', 'body': 'b', 'data': {}, 'read_at': null},
              ], meta: pageMeta(total: 2, facets: {'unread': 2})),
          'POST /me/notifications/1/read': (_) => ok(null),
          'POST /me/notifications/read-all': (_) => ok(null),
        });

    test('marking one read decrements the unread badge', () async {
      final cubit = NotificationsCubit(NotificationRepository(inbox().api));
      await cubit.load();
      await cubit.markRead(1);
      expect(cubit.state.unread, 1);
      expect(cubit.state.items.first.isRead, isTrue);
      await cubit.close();
    });

    test('mark all read clears the badge', () async {
      final cubit = NotificationsCubit(NotificationRepository(inbox().api));
      await cubit.load();
      await cubit.markAllRead();
      expect(cubit.state.unread, 0);
      expect(cubit.state.items.every((n) => n.isRead), isTrue);
      await cubit.close();
    });
  });

  group('DeviceRegistrar', () {
    test('does nothing with the no-op push service', () async {
      final server = FakeServer({});
      final registrar = DeviceRegistrar(push: const NoopPushService(), repo: NotificationRepository(server.api));
      expect(await registrar.register(), isFalse);
      expect(server.calls, isEmpty);
    });

    test('registers the token via POST /me/devices', () async {
      final server = FakeServer({'POST /me/devices': (_) => ok(null)});
      final registrar = DeviceRegistrar(
        push: _FakePush('fcm-token-123'),
        repo: NotificationRepository(server.api),
        platform: 'android',
      );
      expect(await registrar.register(), isTrue);
      expect(server.callKeys, ['POST /me/devices']);
      await registrar.dispose();
    });
  });
}
