import 'package:material_ui/material_ui.dart';

import 'package:shecozy_app/core/api.dart';
import 'package:shecozy_app/core/models.dart';
import 'package:shecozy_app/features/account/account_pages.dart';
import 'package:shecozy_app/features/auth/login_page.dart';
import 'package:shecozy_app/features/cart/cart_page.dart';
import 'package:shecozy_app/features/catalog/categories_page.dart';
import 'package:shecozy_app/features/catalog/collection_page.dart';
import 'package:shecozy_app/features/catalog/product_list_page.dart';
import 'package:shecozy_app/features/catalog/product_page.dart';
import 'package:shecozy_app/features/checkout/checkout_page.dart';
import 'package:shecozy_app/features/checkout/order_success_page.dart';
import 'package:shecozy_app/features/content/content_pages.dart';
import 'package:shecozy_app/features/orders/order_detail_page.dart';
import 'package:shecozy_app/features/orders/orders_page.dart';
import 'package:shecozy_app/features/orders/track_order_page.dart';
import 'package:shecozy_app/features/search/image_search_page.dart';
import 'package:shecozy_app/features/search/search_page.dart';
import 'package:shecozy_app/features/shell/app_shell.dart';

/// Named-route table. Dynamic segments: `/product/<slug>`, `/category/<slug>`,
/// `/collections/<slug>`, `/order/<code>`, `/order/<code>/success`, `/blog/<slug>`, `/page/<slug>`.
class AppRouter {
  const AppRouter(this.api);
  final ApiClient api;

  static const Map<String, String> _prefixes = {
    'product': '/product/',
    'category': '/category/',
    'collection': '/collections/',
    'order': '/order/',
    'blog': '/blog/',
    'page': '/page/',
  };

  static final RegExp _orderSuccess = RegExp(r'^/order/([A-Za-z0-9-]+)/success$');

  Route<dynamic>? onGenerateRoute(RouteSettings settings) {
    final page = _page(settings);
    return page == null ? null : MaterialPageRoute(builder: (_) => page, settings: settings);
  }

  Widget? _page(RouteSettings settings) {
    final name = settings.name ?? '/';
    final fixed = _fixed(name, settings.arguments);
    if (fixed != null) return fixed;
    final placed = _orderSuccess.firstMatch(name)?.group(1);
    if (placed != null) return OrderSuccessPage(code: placed);
    for (final entry in _prefixes.entries) {
      if (!name.startsWith(entry.value)) continue;
      final param = Uri.decodeComponent(name.substring(entry.value.length));
      if (param.isEmpty || param.contains('/')) return null;
      return switch (entry.key) {
        'product' => ProductPage(slug: param),
        'category' => CategoryProductsPage(slug: param),
        'collection' => CollectionPage(slug: param),
        'order' => OrderDetailPage(code: param),
        'blog' => BlogDetailPage(slug: param),
        _ => CmsPageScreen(slug: param),
      };
    }
    return null;
  }

  Widget? _fixed(String name, Object? args) => switch (name) {
        '/' => const AppShell(),
        '/cart' => const CartPage(),
        '/checkout' => CheckoutPage(api: api),
        '/orders' => const OrdersPage(),
        '/track' => const TrackOrderPage(),
        '/login' => const LoginPage(),
        '/search' => const SearchPage(),
        '/image-search' => const ImageSearchPage(),
        '/categories' => const CategoriesPage(),
        '/products' => args is ProductListArgs
            ? ProductListPage(title: args.title, query: args.query)
            : const ProductListPage(title: 'All products', query: ProductQuery()),
        '/profile' => const ProfilePage(),
        '/addresses' => const AddressesPage(),
        '/wishlist' => const WishlistPage(),
        '/blog' => const BlogListPage(),
        '/faq' => const FaqPage(),
        _ => null,
      };
}
