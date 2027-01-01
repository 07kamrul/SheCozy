import 'package:share_plus/share_plus.dart';
import 'package:url_launcher/url_launcher.dart';

/// Public storefront origin used for share links.
const String kWebBase = String.fromEnvironment('SC_WEB_BASE', defaultValue: 'https://www.shecozybd.com');

/// Platform side effects (browser, WhatsApp, share sheet) behind one seam so
/// widget tests can substitute a fake.
class ExternalActions {
  const ExternalActions();

  /// Opens [uri] outside the app; returns false when nothing could handle it.
  Future<bool> open(Uri uri) => launchUrl(uri, mode: LaunchMode.externalApplication);

  Future<void> share(String text, {String? subject}) async {
    await SharePlus.instance.share(ShareParams(text: text, subject: subject));
  }

  Uri productUrl(String slug) => Uri.parse('$kWebBase/product/${Uri.encodeComponent(slug)}');
}
