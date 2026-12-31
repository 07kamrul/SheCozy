import 'package:material_ui/material_ui.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import 'package:shecozy_app/core/load_status.dart';
import 'package:shecozy_app/core/models.dart';
import 'package:shecozy_app/core/widgets/common.dart';
import 'package:shecozy_app/features/auth/auth_bloc.dart';
import 'package:shecozy_app/features/notifications/notifications_cubit.dart';

/// Notifications tab: inbox with mark-read / mark-all-read.
class NotificationsPage extends StatelessWidget {
  const NotificationsPage({super.key});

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
            title: const Text('Notifications'),
            actions: [
              if (signedIn && state.unread > 0)
                TextButton(onPressed: cubit.markAllRead, child: const Text('Mark all read')),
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
        return RefreshIndicator(
          onRefresh: cubit.load,
          child: ListView.separated(
            itemCount: state.items.length,
            separatorBuilder: (_, _) => const Divider(height: 1),
            itemBuilder: (context, i) => _NotificationTile(notification: state.items[i]),
          ),
        );
    }
  }
}

class _NotificationTile extends StatelessWidget {
  const _NotificationTile({required this.notification});
  final AppNotification notification;

  @override
  Widget build(BuildContext context) {
    final n = notification;
    final theme = Theme.of(context);
    return ListTile(
      tileColor: n.isRead ? null : theme.colorScheme.primaryContainer.withValues(alpha: 0.3),
      leading: Icon(n.isRead ? Icons.notifications_none : Icons.notifications_active, color: theme.colorScheme.primary),
      title: Text(n.title, style: TextStyle(fontWeight: n.isRead ? FontWeight.normal : FontWeight.bold)),
      subtitle: Text([n.body, dateTime(n.createdAt)].where((s) => s.isNotEmpty).join('\n')),
      isThreeLine: n.createdAt != null,
      onTap: () {
        context.read<NotificationsCubit>().markRead(n.id);
        final route = n.route;
        if (route != null) Navigator.of(context).pushNamed(route);
      },
    );
  }
}
