import 'package:equatable/equatable.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import 'package:shecozy_app/core/api.dart';
import 'package:shecozy_app/core/load_status.dart';
import 'package:shecozy_app/core/models.dart';
import 'package:shecozy_app/data/catalog_repository.dart';

class HomeState extends Equatable {
  const HomeState({
    this.status = LoadStatus.initial,
    this.payload = const HomePayload(),
    this.categories = const [],
    this.generation = 0,
    this.error,
  });
  final LoadStatus status;
  final HomePayload payload;
  final List<Category> categories;

  /// Bumped on every refresh so section widgets reload their products.
  final int generation;
  final String? error;

  /// Featured categories, falling back to the top level of the tree.
  List<Category> get tileCategories {
    final featured = Category.flatten(categories).where((c) => c.isFeatured).toList();
    return featured.isNotEmpty ? featured : categories;
  }

  @override
  List<Object?> get props => [status, payload, categories, generation, error];
}

/// Loads `/home` (+ category tree for tiles); sections fetch their own products.
class HomeCubit extends Cubit<HomeState> {
  HomeCubit(this._repo) : super(const HomeState());
  final CatalogRepository _repo;

  Future<void> load() async {
    if (state.status != LoadStatus.success) {
      emit(HomeState(status: LoadStatus.loading, generation: state.generation));
    }
    try {
      final results = await Future.wait([_repo.home(), _categoriesOrEmpty()]);
      emit(HomeState(
        status: LoadStatus.success,
        payload: results[0] as HomePayload,
        categories: results[1] as List<Category>,
        generation: state.generation + 1,
      ));
    } on ApiException catch (e) {
      emit(HomeState(
        status: state.status == LoadStatus.success ? LoadStatus.success : LoadStatus.failure,
        payload: state.payload,
        categories: state.categories,
        generation: state.generation,
        error: friendlyError(e),
      ));
    }
  }

  /// Category tiles are optional; never fail the whole home screen for them.
  Future<List<Category>> _categoriesOrEmpty() async {
    try {
      return await _repo.categories(refresh: true);
    } on ApiException {
      return const [];
    }
  }
}
