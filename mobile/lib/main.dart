import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:shecozy_app/app/app.dart';
import 'package:shecozy_app/core/api.dart';

export 'package:shecozy_app/app/app.dart' show SheCozyApp, brandColor;

const String _accessKey = 'access_token';
const String _refreshKey = 'refresh_token';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final prefs = await SharedPreferences.getInstance();
  Future<void> store(String key, String? value) async {
    if (value == null) {
      await prefs.remove(key);
    } else {
      await prefs.setString(key, value);
    }
  }

  // NOTE: SharedPreferences is plaintext; move to flutter_secure_storage before release.
  final tokens = TokenStore(
    read: () async => prefs.getString(_accessKey),
    write: (v) => store(_accessKey, v),
    readRefresh: () async => prefs.getString(_refreshKey),
    writeRefresh: (v) => store(_refreshKey, v),
  );
  // Push is disabled until FCM is configured; see PushService in core/push_service.dart.
  runApp(SheCozyApp(prefs: prefs, tokens: tokens));
}
