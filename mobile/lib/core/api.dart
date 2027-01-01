import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;

/// API base URL, configurable with `--dart-define=SC_API_BASE=https://api.shecozybd.com`.
/// Android emulators reach the host machine on 10.0.2.2.
const String kDefaultApiBase = String.fromEnvironment(
  'SC_API_BASE',
  defaultValue: 'http://10.0.2.2:8000',
);

/// Network timeout for every request.
const Duration kRequestTimeout = Duration(seconds: 20);

/// Error thrown for any non-2xx, malformed envelope or network failure.
class ApiException implements Exception {
  ApiException(this.message, {this.statusCode, this.code, this.details = const {}});
  final String message;
  final int? statusCode;
  final String? code;

  /// What the server adds to some errors, such as the order it already has.
  final Map<String, dynamic> details;

  bool get isUnauthorized => statusCode == 401;

  @override
  String toString() => message;
}

/// One page of a paginated list endpoint (`meta.page/limit/total/facets`).
class ApiPage {
  const ApiPage({
    required this.items,
    this.page = 1,
    this.limit = 24,
    this.total = 0,
    this.facets = const {},
    this.data = const {},
  });
  final List<dynamic> items;
  final int page;
  final int limit;
  final int total;
  final Map<String, dynamic> facets;

  /// What came around the items when `data` is an object, such as the name of a collection.
  final Map<String, dynamic> data;

  bool get hasMore => page * limit < total;
}

typedef TokenRead = Future<String?> Function();
typedef TokenWrite = Future<void> Function(String?);

Future<String?> _readNothing() async => null;
Future<void> _writeNothing(String? _) async {}

/// Token store backed by injected read/write functions (prefs in the app, a map in tests).
class TokenStore {
  TokenStore({
    required this._read,
    required this._write,
    this._readRefresh = _readNothing,
    this._writeRefresh = _writeNothing,
  });
  final TokenRead _read;
  final TokenWrite _write;
  final TokenRead _readRefresh;
  final TokenWrite _writeRefresh;

  String? _access;
  String? _refresh;

  Future<String?> access() async => _access ??= await _read();

  Future<void> save({required String accessToken, required String refreshToken}) async {
    _access = accessToken;
    _refresh = refreshToken;
    await _write(accessToken);
    await _writeRefresh(refreshToken);
  }

  Future<String?> refresh() async => _refresh ??= await _readRefresh();

  Future<void> clear() async {
    _access = null;
    _refresh = null;
    await _write(null);
    await _writeRefresh(null);
  }
}

/// Thin typed wrapper over the SheCozy `{success, data, error, meta}` API.
class ApiClient {
  ApiClient({
    http.Client? client,
    TokenStore? tokens,
    String? baseUrl,
    this.onUnauthorized,
  })  : _client = client ?? http.Client(),
        tokens = tokens ?? TokenStore(read: _readNothing, write: _writeNothing),
        _base = baseUrl ?? kDefaultApiBase;
  final http.Client _client;
  final String _base;
  final TokenStore tokens;
  final void Function()? onUnauthorized;
  bool _refreshing = false;

  Uri _uri(String path, [Map<String, String>? query]) =>
      Uri.parse('$_base/api/v1$path').replace(queryParameters: query == null || query.isEmpty ? null : query);

  Future<dynamic> get(String path, {Map<String, String>? query, Map<String, String>? headers}) async =>
      (await _send(() async => _client.get(_uri(path, query), headers: {...await _headers(), ...?headers})))['data'];

  /// GET a paginated list, keeping `meta` (total, facets) alongside the items. With [itemsKey] the list is that
  /// field of `data`.
  Future<ApiPage> getPage(String path, {Map<String, String>? query, String? itemsKey}) async {
    final env = await _send(() async => _client.get(_uri(path, query), headers: await _headers()));
    final meta = env['meta'] is Map<String, dynamic> ? env['meta'] as Map<String, dynamic> : const <String, dynamic>{};
    final data = _asMap(env['data']);
    final items = itemsKey == null ? env['data'] : data[itemsKey];
    return ApiPage(
      items: items is List<dynamic> ? items : const [],
      data: data,
      page: (meta['page'] as num?)?.toInt() ?? 1,
      limit: (meta['limit'] as num?)?.toInt() ?? 24,
      total: (meta['total'] as num?)?.toInt() ?? 0,
      facets: meta['facets'] is Map<String, dynamic> ? meta['facets'] as Map<String, dynamic> : const {},
    );
  }

  Future<dynamic> post(String path, {Object? body, Map<String, String>? headers}) async => (await _send(
        () async => _client.post(
          _uri(path),
          headers: {...await _headers(json: body != null), ...?headers},
          body: body == null ? null : jsonEncode(body),
        ),
      ))['data'];

  Future<dynamic> patch(String path, Object body, {Map<String, String>? headers}) async => (await _send(
        () async => _client.patch(
          _uri(path),
          headers: {...await _headers(json: true), ...?headers},
          body: jsonEncode(body),
        ),
      ))['data'];

  Future<dynamic> put(String path, Object body) async => (await _send(
        () async => _client.put(_uri(path), headers: await _headers(json: true), body: jsonEncode(body)),
      ))['data'];

  Future<dynamic> delete(String path) async =>
      (await _send(() async => _client.delete(_uri(path), headers: await _headers())))['data'];

  /// Multipart upload of a single file field (e.g. image search).
  Future<dynamic> postFile(
    String path, {
    required String field,
    required List<int> bytes,
    required String filename,
  }) async =>
      (await _send(() async {
        final req = http.MultipartRequest('POST', _uri(path))
          ..headers.addAll(await _headers())
          ..files.add(http.MultipartFile.fromBytes(field, bytes, filename: filename));
        return http.Response.fromStream(await _client.send(req));
      }))['data'];

  /// Single-flight refresh; returns true when a new access token was obtained.
  Future<bool> refreshTokens() async {
    final refresh = await tokens.refresh();
    if (refresh == null || _refreshing) return false;
    _refreshing = true;
    try {
      final res = await _client
          .post(
            _uri('/auth/refresh'),
            headers: const {'Content-Type': 'application/json'},
            body: jsonEncode({'refresh_token': refresh}),
          )
          .timeout(kRequestTimeout);
      if (res.statusCode != 200) return false;
      final pair = _asMap(_asMap(jsonDecode(res.body))['data']);
      final access = pair['access_token'];
      final next = pair['refresh_token'];
      if (access is! String || next is! String) return false;
      await tokens.save(accessToken: access, refreshToken: next);
      return true;
    } on Exception {
      return false;
    } finally {
      _refreshing = false;
    }
  }

  Future<Map<String, String>> _headers({bool json = false}) async {
    final access = await tokens.access();
    return {
      'Accept': 'application/json',
      'X-Client': 'app', // the shop sees which orders come from the app
      if (json) 'Content-Type': 'application/json',
      if (access != null) 'Authorization': 'Bearer $access',
    };
  }

  static Map<String, dynamic> _asMap(Object? decoded) =>
      decoded is Map<String, dynamic> ? decoded : <String, dynamic>{};

  static String? _errorMessage(Map<String, dynamic> envelope) => switch (envelope['error']) {
        {'message': final String m} => m,
        final String m => m,
        _ => null,
      };

  Future<http.Response> _request(Future<http.Response> Function() request) async {
    try {
      return await request().timeout(kRequestTimeout);
    } on TimeoutException {
      throw ApiException('The server took too long to respond. Please try again.');
    } on http.ClientException {
      throw ApiException('No internet connection. Check your connection and try again.');
    }
  }

  Future<Map<String, dynamic>> _send(Future<http.Response> Function() request) async {
    var res = await _request(request);
    if (res.statusCode == 401 && await refreshTokens()) {
      res = await _request(request);
    }
    final Map<String, dynamic> envelope;
    try {
      envelope = _asMap(jsonDecode(utf8.decode(res.bodyBytes)));
    } on FormatException {
      throw ApiException('Unexpected response (${res.statusCode})', statusCode: res.statusCode);
    }
    final error = _asMap(envelope['error']);
    final errorCode = switch (error['code']) {
      final String c => c,
      _ => null,
    };
    if (res.statusCode >= 400) {
      if (res.statusCode == 401) onUnauthorized?.call();
      throw ApiException(
        _errorMessage(envelope) ?? 'Request failed (${res.statusCode})',
        statusCode: res.statusCode,
        code: errorCode,
        details: _asMap(error['details']),
      );
    }
    if (envelope['success'] != true) {
      throw ApiException(_errorMessage(envelope) ?? 'Request failed', code: errorCode);
    }
    return envelope;
  }
}
