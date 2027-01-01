import 'package:equatable/equatable.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import 'package:shecozy_app/core/api.dart';
import 'package:shecozy_app/core/load_status.dart';
import 'package:shecozy_app/core/models.dart';
import 'package:shecozy_app/data/catalog_repository.dart';

class ProductListState extends Equatable {
  const ProductListState({
    required this.query,
    this.status = LoadStatus.initial,
    this.items = const [],
    this.page = 0,
    this.hasMore = false,
    this.isLoadingMore = false,
    this.total = 0,
    this.facets = Facets.empty,
    this.error,
    this.title,
  });
  final ProductQuery query;
  final LoadStatus status;
  final List<ProductCard> items;
  final int page;
  final bool hasMore;
  final bool isLoadingMore;
  final int total;
  final Facets facets;
  final String? error;

  /// The name of the collection, once loaded.
  final String? title;

  ProductListState copyWith({
    ProductQuery? query,
    LoadStatus? status,
    List<ProductCard>? items,
    int? page,
    bool? hasMore,
    bool? isLoadingMore,
    int? total,
    Facets? facets,
    String? Function()? error,
    String? title,
  }) =>
      ProductListState(
        query: query ?? this.query,
        status: status ?? this.status,
        items: items ?? this.items,
        page: page ?? this.page,
        hasMore: hasMore ?? this.hasMore,
        isLoadingMore: isLoadingMore ?? this.isLoadingMore,
        total: total ?? this.total,
        facets: facets ?? this.facets,
        error: error == null ? this.error : error(),
        title: title ?? this.title,
      );

  @override
  List<Object?> get props => [query, status, items, page, hasMore, isLoadingMore, total, facets, error, title];
}

/// Paginated, filterable product listing (category, search results, "more to love").
class ProductListCubit extends Cubit<ProductListState> {
  ProductListCubit(CatalogRepository repo, ProductQuery query)
      : _fetch = ((query, page) => repo.products(query, page: page)),
        super(ProductListState(query: query));

  /// The products of a campaign. They come in the order of the shop, without filters.
  ProductListCubit.collection(CatalogRepository repo, String slug)
      : _fetch = ((_, page) => repo.collection(slug, page: page)),
        super(const ProductListState(query: ProductQuery()));

  final Future<ProductPage> Function(ProductQuery query, int page) _fetch;

  /// Facets from the unfiltered first page, so options do not vanish as filters narrow.
  Facets _baseFacets = Facets.empty;

  Future<void> load() async {
    emit(state.copyWith(status: LoadStatus.loading, error: () => null));
    try {
      final page = await _fetch(state.query, 1);
      if (_baseFacets.isEmpty) _baseFacets = page.facets;
      emit(state.copyWith(
        status: LoadStatus.success,
        items: page.items,
        page: page.page,
        hasMore: page.hasMore,
        total: page.total,
        title: page.title,
        facets: _baseFacets.isEmpty ? page.facets : _baseFacets,
      ));
    } on ApiException catch (e) {
      emit(state.copyWith(status: LoadStatus.failure, error: () => friendlyError(e)));
    }
  }

  /// Appends the next page; no-op while loading or when the list is exhausted.
  Future<void> loadMore() async {
    if (!state.hasMore || state.isLoadingMore || state.status != LoadStatus.success) return;
    emit(state.copyWith(isLoadingMore: true));
    try {
      final page = await _fetch(state.query, state.page + 1);
      emit(state.copyWith(
        items: List.unmodifiable([...state.items, ...page.items]),
        page: page.page,
        hasMore: page.hasMore,
        isLoadingMore: false,
      ));
    } on ApiException {
      // Keep what we have; the user can scroll again to retry.
      emit(state.copyWith(isLoadingMore: false));
    }
  }

  Future<void> applyQuery(ProductQuery query) async {
    if (query == state.query) return;
    emit(state.copyWith(query: query));
    await load();
  }

  Future<void> setSort(SortKey sort) => applyQuery(state.query.copyWith(sort: sort));
}
