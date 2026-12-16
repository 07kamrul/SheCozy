import 'package:equatable/equatable.dart';

import 'package:shecozy_app/core/json.dart';

/// A locally persisted cart line; synced to a server cart at checkout.
class CartLine extends Equatable {
  const CartLine({required this.variantId, required this.title, required this.price, required this.qty});
  final int variantId;
  final String title;
  final String price;
  final int qty;

  double get lineTotal => (double.tryParse(price) ?? 0) * qty;

  CartLine copyWith({int? qty}) => CartLine(variantId: variantId, title: title, price: price, qty: qty ?? this.qty);

  Json toJson() => {'variant_id': variantId, 'title': title, 'price': price, 'qty': qty};

  factory CartLine.fromJson(Json j) => CartLine(
        variantId: jInt(j, 'variant_id'),
        title: jStr(j, 'title'),
        price: jStr(j, 'price', '0'),
        qty: jInt(j, 'qty', 1),
      );

  @override
  List<Object?> get props => [variantId, title, price, qty];
}
