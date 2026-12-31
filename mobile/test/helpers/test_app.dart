import 'package:material_ui/material_ui.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:shecozy_app/app/app.dart';
import 'package:shecozy_app/core/api.dart';
import 'package:shecozy_app/core/external.dart';
import 'package:shecozy_app/data/account_repository.dart';
import 'package:shecozy_app/data/catalog_repository.dart';
import 'package:shecozy_app/data/content_repository.dart';
import 'package:shecozy_app/data/order_repository.dart';
import 'package:shecozy_app/features/account/wishlist_cubit.dart';
import 'package:shecozy_app/features/auth/auth_bloc.dart';
import 'package:shecozy_app/features/cart/cart_bloc.dart';
import 'package:shecozy_app/features/notifications/notifications_cubit.dart';
import 'package:shecozy_app/features/settings/settings_cubit.dart';

import 'fake_api.dart';

/// Records platform side effects instead of launching anything.
class FakeExternal extends ExternalActions {
  final List<Uri> opened = [];
  final List<String> shared = [];

  @override
  Future<bool> open(Uri uri) async {
    opened.add(uri);
    return true;
  }

  @override
  Future<void> share(String text, {String? subject}) async => shared.add(text);
}

/// Pumps a few frames so fake HTTP futures resolve (pumpAndSettle would hang on
/// spinners and countdown timers).
Future<void> settle(WidgetTester tester, [int frames = 8]) async {
  for (var i = 0; i < frames; i++) {
    await tester.pump(const Duration(milliseconds: 50));
  }
}

/// Phone-sized logical surface (360x800).
void usePhoneSurface(WidgetTester tester) {
  tester.view.physicalSize = const Size(1080, 2400);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
}

TokenStore memoryTokens({String? access}) {
  String? stored = access;
  return TokenStore(read: () async => stored, write: (v) async => stored = v);
}

/// Boots the full app against [server].
Future<FakeExternal> pumpApp(
  WidgetTester tester,
  FakeServer server, {
  String? accessToken,
  Map<String, Object> prefs = const {},
}) async {
  usePhoneSurface(tester);
  SharedPreferences.setMockInitialValues(prefs);
  final sp = await SharedPreferences.getInstance();
  final external = FakeExternal();
  final tokens = memoryTokens(access: accessToken);
  await tester.pumpWidget(SheCozyApp(
    prefs: sp,
    tokens: tokens,
    api: ApiClient(client: server.client, tokens: tokens, baseUrl: 'http://test'),
    external: external,
  ));
  await settle(tester);
  return external;
}

/// Wraps a single screen with the same providers the app uses.
Future<FakeExternal> pumpScreen(
  WidgetTester tester,
  FakeServer server,
  Widget screen, {
  bool signedIn = false,
  Route<dynamic>? Function(RouteSettings)? onGenerateRoute,
}) async {
  usePhoneSurface(tester);
  SharedPreferences.setMockInitialValues({});
  final sp = await SharedPreferences.getInstance();
  final external = FakeExternal();
  final tokens = memoryTokens(access: signedIn ? 'token' : null);
  final api = ApiClient(client: server.client, tokens: tokens, baseUrl: 'http://test');
  await tester.pumpWidget(MultiRepositoryProvider(
    providers: [
      RepositoryProvider.value(value: api),
      RepositoryProvider<ExternalActions>.value(value: external),
      RepositoryProvider(create: (_) => CatalogRepository(api)),
      RepositoryProvider(create: (_) => AccountRepository(api)),
      RepositoryProvider(create: (_) => OrderRepository(api)),
      RepositoryProvider(create: (_) => ContentRepository(api)),
      RepositoryProvider(create: (_) => NotificationRepository(api)),
    ],
    child: MultiBlocProvider(
      providers: [
        BlocProvider(create: (_) => CartBloc(prefs: sp)),
        BlocProvider(create: (_) => AuthBloc(api: api, tokens: tokens)..add(const AuthStatusChecked())),
        BlocProvider(create: (c) => WishlistCubit(c.read<AccountRepository>())),
        BlocProvider(create: (c) => NotificationsCubit(c.read<NotificationRepository>())),
        BlocProvider(create: (c) => SettingsCubit(c.read<ContentRepository>())),
      ],
      child: MaterialApp(
        home: screen,
        onGenerateRoute: onGenerateRoute ??
            (s) => MaterialPageRoute(builder: (_) => Scaffold(body: Text('route:${s.name}')), settings: s),
      ),
    ),
  ));
  await settle(tester);
  return external;
}
