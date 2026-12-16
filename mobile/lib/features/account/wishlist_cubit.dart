import 'package:equatable/equatable.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import 'package:shecozy_app/core/api.dart';
import 'package:shecozy_app/core/load_status.dart';
import 'package:shecozy_app/core/models.dart';
import 'package:shecozy_app/data/account_repository.dart';

class WishlistState extends Equatable {
  const WishlistState({this.status = LoadStatus.initial, this.items = const [], this.error});
  final LoadStatus status;
  final List<ProductCard> items;
  final String? error;

  Set<int> get ids => {for (final p in items) p.id};
  bool contains(int productId) => items.any((p) => p.id == productId);

  @override
  List<Object?> get props => [status, items, error];
}

/// Signed-in wishlist with optimistic heart toggles (rolled back on failure).
class WishlistCubit extends Cubit<WishlistState> {
  WishlistCubit(this._repo) : super(const WishlistState());
  final AccountRepository _repo;

  Future<void> load() async {
    emit(WishlistState(status: LoadStatus.loading, items: state.items));
    try {
      emit(WishlistState(status: LoadStatus.success, items: await _repo.wishlist()));
    } on ApiException catch (e) {
      emit(WishlistState(status: LoadStatus.failure, items: state.items, error: friendlyError(e)));
    }
  }

  /// Returns null on success or a user-facing error message.
  Future<String?> toggle(ProductCard product) async {
    final before = state.items;
    final adding = !state.contains(product.id);
    emit(WishlistState(
      status: state.status,
      items: List.unmodifiable(adding ? [product, ...before] : before.where((p) => p.id != product.id)),
    ));
    try {
      if (adding) {
        await _repo.addToWishlist(product.id);
      } else {
        await _repo.removeFromWishlist(product.id);
      }
      return null;
    } on ApiException catch (e) {
      emit(WishlistState(status: state.status, items: before, error: friendlyError(e)));
      return friendlyError(e);
    }
  }

  void clear() => emit(const WishlistState());
}
