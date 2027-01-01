import 'package:equatable/equatable.dart';

import 'package:shecozy_app/core/json.dart';

/// What an order would cost, worked out by the server. Amounts are decimal strings, never added up here.
class CheckoutQuote extends Equatable {
  const CheckoutQuote({
    required this.subtotal,
    required this.discountTotal,
    required this.shippingFee,
    required this.grandTotal,
    this.couponError,
  });
  final String subtotal;
  final String discountTotal;
  final String shippingFee;
  final String grandTotal;
  final String? couponError;

  bool get hasDiscount => (num.tryParse(discountTotal) ?? 0) > 0;

  factory CheckoutQuote.fromJson(Json j) => CheckoutQuote(
        subtotal: jStr(j, 'subtotal', '0'),
        discountTotal: jStr(j, 'discount_total', '0'),
        shippingFee: jStr(j, 'shipping_fee', '0'),
        grandTotal: jStr(j, 'grand_total', '0'),
        couponError: jStrOrNull(j, 'coupon_error'),
      );

  @override
  List<Object?> get props => [subtotal, discountTotal, shippingFee, grandTotal, couponError];
}
