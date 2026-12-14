import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:shecozy_app/core/api.dart';
import 'package:shecozy_app/features/auth/auth_bloc.dart';
import 'package:shecozy_app/features/cart/cart_bloc.dart';
import 'package:shecozy_app/features/cart/cart_page.dart';
import 'package:shecozy_app/features/catalog/catalog_list_page.dart';
import 'package:shecozy_app/features/catalog/product_page.dart';
import 'package:shecozy_app/features/checkout/checkout_page.dart';
import 'package:shecozy_app/features/orders/orders_page.dart';

/// SheCozy berry-rose brand colour.
const Color brandColor = Color(0xFFD81B60);

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final prefs = await SharedPreferences.getInstance();
  final tokens = TokenStore(
    read: () async => prefs.getString('access_token'),
    // NOTE: SharedPreferences is plaintext; move to flutter_secure_storage before release.
    write: (v) async {
      if (v == null) {
        await prefs.remove('access_token');
      } else {
        await prefs.setString('access_token', v);
      }
    },
  );
  runApp(SheCozyApp(prefs: prefs, tokens: tokens));
}

class SheCozyApp extends StatelessWidget {
  const SheCozyApp({super.key, required this.prefs, required this.tokens});
  final SharedPreferences prefs;
  final TokenStore tokens;

  @override
  Widget build(BuildContext context) {
    final api = ApiClient(tokens: tokens);
    return MultiBlocProvider(
      providers: [
        BlocProvider(create: (_) => CartBloc(prefs: prefs)),
        BlocProvider(create: (_) => AuthBloc(api: api, tokens: tokens)..add(const AuthStatusChecked())),
      ],
      child: MaterialApp(
        title: 'SheCozy',
        theme: ThemeData(
          colorScheme: ColorScheme.fromSeed(seedColor: brandColor),
          useMaterial3: true,
        ),
        initialRoute: '/',
        routes: {
          '/': (context) => CatalogListPage(api: api),
          '/cart': (context) => const CartPage(),
          '/checkout': (context) => CheckoutPage(api: api),
          '/orders': (context) => OrdersPage(api: api),
        },
        onGenerateRoute: (settings) {
          if (settings.name?.startsWith('/product/') ?? false) {
            final slug = settings.name!.substring('/product/'.length);
            return MaterialPageRoute(
              builder: (context) => ProductPage(api: api, slug: slug),
            );
          }
          return null;
        },
      ),
    );
  }
}
