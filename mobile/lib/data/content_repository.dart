import 'package:shecozy_app/core/api.dart';
import 'package:shecozy_app/core/json.dart';
import 'package:shecozy_app/core/models.dart';
import 'package:shecozy_app/data/catalog_repository.dart';

/// Blog, FAQ, CMS pages, public settings and notifications.
class ContentRepository {
  ContentRepository(this._api);
  final ApiClient _api;

  static String _seg(String slug) => Uri.encodeComponent(slug);

  Future<PagedList<BlogPost>> posts({int page = 1}) async {
    final res = await _api.getPage('/blog/posts', query: {'page': '$page', 'limit': '12'});
    return PagedList(items: jList(res.items, BlogPost.fromJson), page: res.page, hasMore: res.hasMore, total: res.total);
  }

  Future<BlogPost> post(String slug) async => BlogPost.fromJson(await _api.get('/blog/posts/${_seg(slug)}') as Json);

  Future<List<FaqGroup>> faqs() async => jList(await _api.get('/faqs'), FaqGroup.fromJson);

  Future<CmsPage> page(String slug) async => CmsPage.fromJson(await _api.get('/pages/${_seg(slug)}') as Json);

  Future<PublicSettings> publicSettings() async =>
      PublicSettings.fromJson(await _api.get('/settings/public') as Json? ?? const {});
}

/// A page of notifications plus the unread count from `meta.facets.unread`.
class NotificationPage {
  const NotificationPage({required this.items, required this.unread, required this.hasMore, this.page = 1});
  final List<AppNotification> items;
  final int unread;
  final bool hasMore;
  final int page;
}

class NotificationRepository {
  NotificationRepository(this._api);
  final ApiClient _api;

  Future<NotificationPage> list({int page = 1}) async {
    final res = await _api.getPage('/me/notifications', query: {'page': '$page', 'limit': '20'});
    return NotificationPage(
      items: jList(res.items, AppNotification.fromJson),
      unread: jInt(res.facets, 'unread'),
      hasMore: res.hasMore,
      page: res.page,
    );
  }

  Future<void> markRead(int id) => _api.post('/me/notifications/$id/read');

  Future<void> markAllRead() => _api.post('/me/notifications/read-all');

  Future<void> registerDevice({required String token, required String platform, String locale = 'en'}) =>
      _api.post('/me/devices', body: {'token': token, 'platform': platform, 'locale': locale});
}
