import 'package:equatable/equatable.dart';

import 'package:shecozy_app/core/json.dart';

/// A locally persisted cart line; synced to a server cart at checkout.
class CartLine extends Equatable {
  const CartLine({
    required this.variantId,
    required this.title,
    required this.price,
    required this.qty,
    this.imageUrl,
    this.variantLabel,
  });

  final int variantId;
  final String title;
  final String price;
  final int qty;
  final String? imageUrl;
  final String? variantLabel;

  double get lineTotal => (double.tryParse(price) ?? 0) * qty;

  CartLine copyWith({int? qty, String? imageUrl, String? variantLabel}) => CartLine(
        variantId: variantId,
        title: title,
        price: price,
        qty: qty ?? this.qty,
        imageUrl: imageUrl ?? this.imageUrl,
        variantLabel: variantLabel ?? this.variantLabel,
      );

  Json toJson() => {
        'variant_id': variantId,
        'title': title,
        'price': price,
        'qty': qty,
        if (imageUrl != null) 'image_url': imageUrl,
        if (variantLabel != null) 'variant_label': variantLabel,
      };

  factory CartLine.fromJson(Json j) => CartLine(
        variantId: jInt(j, 'variant_id'),
        title: jStr(j, 'title'),
        price: jStr(j, 'price', '0'),
        qty: jInt(j, 'qty', 1),
        imageUrl: jStrOrNull(j, 'image_url'),
        variantLabel: jStrOrNull(j, 'variant_label'),
      );

  @override
  List<Object?> get props => [variantId, title, price, qty, imageUrl, variantLabel];
}
