import 'package:equatable/equatable.dart';

import 'package:shecozy_app/core/json.dart';

/// Statuses a customer may cancel online (mirrors backend `CUSTOMER_CANCELLABLE`).
const Set<String> kCustomerCancellable = {'pending', 'confirmed'};

/// Happy-path order lifecycle used to draw the progress timeline.
const List<String> kOrderFlow = ['pending', 'confirmed', 'processing', 'shipped', 'delivered'];

class OrderSummary extends Equatable {
  const OrderSummary({
    required this.code,
    required this.status,
    required this.grandTotal,
    required this.createdAt,
    this.paymentStatus = '',
    this.itemCount = 0,
    this.firstImage,
  });
  final String code;
  final String status;
  final String paymentStatus;
  final String grandTotal;
  final String createdAt;
  final int itemCount;
  final String? firstImage;

  factory OrderSummary.fromJson(Json j) => OrderSummary(
        code: jStr(j, 'code'),
        status: jStr(j, 'status'),
        paymentStatus: jStr(j, 'payment_status'),
        grandTotal: jStr(j, 'grand_total', '0'),
        createdAt: jStr(j, 'created_at'),
        itemCount: jInt(j, 'item_count'),
        firstImage: jStrOrNull(j, 'first_image'),
      );

  @override
  List<Object?> get props => [code, status, paymentStatus, grandTotal, createdAt, itemCount];
}

class OrderItem extends Equatable {
  const OrderItem({
    required this.id,
    required this.productName,
    required this.productSlug,
    required this.variantLabel,
    required this.unitPrice,
    required this.qty,
    required this.lineTotal,
    this.imageUrl,
  });
  final int id;
  final String productName;
  final String productSlug;
  final String variantLabel;
  final String unitPrice;
  final int qty;
  final String lineTotal;
  final String? imageUrl;

  factory OrderItem.fromJson(Json j) => OrderItem(
        id: jInt(j, 'id'),
        productName: jStr(j, 'product_name'),
        productSlug: jStr(j, 'product_slug'),
        variantLabel: jStr(j, 'variant_label'),
        unitPrice: jStr(j, 'unit_price', '0'),
        qty: jInt(j, 'qty', 1),
        lineTotal: jStr(j, 'line_total', '0'),
        imageUrl: jStrOrNull(j, 'image_url'),
      );

  @override
  List<Object?> get props => [id, productName, variantLabel, unitPrice, qty];
}

class StatusEvent extends Equatable {
  const StatusEvent({required this.toStatus, this.fromStatus, this.note, this.createdAt});
  final String? fromStatus;
  final String toStatus;
  final String? note;
  final DateTime? createdAt;

  factory StatusEvent.fromJson(Json j) => StatusEvent(
        fromStatus: jStrOrNull(j, 'from_status'),
        toStatus: jStr(j, 'to_status'),
        note: jStrOrNull(j, 'note'),
        createdAt: jDate(j, 'created_at'),
      );

  @override
  List<Object?> get props => [fromStatus, toStatus, note, createdAt];
}

class Shipment extends Equatable {
  const Shipment({required this.courier, required this.status, this.trackingCode});
  final String courier;
  final String status;
  final String? trackingCode;

  factory Shipment.fromJson(Json j) => Shipment(
        courier: jStr(j, 'courier'),
        status: jStr(j, 'status'),
        trackingCode: jStrOrNull(j, 'tracking_code'),
      );

  @override
  List<Object?> get props => [courier, status, trackingCode];
}

/// Full order (`/me/orders/{code}`) or the public tracking view (`/orders/track`).
class OrderDetail extends Equatable {
  const OrderDetail({
    required this.code,
    required this.status,
    required this.grandTotal,
    this.paymentStatus = '',
    this.paymentMethod = '',
    this.subtotal = '0',
    this.discountTotal = '0',
    this.shippingFee = '0',
    this.address = '',
    this.createdAt,
    this.items = const [],
    this.history = const [],
    this.shipments = const [],
  });
  final String code;
  final String status;
  final String paymentStatus;
  final String paymentMethod;
  final String subtotal;
  final String discountTotal;
  final String shippingFee;
  final String grandTotal;
  final String address;
  final DateTime? createdAt;
  final List<OrderItem> items;
  final List<StatusEvent> history;
  final List<Shipment> shipments;

  bool get canCancel => kCustomerCancellable.contains(status) && paymentStatus != 'paid';
  /// An order is "returned" as soon as one piece came back; the others can still follow. A parcel that never
  /// arrived is "returned" too, but has nothing to send back. The server checks the time limit.
  bool get canRequestReturn =>
      status == 'delivered' || (status == 'returned' && history.any((e) => e.toStatus == 'delivered'));

  factory OrderDetail.fromJson(Json j) => OrderDetail(
        code: jStr(j, 'code'),
        status: jStr(j, 'status'),
        paymentStatus: jStr(j, 'payment_status'),
        paymentMethod: jStr(j, 'payment_method'),
        subtotal: jStr(j, 'subtotal', '0'),
        discountTotal: jStr(j, 'discount_total', '0'),
        shippingFee: jStr(j, 'shipping_fee', '0'),
        grandTotal: jStr(j, 'grand_total', '0'),
        address: jStr(j, 'address_text', jStr(j, 'address_hint')),
        createdAt: jDate(j, 'created_at'),
        items: jList(j['items'], OrderItem.fromJson),
        history: jList(j['history'], StatusEvent.fromJson),
        shipments: jList(j['shipments'], Shipment.fromJson),
      );

  @override
  List<Object?> get props => [code, status, paymentStatus, grandTotal, items, history];
}

enum ReturnType { returnItem, exchange }

enum ReturnReason { damaged, wrongItem, wrongSize, other }

/// Body for `POST /me/orders/{code}/returns`.
class ReturnRequest extends Equatable {
  const ReturnRequest({required this.type, required this.reason, required this.lines, this.description});
  final ReturnType type;
  final ReturnReason reason;
  final String? description;

  /// order_item_id → qty
  final Map<int, int> lines;

  Json toJson() => {
        'type': type == ReturnType.exchange ? 'exchange' : 'return',
        'reason': switch (reason) {
          ReturnReason.damaged => 'damaged',
          ReturnReason.wrongItem => 'wrong_item',
          ReturnReason.wrongSize => 'wrong_size',
          ReturnReason.other => 'other',
        },
        if (description != null && description!.isNotEmpty) 'description': description,
        'lines': [
          for (final e in lines.entries) {'order_item_id': e.key, 'qty': e.value},
        ],
      };

  @override
  List<Object?> get props => [type, reason, description, lines];
}
