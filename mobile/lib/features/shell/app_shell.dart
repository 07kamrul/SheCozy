import 'package:material_ui/material_ui.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import 'package:shecozy_app/core/load_status.dart';
import 'package:shecozy_app/features/account/account_page.dart';
import 'package:shecozy_app/features/auth/auth_bloc.dart';
import 'package:shecozy_app/features/cart/cart_bloc.dart';
import 'package:shecozy_app/features/cart/cart_page.dart';
import 'package:shecozy_app/features/catalog/categories_page.dart';
import 'package:shecozy_app/features/home/home_page.dart';
import 'package:shecozy_app/features/notifications/notifications_cubit.dart';
import 'package:shecozy_app/features/notifications/notifications_page.dart';
import 'package:shecozy_app/features/settings/whatsapp_button.dart';

enum ShellTab { home, categories, cart, notifications, account }

/// Bottom-navigation shell; tabs keep their state in an [IndexedStack].
class AppShell extends StatefulWidget {
  const AppShell({super.key, this.initialTab = ShellTab.home});
  final ShellTab initialTab;

  @override
  State<AppShell> createState() => _AppShellState();
}

class _AppShellState extends State<AppShell> {
  late ShellTab _tab = widget.initialTab;

  void _select(int index) {
    final tab = ShellTab.values[index];
    if (tab == ShellTab.notifications && context.read<AuthBloc>().state.isSignedIn) {
      final cubit = context.read<NotificationsCubit>();
      if (cubit.state.status != LoadStatus.loading) cubit.load();
    }
    setState(() => _tab = tab);
  }

  @override
  Widget build(BuildContext context) {
    final cartCount = context.select<CartBloc, int>((b) => b.state.itemCount);
    final unread = context.select<NotificationsCubit, int>((c) => c.state.unread);
    Widget badged(IconData icon, int count) =>
        Badge(isLabelVisible: count > 0, label: Text(count > 99 ? '99+' : '$count'), child: Icon(icon));

    return Scaffold(
      body: IndexedStack(
        index: _tab.index,
        children: const [HomePage(), CategoriesPage(), CartPage(), NotificationsPage(), AccountPage()],
      ),
      floatingActionButton: _tab == ShellTab.home ? const WhatsAppButton() : null,
      bottomNavigationBar: DecoratedBox(
        decoration: BoxDecoration(
          border: Border(
            top: BorderSide(color: Theme.of(context).colorScheme.outlineVariant.withValues(alpha: 0.6)),
          ),
        ),
        child: NavigationBar(
          selectedIndex: _tab.index,
          onDestinationSelected: _select,
          destinations: [
            const NavigationDestination(icon: Icon(Icons.home_outlined), selectedIcon: Icon(Icons.home), label: 'Home'),
            const NavigationDestination(
              icon: Icon(Icons.grid_view_outlined),
              selectedIcon: Icon(Icons.grid_view),
              label: 'Categories',
            ),
            NavigationDestination(
              key: const Key('nav-cart'),
              icon: badged(Icons.shopping_bag_outlined, cartCount),
              selectedIcon: badged(Icons.shopping_bag, cartCount),
              label: 'Cart',
            ),
            NavigationDestination(
              key: const Key('nav-notifications'),
              icon: badged(Icons.notifications_none, unread),
              selectedIcon: badged(Icons.notifications, unread),
              label: 'Alerts',
            ),
            const NavigationDestination(icon: Icon(Icons.person_outline), selectedIcon: Icon(Icons.person), label: 'Account'),
          ],
        ),
      ),
    );
  }
}
