import 'package:equatable/equatable.dart';

enum SortKey {
  newest('newest', 'Newest'),
  priceAsc('price_asc', 'Price: low to high'),
  priceDesc('price_desc', 'Price: high to low'),
  bestSelling('best_selling', 'Best selling'),
  rating('rating', 'Top rated');

  const SortKey(this.apiValue, this.label);
  final String apiValue;
  final String label;

  static SortKey parse(String? raw) => values.firstWhere((s) => s.apiValue == raw, orElse: () => newest);
}

/// Immutable filter set for `GET /products`.
class ProductQuery extends Equatable {
  const ProductQuery({
    this.category,
    this.q,
    this.tag,
    this.sizes = const {},
    this.colors = const {},
    this.brands = const {},
    this.priceMin,
    this.priceMax,
    this.inStock = false,
    this.sort = SortKey.newest,
    this.limit = 20,
  });
  final String? category;
  final String? q;
  final String? tag;
  final Set<String> sizes;
  final Set<String> colors;
  final Set<String> brands;
  final int? priceMin;
  final int? priceMax;
  final bool inStock;
  final SortKey sort;
  final int limit;

  /// Number of user-chosen filters (for the filter button badge).
  int get activeFilterCount =>
      sizes.length + colors.length + brands.length + (priceMin != null || priceMax != null ? 1 : 0) + (inStock ? 1 : 0);

  ProductQuery copyWith({
    Set<String>? sizes,
    Set<String>? colors,
    Set<String>? brands,
    int? Function()? priceMin,
    int? Function()? priceMax,
    bool? inStock,
    SortKey? sort,
  }) =>
      ProductQuery(
        category: category,
        q: q,
        tag: tag,
        sizes: sizes ?? this.sizes,
        colors: colors ?? this.colors,
        brands: brands ?? this.brands,
        priceMin: priceMin == null ? this.priceMin : priceMin(),
        priceMax: priceMax == null ? this.priceMax : priceMax(),
        inStock: inStock ?? this.inStock,
        sort: sort ?? this.sort,
        limit: limit,
      );

  /// Clears user filters but keeps the scope (category / search / tag) and sort.
  ProductQuery cleared() => ProductQuery(category: category, q: q, tag: tag, sort: sort, limit: limit);

  Map<String, String> toParams({int page = 1}) {
    String csv(Set<String> s) => (s.toList()..sort()).join(',');
    return {
      'category': ?category,
      if (q != null && q!.isNotEmpty) 'q': q!,
      'tag': ?tag,
      if (sizes.isNotEmpty) 'size': csv(sizes),
      if (colors.isNotEmpty) 'color': csv(colors),
      if (brands.isNotEmpty) 'brand': csv(brands),
      if (priceMin != null) 'price_min': '$priceMin',
      if (priceMax != null) 'price_max': '$priceMax',
      if (inStock) 'in_stock': 'true',
      'sort': sort.apiValue,
      'page': '$page',
      'limit': '$limit',
    };
  }

  @override
  List<Object?> get props => [category, q, tag, sizes, colors, brands, priceMin, priceMax, inStock, sort, limit];
}
