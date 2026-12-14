import 'dart:convert';

import 'package:http/http.dart' as http;

/// API base URL. Android emulators reach the host machine on 10.0.2.2.
const String kDefaultApiBase = String.fromEnvironment(
  'SC_API_BASE',
  defaultValue: 'http://10.0.2.2:8000',
);

/// Error thrown for any non-2xx or malformed envelope response.
class ApiException implements Exception {
  ApiException(this.message, {this.statusCode});
  final String message;
  final int? statusCode;
  @override
  String toString() => message;
}

/// Token store backed by injected read/write functions (secure storage in the app, a map in tests).
class TokenStore {
  TokenStore({required Future<String?> Function() read, required Future<void> Function(String?) write})
      : _read = read,
        _write = write;
  final Future<String?> Function() _read;
  final Future<void> Function(String?) _write;

  String? _access;
  String? _refresh;

  Future<String?> access() async => _access ??= await _read();

  Future<void> save({required String accessToken, required String refreshToken}) async {
    _access = accessToken;
    _refresh = refreshToken;
    await _write(accessToken);
  }

  Future<String?> refresh() => Future.value(_refresh);

  Future<void> clear() async {
    _access = null;
    _refresh = null;
    await _write(null);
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
        tokens = tokens ?? TokenStore(read: Future.value, write: (_) async {}),
        _base = baseUrl ?? kDefaultApiBase;
  final http.Client _client;
  final String _base;
  final TokenStore tokens;
  final void Function()? onUnauthorized;
  bool _refreshing = false;

  Uri _uri(String path, [Map<String, String>? query]) =>
      Uri.parse('$_base/api/v1$path').replace(queryParameters: query);

  Future<dynamic> get(String path, {Map<String, String>? query, Map<String, String>? headers}) async =>
      _send(() async => _client.get(_uri(path, query), headers: {...await _headers(), ...?headers}));

  Future<dynamic> post(String path, {Object? body, Map<String, String>? headers}) async => _send(
        () async => _client.post(
          _uri(path),
          headers: {...await _headers(json: body != null), ...?headers},
          body: body == null ? null : jsonEncode(body),
        ),
      );

  Future<dynamic> patch(String path, Object body, {Map<String, String>? headers}) async => _send(
        () async => _client.patch(
          _uri(path),
          headers: {...await _headers(json: true), ...?headers},
          body: jsonEncode(body),
        ),
      );

  /// Single-flight refresh; returns true when a new access token was obtained.
  Future<bool> refreshTokens() async {
    final refresh = await tokens.refresh();
    if (refresh == null || _refreshing) return false;
    _refreshing = true;
    try {
      final res = await _client.post(
        _uri('/auth/refresh'),
        headers: const {'Content-Type': 'application/json'},
        body: jsonEncode({'refresh_token': refresh}),
      );
      if (res.statusCode != 200) return false;
      final pair = _envelope(jsonDecode(res.body));
      await tokens.save(
        accessToken: pair['access_token'] as String,
        refreshToken: pair['refresh_token'] as String,
      );
      return true;
    } finally {
      _refreshing = false;
    }
  }

  Future<Map<String, String>> _headers({bool json = false}) async {
    final h = <String, String>{'Accept': 'application/json'};
    if (json) h['Content-Type'] = 'application/json';
    final access = await tokens.access();
    if (access != null) h['Authorization'] = 'Bearer $access';
    return h;
  }

  Map<String, dynamic> _envelope(Object decoded) =>
      decoded is Map<String, dynamic> ? decoded : <String, dynamic>{};

  Future<dynamic> _send(Future<http.Response> Function() request) async {
    var res = await request();
    if (res.statusCode == 401 && await refreshTokens()) {
      res = await request();
    }
    final Map<String, dynamic> envelope;
    try {
      envelope = _envelope(jsonDecode(utf8.decode(res.bodyBytes)));
    } on FormatException {
      throw ApiException('Unexpected response (${res.statusCode})', statusCode: res.statusCode);
    }
    if (res.statusCode >= 400) {
      if (res.statusCode == 401) onUnauthorized?.call();
      throw ApiException(
        (envelope['error'] as String?) ?? 'Request failed (${res.statusCode})',
        statusCode: res.statusCode,
      );
    }
    if (envelope['success'] != true) {
      throw ApiException((envelope['error'] as String?) ?? 'Request failed');
    }
    return envelope['data'];
  }
}
