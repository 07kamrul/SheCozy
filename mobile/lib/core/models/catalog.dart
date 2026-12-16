import 'package:equatable/equatable.dart';

import 'package:shecozy_app/core/json.dart';

/// Product tile payload (`ProductCard` schema).
class ProductCard extends Equatable {
  const ProductCard({
    required this.id,
    required this.slug,
    required this.name,
    required this.price,
    this.compareAtPrice,
    this.discountPercent = 0,
    this.imageUrl,
    this.rating = 0,
    this.reviewCount = 0,
    this.inStock = true,
    this.tags = const [],
  });
  final int id;
  final String slug;
  final String name;
  final String price;
  final String? compareAtPrice;
  final int discountPercent;
  final String? imageUrl;
  final double rating;
  final int reviewCount;
  final bool inStock;
  final List<String> tags;

  factory ProductCard.fromJson(Json j) => ProductCard(
        id: jInt(j, 'id'),
        slug: jStr(j, 'slug'),
        name: jStr(j, 'name_en', jStr(j, 'name')),
        price: jStr(j, 'price', jStr(j, 'price_min', '0')),
        compareAtPrice: jStrOrNull(j, 'compare_at_price'),
        discountPercent: jInt(j, 'discount_percent'),
        imageUrl: jStrOrNull(j, 'image_url'),
        rating: jDouble(j, 'avg_rating', jDouble(j, 'rating')),
        reviewCount: jInt(j, 'review_count'),
        inStock: jBool(j, 'in_stock', true),
        tags: jStrings(j['tags']),
      );

  @override
  List<Object?> get props => [id, slug, name, price, compareAtPrice, imageUrl, inStock];
}

/// Category tree node from `GET /categories`.
class Category extends Equatable {
  const Category({
    required this.id,
    required this.slug,
    required this.name,
    this.parentId,
    this.imageUrl,
    this.isFeatured = false,
    this.children = const [],
  });
  final int id;
  final String slug;
  final String name;
  final int? parentId;
  final String? imageUrl;
  final bool isFeatured;
  final List<Category> children;

  factory Category.fromJson(Json j) => Category(
        id: jInt(j, 'id'),
        slug: jStr(j, 'slug'),
        name: jStr(j, 'name_en', jStr(j, 'name')),
        parentId: jIntOrNull(j, 'parent_id'),
        imageUrl: jStrOrNull(j, 'image_url') ?? jStrOrNull(j, 'icon_url'),
        isFeatured: jBool(j, 'is_featured'),
        children: jList(j['children'], Category.fromJson),
      );

  /// Depth-first flattening of a tree.
  static List<Category> flatten(List<Category> roots) =>
      [for (final c in roots) ...[c, ...flatten(c.children)]];

  @override
  List<Object?> get props => [id, slug, name, children];
}

class FacetValue extends Equatable {
  const FacetValue({required this.value, required this.label, this.colorHex, this.count = 0});
  final String value;
  final String label;
  final String? colorHex;
  final int count;

  factory FacetValue.fromJson(Json j) => FacetValue(
        value: jStr(j, 'value', jStr(j, 'slug')),
        label: jStr(j, 'label', jStr(j, 'name')),
        colorHex: jStrOrNull(j, 'color_hex'),
        count: jInt(j, 'count'),
      );

  @override
  List<Object?> get props => [value, label, colorHex, count];
}

/// Filter facets from `meta.facets` of `GET /products`.
class Facets extends Equatable {
  const Facets({this.attributes = const {}, this.brands = const [], this.priceMin, this.priceMax});
  final Map<String, List<FacetValue>> attributes;
  final List<FacetValue> brands;
  final String? priceMin;
  final String? priceMax;

  static const Facets empty = Facets();

  bool get isEmpty => attributes.values.every((v) => v.isEmpty) && brands.isEmpty;

  List<FacetValue> get sizes => attributes['size'] ?? const [];
  List<FacetValue> get colors => attributes['color'] ?? const [];

  factory Facets.fromJson(Json j) {
    final attrs = jMap(j, 'attributes');
    final price = jMap(j, 'price');
    return Facets(
      attributes: Map.unmodifiable({
        for (final e in attrs.entries) e.key: jList(e.value, FacetValue.fromJson),
      }),
      brands: jList(j['brands'], FacetValue.fromJson),
      priceMin: jStrOrNull(price, 'min'),
      priceMax: jStrOrNull(price, 'max'),
    );
  }

  @override
  List<Object?> get props => [attributes, brands, priceMin, priceMax];
}

class ProductSuggestion extends Equatable {
  const ProductSuggestion({required this.slug, required this.name, this.imageUrl, this.price, this.score});
  final String slug;
  final String name;
  final String? imageUrl;
  final String? price;

  /// Similarity score, only present for image-search matches.
  final double? score;

  factory ProductSuggestion.fromJson(Json j) => ProductSuggestion(
        slug: jStr(j, 'slug'),
        name: jStr(j, 'name', jStr(j, 'name_en')),
        imageUrl: jStrOrNull(j, 'image_url'),
        price: jStrOrNull(j, 'price'),
        score: j['score'] is num ? (j['score'] as num).toDouble() : null,
      );

  @override
  List<Object?> get props => [slug, name, imageUrl, price, score];
}

class CategorySuggestion extends Equatable {
  const CategorySuggestion({required this.slug, required this.name});
  final String slug;
  final String name;

  factory CategorySuggestion.fromJson(Json j) => CategorySuggestion(slug: jStr(j, 'slug'), name: jStr(j, 'name'));

  @override
  List<Object?> get props => [slug, name];
}

/// `GET /search/suggest` payload.
class Suggestions extends Equatable {
  const Suggestions({this.products = const [], this.categories = const []});
  final List<ProductSuggestion> products;
  final List<CategorySuggestion> categories;

  static const Suggestions empty = Suggestions();

  bool get isEmpty => products.isEmpty && categories.isEmpty;

  factory Suggestions.fromJson(Json j) => Suggestions(
        products: jList(j['products'], ProductSuggestion.fromJson),
        categories: jList(j['categories'], CategorySuggestion.fromJson),
      );

  @override
  List<Object?> get props => [products, categories];
}
