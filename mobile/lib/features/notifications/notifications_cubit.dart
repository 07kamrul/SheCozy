import 'package:equatable/equatable.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import 'package:shecozy_app/core/api.dart';
import 'package:shecozy_app/core/load_status.dart';
import 'package:shecozy_app/core/models.dart';
import 'package:shecozy_app/data/content_repository.dart';

class NotificationsState extends Equatable {
  const NotificationsState({this.status = LoadStatus.initial, this.items = const [], this.unread = 0, this.error});
  final LoadStatus status;
  final List<AppNotification> items;
  final int unread;
  final String? error;

  NotificationsState copyWith({LoadStatus? status, List<AppNotification>? items, int? unread, String? error}) =>
      NotificationsState(
        status: status ?? this.status,
        items: items ?? this.items,
        unread: unread ?? this.unread,
        error: error,
      );

  @override
  List<Object?> get props => [status, items, unread, error];
}

/// In-app notification inbox and the unread badge count.
class NotificationsCubit extends Cubit<NotificationsState> {
  NotificationsCubit(this._repo, {DateTime Function()? clock})
      : _now = clock ?? DateTime.now,
        super(const NotificationsState());
  final NotificationRepository _repo;
  final DateTime Function() _now;

  Future<void> load() async {
    emit(state.copyWith(status: LoadStatus.loading));
    try {
      final page = await _repo.list();
      emit(NotificationsState(status: LoadStatus.success, items: page.items, unread: page.unread));
    } on ApiException catch (e) {
      emit(state.copyWith(status: LoadStatus.failure, error: friendlyError(e)));
    }
  }

  Future<void> markRead(int id) async {
    final target = state.items.where((n) => n.id == id && !n.isRead);
    if (target.isEmpty) return;
    final before = state;
    emit(state.copyWith(
      items: List.unmodifiable([for (final n in state.items) n.id == id ? n.markedRead(_now()) : n]),
      unread: (state.unread - 1).clamp(0, state.unread),
    ));
    try {
      await _repo.markRead(id);
    } on ApiException catch (e) {
      emit(before.copyWith(error: friendlyError(e)));
    }
  }

  Future<void> markAllRead() async {
    final before = state;
    final now = _now();
    emit(state.copyWith(items: List.unmodifiable([for (final n in state.items) n.markedRead(now)]), unread: 0));
    try {
      await _repo.markAllRead();
    } on ApiException catch (e) {
      emit(before.copyWith(error: friendlyError(e)));
    }
  }

  void clear() => emit(const NotificationsState());
}
