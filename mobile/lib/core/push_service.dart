import 'dart:async';

import 'package:flutter/foundation.dart';

import 'package:shecozy_app/core/api.dart';
import 'package:shecozy_app/data/content_repository.dart';

/// A push message delivered while the app is running or opened from a tap.
class PushMessage {
  const PushMessage({required this.title, required this.body, this.data = const {}});
  final String title;
  final String body;
  final Map<String, dynamic> data;
}

/// Abstraction over the push provider so the app compiles and runs without
/// Firebase configured.
///
/// TODO(push): plug FCM in here. Add `firebase_core` + `firebase_messaging`
/// (and `flutterfire configure` to generate `firebase_options.dart`,
/// `google-services.json`, `GoogleService-Info.plist`), then implement
/// `FcmPushService implements PushService`:
///   * [token]          → `FirebaseMessaging.instance.getToken()` after `requestPermission()`
///   * [onTokenRefresh] → `FirebaseMessaging.instance.onTokenRefresh`
///   * [onMessage]      → `FirebaseMessaging.onMessage` / `onMessageOpenedApp`
/// and pass it to `SheCozyApp(push: FcmPushService())` in `main.dart`.
/// Subscribe to the `all` and `lang_<locale>` topics (docs/08 §5).
abstract interface class PushService {
  /// Device token, or null when push is unavailable or permission was denied.
  Future<String?> token();

  Stream<String> get onTokenRefresh;

  Stream<PushMessage> get onMessage;
}

/// Default implementation: push disabled, no token, no messages.
class NoopPushService implements PushService {
  const NoopPushService();

  @override
  Future<String?> token() async => null;

  @override
  Stream<String> get onTokenRefresh => const Stream.empty();

  @override
  Stream<PushMessage> get onMessage => const Stream.empty();
}

/// Registers the device token with `POST /me/devices` after sign-in and on rotation.
class DeviceRegistrar {
  DeviceRegistrar({required this._push, required this._repo, String? platform})
      : _platform = platform ?? _defaultPlatform();
  final PushService _push;
  final NotificationRepository _repo;
  final String _platform;
  StreamSubscription<String>? _refreshSub;

  static String _defaultPlatform() => defaultTargetPlatform == TargetPlatform.iOS ? 'ios' : 'android';

  /// Returns true when a token was registered.
  Future<bool> register({String locale = 'en'}) async {
    _refreshSub ??= _push.onTokenRefresh.listen((t) => unawaited(_send(t, locale)));
    final token = await _push.token();
    if (token == null) return false;
    return _send(token, locale);
  }

  Future<bool> _send(String token, String locale) async {
    try {
      await _repo.registerDevice(token: token, platform: _platform, locale: locale);
      return true;
    } on ApiException {
      // Registration is retried on next sign-in / token refresh.
      return false;
    }
  }

  Future<void> dispose() async => _refreshSub?.cancel();
}
