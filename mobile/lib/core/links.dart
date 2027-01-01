import 'package:material_ui/material_ui.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import 'package:shecozy_app/core/external.dart';

/// In-app path prefixes that map 1:1 to named routes.
const List<String> _inAppPrefixes = ['/product/', '/category/', '/page/', '/blog/', '/order/'];

String _bareHost(String host) => host.startsWith('www.') ? host.substring(4) : host;

/// Maps a storefront link (banner `link_url`, notification target) to an
/// in-app route when possible; returns null for external links.
String? inAppRoute(String link) {
  final uri = Uri.tryParse(link.trim());
  if (uri == null) return null;
  final isOwnSite =
      !uri.hasScheme || uri.host.isEmpty || _bareHost(Uri.parse(kWebBase).host) == _bareHost(uri.host);
  if (!isOwnSite) return null;
  final path = uri.path;
  if (_inAppPrefixes.any(path.startsWith)) return path;
  if (path == '/shop' || path == '/products') return '/products';
  if (path == '/blog' || path == '/faq' || path == '/track') return path;
  return null;
}

/// Opens [link] in-app or externally (http/https only).
Future<void> openLink(BuildContext context, String? link) async {
  if (link == null || link.isEmpty) return;
  final route = inAppRoute(link);
  if (route != null) {
    await Navigator.of(context).pushNamed(route);
    return;
  }
  final uri = Uri.tryParse(link);
  if (uri == null || !(uri.scheme == 'https' || uri.scheme == 'http')) return;
  await context.read<ExternalActions>().open(uri);
}
