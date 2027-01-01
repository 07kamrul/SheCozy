import 'package:material_ui/material_ui.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import 'package:shecozy_app/app/theme.dart';
import 'package:shecozy_app/core/widgets/shecozy_chrome.dart';
import 'package:shecozy_app/features/account/wishlist_cubit.dart';
import 'package:shecozy_app/features/auth/auth_bloc.dart';

/// Account tab: Stitch editorial signed-in & signed-out views with grouped menu cards.
class AccountPage extends StatelessWidget {
  const AccountPage({super.key});

  static const List<(String, String, IconData)> _infoPages = [
    ('Size guide', 'size-guide', Icons.straighten),
    ('Return policy', 'return-policy', Icons.assignment_return_outlined),
    ('About us', 'about-us', Icons.info_outline),
    ('Privacy policy', 'privacy-policy', Icons.privacy_tip_outlined),
    ('Terms & conditions', 'terms', Icons.gavel_outlined),
  ];

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthBloc>().state;
    final wishlistCount = context.select<WishlistCubit, int>((c) => c.state.items.length);
    final nav = Navigator.of(context);
    final cs = Theme.of(context).colorScheme;
    final theme = Theme.of(context);

    Widget menuRow(String title, IconData icon, String route, {String? badge}) => ListTile(
          leading: Container(
            width: 36,
            height: 36,
            decoration: BoxDecoration(color: cs.surfaceContainerLow, shape: BoxShape.circle),
            child: Icon(icon, color: cs.primary, size: 19),
          ),
          title: Text(title, style: theme.textTheme.bodyLarge),
          trailing: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (badge != null) ...[
                StatusPill(label: badge, tone: StatusPillTone.primary),
                const SizedBox(width: 6),
              ],
              Icon(Icons.chevron_right, color: cs.onSurfaceVariant),
            ],
          ),
          onTap: () => nav.pushNamed(route),
        );

    return Scaffold(
      appBar: AppBar(
        title: const Text('Account'),
        actions: [
          Padding(
            padding: const EdgeInsets.only(right: 12),
            child: OutlinedButton.icon(
              style: OutlinedButton.styleFrom(
                minimumSize: const Size(0, 36),
                padding: const EdgeInsets.symmetric(horizontal: 12),
              ),
              onPressed: () => nav.pushNamed('/track'),
              icon: const Icon(Icons.local_shipping_outlined, size: 16),
              label: const Text('Track order'),
            ),
          ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 28),
        children: [
          if (auth.isSignedIn) ...[
            Container(
              padding: const EdgeInsets.all(18),
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(20),
                gradient: LinearGradient(
                  colors: [cs.primary, cs.primaryContainer],
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                ),
                boxShadow: [
                  BoxShadow(
                    color: context.cozy.ambientShadow,
                    blurRadius: 18,
                    offset: const Offset(0, 8),
                  ),
                ],
              ),
              child: Row(
                children: [
                  Container(
                    width: 52,
                    height: 52,
                    decoration: BoxDecoration(
                      color: cs.onPrimary.withValues(alpha: 0.16),
                      shape: BoxShape.circle,
                      border: Border.all(color: cs.onPrimary.withValues(alpha: 0.3)),
                    ),
                    child: Center(
                      child: Text(
                        'S',
                        style: theme.textTheme.headlineMedium?.copyWith(color: cs.onPrimary),
                      ),
                    ),
                  ),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'SheCozy Member',
                          style: theme.textTheme.titleMedium?.copyWith(color: cs.onPrimary),
                        ),
                        if (auth.phone != null) ...[
                          const SizedBox(height: 3),
                          Text(
                            auth.phone!,
                            style: SheCozyTheme.mono(context, color: cs.onPrimaryContainer),
                          ),
                        ],
                      ],
                    ),
                  ),
                  const StatusPill(label: 'Verified', tone: StatusPillTone.success),
                ],
              ),
            ),
            const SizedBox(height: 20),
            Text('Orders & saved', style: theme.textTheme.titleMedium),
            const SizedBox(height: 8),
            SheCozyCard(
              padding: EdgeInsets.zero,
              child: Column(
                children: [
                  menuRow('Profile', Icons.badge_outlined, '/profile'),
                  const Divider(),
                  menuRow('My orders', Icons.receipt_long_outlined, '/orders'),
                  const Divider(),
                  menuRow(
                    'Wishlist',
                    Icons.favorite_border,
                    '/wishlist',
                    badge: wishlistCount > 0 ? '$wishlistCount' : null,
                  ),
                  const Divider(),
                  menuRow('Addresses', Icons.location_on_outlined, '/addresses'),
                  const Divider(),
                  menuRow('Track an order', Icons.local_shipping_outlined, '/track'),
                ],
              ),
            ),
          ] else ...[
            SheCozyCard(
              padding: const EdgeInsets.all(18),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text('Welcome to SheCozy', style: theme.textTheme.headlineMedium),
                  const SizedBox(height: 6),
                  Text(
                    'Sign in to track orders, save addresses and keep a wishlist.',
                    style: theme.textTheme.bodyMedium?.copyWith(color: cs.onSurfaceVariant),
                  ),
                  const SizedBox(height: 16),
                  FilledButton(onPressed: () => nav.pushNamed('/login'), child: const Text('Sign in')),
                ],
              ),
            ),
            const SizedBox(height: 12),
            SheCozyCard(
              padding: EdgeInsets.zero,
              child: menuRow('Track an order', Icons.local_shipping_outlined, '/track'),
            ),
          ],
          const SizedBox(height: 20),
          Text('Fit, care & policies', style: theme.textTheme.titleMedium),
          const SizedBox(height: 8),
          SheCozyCard(
            padding: EdgeInsets.zero,
            child: Column(
              children: [
                menuRow('Blog', Icons.article_outlined, '/blog'),
                const Divider(),
                menuRow('FAQ', Icons.help_outline, '/faq'),
                for (final (title, slug, icon) in _infoPages) ...[
                  const Divider(),
                  menuRow(title, icon, '/page/$slug'),
                ],
              ],
            ),
          ),
          if (auth.isSignedIn) ...[
            const SizedBox(height: 20),
            OutlinedButton.icon(
              style: OutlinedButton.styleFrom(
                foregroundColor: cs.error,
                side: BorderSide(color: cs.error.withValues(alpha: 0.4)),
              ),
              onPressed: () => context.read<AuthBloc>().add(const AuthLoggedOut()),
              icon: const Icon(Icons.logout, size: 18),
              label: const Text('Sign out'),
            ),
          ],
        ],
      ),
    );
  }
}
