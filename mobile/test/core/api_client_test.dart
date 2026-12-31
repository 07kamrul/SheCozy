import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

import 'package:shecozy_app/core/api.dart';

http.Response jsonResponse(Object body, [int status = 200]) =>
    http.Response.bytes(utf8.encode(jsonEncode(body)), status, headers: {'content-type': 'application/json'});

void main() {
  group('ApiClient', () {
    test('surfaces the message of a structured error envelope', () async {
      // Arrange
      final client = MockClient((_) async => jsonResponse({
            'success': false,
            'data': null,
            'error': {'code': 'NOT_FOUND', 'message': 'Order not found', 'details': null},
            'meta': null,
          }, 404));
      final api = ApiClient(client: client, baseUrl: 'http://x');

      // Act + Assert
      await expectLater(
        api.get('/orders/track'),
        throwsA(isA<ApiException>()
            .having((e) => e.message, 'message', 'Order not found')
            .having((e) => e.code, 'code', 'NOT_FOUND')
            .having((e) => e.statusCode, 'statusCode', 404)),
      );
    });

    test('getPage returns items together with pagination meta and facets', () async {
      // Arrange
      late Uri seen;
      final client = MockClient((req) async {
        seen = req.url;
        return jsonResponse({
          'success': true,
          'data': [
            {'id': 1},
            {'id': 2},
          ],
          'error': null,
          'meta': {
            'page': 2,
            'limit': 2,
            'total': 5,
            'facets': {'unread': 3},
          },
        });
      });
      final api = ApiClient(client: client, baseUrl: 'http://x');

      // Act
      final page = await api.getPage('/me/notifications', query: {'page': '2'});

      // Assert
      expect(seen.toString(), 'http://x/api/v1/me/notifications?page=2');
      expect(page.items, hasLength(2));
      expect(page.total, 5);
      expect(page.hasMore, isTrue);
      expect(page.facets['unread'], 3);
    });

    test('put and delete send the right verbs', () async {
      // Arrange
      final verbs = <String>[];
      final client = MockClient((req) async {
        verbs.add('${req.method} ${req.url.path}');
        return jsonResponse({'success': true, 'data': null, 'error': null, 'meta': null});
      });
      final api = ApiClient(client: client, baseUrl: 'http://x');

      // Act
      await api.put('/me/addresses/4', {'label': 'Home'});
      await api.delete('/me/addresses/4');

      // Assert
      expect(verbs, ['PUT /api/v1/me/addresses/4', 'DELETE /api/v1/me/addresses/4']);
    });

    test('postFile uploads a multipart file field', () async {
      // Arrange
      String? contentType;
      final client = MockClient((req) async {
        contentType = req.headers['content-type'];
        return jsonResponse({'success': true, 'data': <dynamic>[], 'error': null, 'meta': null});
      });
      final api = ApiClient(client: client, baseUrl: 'http://x');

      // Act
      final data = await api.postFile('/search/image', field: 'file', bytes: [1, 2, 3], filename: 'a.jpg');

      // Assert
      expect(data, isEmpty);
      expect(contentType, startsWith('multipart/form-data'));
    });

    test('tells the server that the app is asking, and passes on the details of an error', () async {
      // Arrange
      String? sentBy;
      final client = MockClient((req) async {
        sentBy = req.headers['X-Client'];
        return jsonResponse({
          'success': false,
          'data': null,
          'error': {
            'code': 'ORDER_ALREADY_PLACED',
            'message': 'Already placed',
            'details': {'order_code': 'SC100004'},
          },
          'meta': null,
        }, 409);
      });
      final api = ApiClient(client: client, baseUrl: 'http://x');

      // Act + Assert
      await expectLater(
        api.post('/orders', body: const <String, Object?>{}),
        throwsA(isA<ApiException>().having((e) => e.details['order_code'], 'order code', 'SC100004')),
      );
      expect(sentBy, 'app');
    });

    test('maps network failures to a friendly ApiException', () async {
      // Arrange
      final client = MockClient((_) async => throw http.ClientException('socket closed'));
      final api = ApiClient(client: client, baseUrl: 'http://x');

      // Act + Assert
      await expectLater(
        api.get('/home'),
        throwsA(isA<ApiException>().having((e) => e.message, 'message', contains('connection'))),
      );
    });
  });

  group('TokenStore', () {
    test('persists and restores the refresh token when a refresh store is provided', () async {
      // Arrange
      final storage = <String, String?>{};
      TokenStore make() => TokenStore(
            read: () async => storage['a'],
            write: (v) async => storage['a'] = v,
            readRefresh: () async => storage['r'],
            writeRefresh: (v) async => storage['r'] = v,
          );

      // Act
      await make().save(accessToken: 'A', refreshToken: 'R');
      final restored = make();

      // Assert
      expect(await restored.access(), 'A');
      expect(await restored.refresh(), 'R');
    });
  });
}
