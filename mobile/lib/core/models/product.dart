import 'package:equatable/equatable.dart';

import 'package:shecozy_app/core/json.dart';

class Variant extends Equatable {
  const Variant({
    required this.id,
    required this.label,
    required this.price,
    required this.available,
    this.compareAtPrice,
    this.valueIds = const [],
  });
  final int id;
  final String label;
  final String price;
  final String? compareAtPrice;
  final int available;
  final List<int> valueIds;

  bool get inStock => available > 0;

  factory Variant.fromJson(Json j) => Variant(
        id: jInt(j, 'id'),
        label: jStr(j, 'label'),
        price: jStr(j, 'price', '0'),
        compareAtPrice: jStrOrNull(j, 'compare_at_price'),
        available: j.containsKey('available') ? jInt(j, 'available') : (jBool(j, 'in_stock', true) ? 1 : 0),
        valueIds: List.unmodifiable([
          for (final v in (j['value_ids'] is List ? j['value_ids'] as List : const [])) if (v is num) v.toInt(),
        ]),
      );

  @override
  List<Object?> get props => [id, label, price, available, valueIds];
}

class AttributeValue extends Equatable {
  const AttributeValue({required this.id, required this.label, this.colorHex});
  final int id;
  final String label;
  final String? colorHex;

  factory AttributeValue.fromJson(Json j) => AttributeValue(
        id: jInt(j, 'id'),
        label: jStr(j, 'label_en', jStr(j, 'value')),
        colorHex: jStrOrNull(j, 'color_hex'),
      );

  @override
  List<Object?> get props => [id, label, colorHex];
}

class ProductAttribute extends Equatable {
  const ProductAttribute({required this.id, required this.code, required this.name, this.values = const []});
  final int id;
  final String code;
  final String name;
  final List<AttributeValue> values;

  factory ProductAttribute.fromJson(Json j) => ProductAttribute(
        id: jInt(j, 'id'),
        code: jStr(j, 'code'),
        name: jStr(j, 'name_en', jStr(j, 'code')),
        values: jList(j['values'], AttributeValue.fromJson),
      );

  @override
  List<Object?> get props => [id, code, name, values];
}

class SizeChartTab extends Equatable {
  const SizeChartTab({required this.title, this.columns = const [], this.rows = const [], this.note});
  final String title;
  final List<String> columns;
  final List<List<String>> rows;
  final String? note;

  factory SizeChartTab.fromJson(Json j) => SizeChartTab(
        title: jStr(j, 'title'),
        columns: jStrings(j['columns']),
        rows: List.unmodifiable([
          for (final r in (j['rows'] is List ? j['rows'] as List : const [])) jStrings(r),
        ]),
        note: jStrOrNull(j, 'note'),
      );

  @override
  List<Object?> get props => [title, columns, rows, note];
}

class SizeChart extends Equatable {
  const SizeChart({required this.name, this.tabs = const []});
  final String name;
  final List<SizeChartTab> tabs;

  static SizeChart? fromJsonOrNull(Object? raw) {
    if (raw is! Map<String, dynamic>) return null;
    final tabs = jList(jMap(raw, 'content')['tabs'], SizeChartTab.fromJson);
    return tabs.isEmpty ? null : SizeChart(name: jStr(raw, 'name', 'Size chart'), tabs: tabs);
  }

  @override
  List<Object?> get props => [name, tabs];
}

class ProductDetail extends Equatable {
  const ProductDetail({
    required this.slug,
    required this.name,
    required this.descriptionHtml,
    required this.variants,
    this.id = 0,
    this.brand,
    this.imageUrls = const [],
    this.attributes = const [],
    this.priceMin = '0',
    this.priceMax = '0',
    this.compareAtPrice,
    this.discountPercent = 0,
    this.rating = 0,
    this.reviewCount = 0,
    this.sizeChart,
    this.shortDescription,
  });
  final int id;
  final String slug;
  final String name;
  final String descriptionHtml;
  final String? shortDescription;
  final List<Variant> variants;
  final String? brand;
  final List<String> imageUrls;
  final List<ProductAttribute> attributes;
  final String priceMin;
  final String priceMax;
  final String? compareAtPrice;
  final int discountPercent;
  final double rating;
  final int reviewCount;
  final SizeChart? sizeChart;

  bool get inStock => variants.any((v) => v.available > 0);

  factory ProductDetail.fromJson(Json j) {
    final brand = j['brand'];
    return ProductDetail(
      id: jInt(j, 'id'),
      slug: jStr(j, 'slug'),
      name: jStr(j, 'name_en'),
      descriptionHtml: jStr(j, 'description_html'),
      shortDescription: jStrOrNull(j, 'short_description'),
      brand: brand is Map<String, dynamic> ? jStrOrNull(brand, 'name') : (brand is String ? brand : null),
      imageUrls: List.unmodifiable([
        for (final img in (j['images'] is List ? j['images'] as List : const []))
          if (img is Map<String, dynamic> && img['url'] is String) img['url'] as String,
      ]),
      attributes: jList(j['attributes'], ProductAttribute.fromJson),
      variants: jList(j['variants'], Variant.fromJson),
      priceMin: jStr(j, 'price_min', '0'),
      priceMax: jStr(j, 'price_max', jStr(j, 'price_min', '0')),
      compareAtPrice: jStrOrNull(j, 'compare_at_price'),
      discountPercent: jInt(j, 'discount_percent'),
      rating: jDouble(j, 'avg_rating'),
      reviewCount: jInt(j, 'review_count'),
      sizeChart: SizeChart.fromJsonOrNull(j['size_chart']),
    );
  }

  @override
  List<Object?> get props => [id, slug, name, variants, attributes, imageUrls];
}

/// Picks the variant matching every selected attribute value, or null when the
/// selection is incomplete or no variant has that combination.
Variant? resolveVariant(ProductDetail product, Map<int, int> selected) {
  if (product.attributes.isEmpty) {
    return product.variants.length == 1 ? product.variants.first : null;
  }
  if (selected.length < product.attributes.length) return null;
  for (final v in product.variants) {
    if (selected.values.every(v.valueIds.contains)) return v;
  }
  return null;
}

/// Whether choosing [valueId] can still lead to an in-stock variant.
bool isValueAvailable(ProductDetail product, int valueId) =>
    product.variants.any((v) => v.inStock && v.valueIds.contains(valueId));

class Review extends Equatable {
  const Review({
    required this.id,
    required this.rating,
    required this.authorName,
    this.title,
    this.body,
    this.reply,
    this.isVerified = false,
    this.createdAt,
  });
  final int id;
  final int rating;
  final String authorName;
  final String? title;
  final String? body;
  final String? reply;
  final bool isVerified;
  final DateTime? createdAt;

  factory Review.fromJson(Json j) => Review(
        id: jInt(j, 'id'),
        rating: jInt(j, 'rating'),
        authorName: jStr(j, 'author_name', 'Customer'),
        title: jStrOrNull(j, 'title'),
        body: jStrOrNull(j, 'body'),
        reply: jStrOrNull(j, 'reply'),
        isVerified: jBool(j, 'is_verified_purchase'),
        createdAt: jDate(j, 'created_at'),
      );

  @override
  List<Object?> get props => [id, rating, authorName, title, body, reply];
}

class Question extends Equatable {
  const Question({required this.id, required this.question, this.answer, this.authorName = 'Customer'});
  final int id;
  final String question;
  final String? answer;
  final String authorName;

  factory Question.fromJson(Json j) => Question(
        id: jInt(j, 'id'),
        question: jStr(j, 'question'),
        answer: jStrOrNull(j, 'answer'),
        authorName: jStr(j, 'author_name', 'Customer'),
      );

  @override
  List<Object?> get props => [id, question, answer, authorName];
}
