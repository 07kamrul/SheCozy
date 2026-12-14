/// Parsers for the storefront API payloads the app consumes.
library;


class ProductCard {
  ProductCard({
    required this.slug,
    required this.name,
    required this.priceMin,
    this.priceMax,
    this.imageUrl,
    this.rating = 0,
  });
  final String slug;
  final String name;
  final String priceMin;
  final String? priceMax;
  final String? imageUrl;
  final double rating;

  factory ProductCard.fromJson(Map<String, dynamic> j) => ProductCard(
        slug: j['slug'] as String,
        name: j['name_en'] as String,
        priceMin: '${j['price_min']}',
        priceMax: j['price_max'] == null ? null : '${j['price_max']}',
        imageUrl: j['image_url'] as String?,
        rating: (j['rating'] as num?)?.toDouble() ?? 0,
      );
}

class Variant {
  Variant({required this.id, required this.label, required this.price, required this.available});
  final int id;
  final String label;
  final String price;
  final int available;

  factory Variant.fromJson(Map<String, dynamic> j) => Variant(
        id: j['id'] as int,
        label: (j['label'] as String?) ?? '',
        price: '${j['price']}',
        available: (j['available'] as num?)?.toInt() ?? 1,
      );
}

class ProductDetail {
  ProductDetail({
    required this.slug,
    required this.name,
    required this.descriptionHtml,
    required this.variants,
    this.brand,
    this.imageUrls = const [],
  });
  final String slug;
  final String name;
  final String descriptionHtml;
  final List<Variant> variants;
  final String? brand;
  final List<String> imageUrls;

  bool get inStock => variants.any((v) => v.available > 0);

  factory ProductDetail.fromJson(Map<String, dynamic> j) => ProductDetail(
        slug: j['slug'] as String,
        name: j['name_en'] as String,
        descriptionHtml: (j['description_html'] as String?) ?? '',
        brand: j['brand'] as String?,
        imageUrls: [
          for (final img in (j['images'] as List<dynamic>? ?? [])) (img as Map<String, dynamic>)['url'] as String,
        ],
        variants: [for (final v in (j['variants'] as List<dynamic>? ?? [])) Variant.fromJson(v as Map<String, dynamic>)],
      );
}

class CartLine {
  CartLine({required this.variantId, required this.title, required this.price, required this.qty});
  final int variantId;
  final String title;
  final String price;
  final int qty;

  double get lineTotal => double.parse(price) * qty;

  CartLine copyWith({int? qty}) => CartLine(variantId: variantId, title: title, price: price, qty: qty ?? this.qty);

  Map<String, dynamic> toJson() => {'variant_id': variantId, 'title': title, 'price': price, 'qty': qty};

  factory CartLine.fromJson(Map<String, dynamic> j) => CartLine(
        variantId: j['variant_id'] as int,
        title: j['title'] as String,
        price: j['price'] as String,
        qty: j['qty'] as int,
      );
}

class OrderSummary {
  OrderSummary({required this.code, required this.status, required this.grandTotal, required this.createdAt});
  final String code;
  final String status;
  final String grandTotal;
  final String createdAt;

  factory OrderSummary.fromJson(Map<String, dynamic> j) => OrderSummary(
        code: j['code'] as String,
        status: j['status'] as String,
        grandTotal: '${j['grand_total']}',
        createdAt: (j['created_at'] as String?) ?? '',
      );
}

/// ৳ formatting without decimals when whole.
String taka(String amount) {
  final value = double.tryParse(amount) ?? 0;
  return value == value.roundToDouble() ? '৳${value.toStringAsFixed(0)}' : '৳${value.toStringAsFixed(2)}';
}
