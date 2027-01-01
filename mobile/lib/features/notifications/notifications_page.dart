import 'package:material_ui/material_ui.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import 'package:shecozy_app/core/load_status.dart';
import 'package:shecozy_app/core/models.dart';
import 'package:shecozy_app/core/widgets/common.dart';
import 'package:shecozy_app/core/widgets/shecozy_chrome.dart';
import 'package:shecozy_app/features/auth/auth_bloc.dart';
import 'package:shecozy_app/features/notifications/notifications_cubit.dart';

enum _AlertFilter { all, unread, orders }

/// Alerts tab: Stitch inbox with filter chips, unread dots, and mark-all-read.
class NotificationsPage extends StatefulWidget {
  const NotificationsPage({super.key});

  @override
  State<NotificationsPage> createState() => _NotificationsPageState();
}

class _NotificationsPageState extends State<NotificationsPage> {
  _AlertFilter _filter = _AlertFilter.all;

  @override
  Widget build(BuildContext context) {
    final signedIn = context.select<AuthBloc, bool>((b) => b.state.isSignedIn);
    return BlocConsumer<NotificationsCubit, NotificationsState>(
      listenWhen: (a, b) => b.error != null && a.error != b.error && b.status == LoadStatus.success,
      listener: (context, state) =>
          ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(state.error ?? ''))),
      builder: (context, state) {
        final cubit = context.read<NotificationsCubit>();
        return Scaffold(
          appBar: AppBar(
            title: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Flexible(child: Text('Alerts', overflow: TextOverflow.ellipsis)),
                if (signedIn && state.unread > 0) ...[
                  const SizedBox(width: 8),
                  StatusPill(label: '${state.unread} new'),
                ],
              ],
            ),
            actions: [
              if (signedIn && state.unread > 0)
                TextButton(
                  onPressed: cubit.markAllRead,
                  child: const Text('Mark all read'),
                ),
            ],
          ),
          body: !signedIn
              ? EmptyView(
                  message: 'Sign in to get order updates and offers.',
                  icon: Icons.notifications_none,
                  action: FilledButton(
                    onPressed: () => Navigator.of(context).pushNamed('/login'),
                    child: const Text('Sign in'),
                  ),
                )
              : _body(context, state, cubit),
        );
      },
    );
  }

  Widget _body(BuildContext context, NotificationsState state, NotificationsCubit cubit) {
    switch (state.status) {
      case LoadStatus.initial:
      case LoadStatus.loading:
        return const Center(child: CircularProgressIndicator());
      case LoadStatus.failure:
        return ErrorView(message: state.error ?? 'Could not load notifications', onRetry: cubit.load);
      case LoadStatus.success:
        if (state.items.isEmpty) {
          return RefreshIndicator(
            onRefresh: cubit.load,
            child: ListView(children: const [
              SizedBox(height: 120),
              EmptyView(message: "You're all caught up.", icon: Icons.notifications_none),
            ]),
          );
        }
        final filtered = switch (_filter) {
          _AlertFilter.all => state.items,
          _AlertFilter.unread => state.items.where((n) => !n.isRead).toList(),
          _AlertFilter.orders =>
            state.items.where((n) => (n.route ?? '').startsWith('/order/')).toList(),
        };
        return RefreshIndicator(
          onRefresh: cubit.load,
          child: ListView(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.only(top: 12, bottom: 24),
            children: [
              FilterChipStrip<_AlertFilter>(
                items: _AlertFilter.values,
                selected: _filter,
                labelOf: (f) => switch (f) {
                  _AlertFilter.all => 'All updates',
                  _AlertFilter.unread => 'Unread',
                  _AlertFilter.orders => 'Orders',
                },
                onSelected: (f) => setState(() => _filter = f),
              ),
              const SizedBox(height: 12),
              if (filtered.isEmpty)
                const Padding(
                  padding: EdgeInsets.all(32),
                  child: EmptyView(message: 'No alerts in this filter.', icon: Icons.notifications_none),
                )
              else
                for (final n in filtered)
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 0, 16, 10),
                    child: _NotificationCard(notification: n),
                  ),
            ],
          ),
        );
    }
  }
}

class _NotificationCard extends StatelessWidget {
  const _NotificationCard({required this.notification});
  final AppNotification notification;

  @override
  Widget build(BuildContext context) {
    final n = notification;
    final theme = Theme.of(context);
    final cs = theme.colorScheme;
    final unread = !n.isRead;

    return SheCozyCard(
      highlighted: unread,
      padding: const EdgeInsets.all(14),
      onTap: () {
        context.read<NotificationsCubit>().markRead(n.id);
        final route = n.route;
        if (route != null) Navigator.of(context).pushNamed(route);
      },
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            width: 40,
            height: 40,
            decoration: BoxDecoration(
              color: unread ? cs.secondaryContainer : cs.surfaceContainer,
              borderRadius: BorderRadius.circular(12),
            ),
            child: Icon(
              unread ? Icons.notifications_active_outlined : Icons.notifications_none,
              size: 20,
              color: unread ? cs.onSecondaryContainer : cs.onSurfaceVariant,
            ),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        n.title,
                        style: theme.textTheme.titleMedium?.copyWith(
                          fontWeight: unread ? FontWeight.w600 : FontWeight.w500,
                        ),
                      ),
                    ),
                    if (unread)
                      Container(
                        width: 8,
                        height: 8,
                        margin: const EdgeInsets.only(left: 8),
                        decoration: BoxDecoration(color: cs.primary, shape: BoxShape.circle),
                      ),
                  ],
                ),
                if (n.body.isNotEmpty) ...[
                  const SizedBox(height: 4),
                  Text(n.body, style: theme.textTheme.bodyMedium?.copyWith(color: cs.onSurfaceVariant)),
                ],
                if (n.createdAt != null) ...[
                  const SizedBox(height: 6),
                  Text(dateTime(n.createdAt), style: theme.textTheme.bodySmall),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }
}
