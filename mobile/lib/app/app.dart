import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:shecozy_app/app/app_router.dart';
import 'package:shecozy_app/app/theme.dart';
import 'package:shecozy_app/core/api.dart';
import 'package:shecozy_app/core/external.dart';
import 'package:shecozy_app/core/push_service.dart';
import 'package:shecozy_app/data/account_repository.dart';
import 'package:shecozy_app/data/catalog_repository.dart';
import 'package:shecozy_app/data/content_repository.dart';
import 'package:shecozy_app/data/order_repository.dart';
import 'package:shecozy_app/features/account/wishlist_cubit.dart';
import 'package:shecozy_app/features/auth/auth_bloc.dart';
import 'package:shecozy_app/features/cart/cart_bloc.dart';
import 'package:shecozy_app/features/notifications/notifications_cubit.dart';
import 'package:shecozy_app/features/settings/settings_cubit.dart';

/// SheCozy deep berry-burgundy brand colour (matches Stitch design system).
const Color brandColor = Color(0xFF6F2437);

/// Composition root: repositories, global blocs and the router.
class SheCozyApp extends StatefulWidget {
  const SheCozyApp({
    super.key,
    required this.prefs,
    required this.tokens,
    this.api,
    this.push = const NoopPushService(),
    this.external = const ExternalActions(),
  });
  final SharedPreferences prefs;
  final TokenStore tokens;

  /// Injected in tests; built from [tokens] otherwise.
  final ApiClient? api;
  final PushService push;
  final ExternalActions external;

  @override
  State<SheCozyApp> createState() => _SheCozyAppState();
}

class _SheCozyAppState extends State<SheCozyApp> {
  late final ApiClient _api = widget.api ?? ApiClient(tokens: widget.tokens);
  late final NotificationRepository _notifications = NotificationRepository(_api);
  late final DeviceRegistrar _registrar = DeviceRegistrar(push: widget.push, repo: _notifications);
  late final AppRouter _router = AppRouter(_api);

  @override
  void dispose() {
    unawaited(_registrar.dispose());
    super.dispose();
  }

  void _onAuthChanged(BuildContext context, AuthState state) {
    final wishlist = context.read<WishlistCubit>();
    final inbox = context.read<NotificationsCubit>();
    if (state.isSignedIn) {
      wishlist.load();
      inbox.load();
      unawaited(_registrar.register());
    } else {
      wishlist.clear();
      inbox.clear();
    }
  }

  @override
  Widget build(BuildContext context) {
    return MultiRepositoryProvider(
      providers: [
        RepositoryProvider.value(value: _api),
        RepositoryProvider.value(value: widget.external),
        RepositoryProvider<PushService>.value(value: widget.push),
        RepositoryProvider(create: (_) => CatalogRepository(_api)),
        RepositoryProvider(create: (_) => AccountRepository(_api)),
        RepositoryProvider(create: (_) => OrderRepository(_api)),
        RepositoryProvider(create: (_) => ContentRepository(_api)),
        RepositoryProvider.value(value: _notifications),
      ],
      child: MultiBlocProvider(
        providers: [
          BlocProvider(create: (_) => CartBloc(prefs: widget.prefs)),
          BlocProvider(create: (_) => AuthBloc(api: _api, tokens: widget.tokens)..add(const AuthStatusChecked())),
          BlocProvider(create: (c) => WishlistCubit(c.read<AccountRepository>())),
          BlocProvider(create: (_) => NotificationsCubit(_notifications)),
          BlocProvider(create: (c) => SettingsCubit(c.read<ContentRepository>())..load()),
        ],
        child: BlocListener<AuthBloc, AuthState>(
          listenWhen: (a, b) => a.isSignedIn != b.isSignedIn,
          listener: _onAuthChanged,
          child: MaterialApp(
            title: 'SheCozy',
            theme: SheCozyTheme.light(),
            darkTheme: SheCozyTheme.dark(),
            initialRoute: '/',
            onGenerateRoute: _router.onGenerateRoute,
          ),
        ),
      ),
    );
  }
}
