import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

import 'package:shecozy_app/core/api.dart';

/// Response body for a fake route: `data` plus optional `meta`.
class FakeReply {
  const FakeReply(this.data, {this.meta, this.status = 200, this.error, this.code = 'ERR', this.details});
  final Object? data;
  final Map<String, Object?>? meta;
  final int status;
  final String? error;
  final String code;
  final Map<String, Object?>? details;
}

typedef FakeHandler = FakeReply Function(http.Request request);

/// An [ApiClient] backed by a route table keyed by `"METHOD /path"` (no `/api/v1`).
/// Unknown routes return 404. Every request is recorded in [FakeServer.calls].
class FakeServer {
  FakeServer(this.routes);
  final Map<String, FakeHandler> routes;
  final List<http.Request> calls = [];

  late final MockClient client = MockClient(_handle);
  late final ApiClient api = ApiClient(client: client, baseUrl: 'http://test');

  List<String> get callKeys => [for (final r in calls) _key(r)];

  static String _key(http.Request r) => '${r.method} ${r.url.path.replaceFirst('/api/v1', '')}';

  Future<http.Response> _handle(http.Request request) async {
    calls.add(request);
    final handler = routes[_key(request)];
    final reply = handler == null ? const FakeReply(null, status: 404, error: 'Not found') : handler(request);
    final body = {
      'success': reply.status < 400,
      'data': reply.data,
      'error': reply.error == null ? null : {'code': reply.code, 'message': reply.error, 'details': reply.details},
      'meta': reply.meta,
    };
    return http.Response.bytes(utf8.encode(jsonEncode(body)), reply.status,
        headers: {'content-type': 'application/json'});
  }
}

FakeReply ok(Object? data, {Map<String, Object?>? meta}) => FakeReply(data, meta: meta);

Map<String, Object?> pageMeta({int page = 1, int limit = 20, int total = 0, Map<String, Object?>? facets}) =>
    {'page': page, 'limit': limit, 'total': total, 'facets': facets};

Map<String, Object?> productJson(int id, {String? name, bool inStock = true}) => {
      'id': id,
      'slug': 'product-$id',
      'name_en': name ?? 'Product $id',
      'name_bn': null,
      'image_url': null,
      'price': '${1000 + id}.00',
      'compare_at_price': null,
      'discount_percent': 0,
      'avg_rating': '4.0',
      'review_count': 0,
      'in_stock': inStock,
      'tags': <String>[],
    };
