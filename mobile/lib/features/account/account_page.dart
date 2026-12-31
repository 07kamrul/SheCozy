import 'package:material_ui/material_ui.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import 'package:shecozy_app/features/auth/auth_bloc.dart';

/// Account tab: sign-in entry or the customer menu, plus help & info links.
class AccountPage extends StatelessWidget {
  const AccountPage({super.key});

  static const List<(String, String, IconData)> _infoPages = [
    ('About us', 'about-us', Icons.info_outline),
    ('Size guide', 'size-guide', Icons.straighten),
    ('Return policy', 'return-policy', Icons.assignment_return_outlined),
    ('Privacy policy', 'privacy-policy', Icons.privacy_tip_outlined),
    ('Terms & conditions', 'terms', Icons.gavel_outlined),
  ];

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthBloc>().state;
    final nav = Navigator.of(context);
    Widget link(String title, IconData icon, String route) =>
        ListTile(leading: Icon(icon), title: Text(title), trailing: const Icon(Icons.chevron_right), onTap: () => nav.pushNamed(route));

    return Scaffold(
      appBar: AppBar(title: const Text('Account')),
      body: ListView(
        children: [
          if (auth.isSignedIn) ...[
            ListTile(
              leading: const CircleAvatar(child: Icon(Icons.person)),
              title: const Text('Signed in'),
              subtitle: auth.phone == null ? null : Text(auth.phone!),
            ),
            link('Profile', Icons.badge_outlined, '/profile'),
            link('My orders', Icons.receipt_long_outlined, '/orders'),
            link('Addresses', Icons.location_on_outlined, '/addresses'),
            link('Wishlist', Icons.favorite_border, '/wishlist'),
          ] else
            Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Text('Sign in to track orders, save addresses and keep a wishlist.'),
                  const SizedBox(height: 12),
                  FilledButton(onPressed: () => nav.pushNamed('/login'), child: const Text('Sign in')),
                ],
              ),
            ),
          link('Track an order', Icons.local_shipping_outlined, '/track'),
          const Divider(),
          link('Blog', Icons.article_outlined, '/blog'),
          link('FAQ', Icons.help_outline, '/faq'),
          for (final (title, slug, icon) in _infoPages) link(title, icon, '/page/$slug'),
          if (auth.isSignedIn) ...[
            const Divider(),
            ListTile(
              leading: const Icon(Icons.logout),
              title: const Text('Sign out'),
              onTap: () => context.read<AuthBloc>().add(const AuthLoggedOut()),
            ),
          ],
        ],
      ),
    );
  }
}
