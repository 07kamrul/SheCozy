import 'package:shecozy_app/core/api.dart';
import 'package:shecozy_app/core/json.dart';
import 'package:shecozy_app/core/models.dart';
import 'package:shecozy_app/data/catalog_repository.dart';

/// Order history, detail, cancel/return and guest tracking.
class OrderRepository {
  OrderRepository(this._api);
  final ApiClient _api;

  static String _seg(String code) => Uri.encodeComponent(code);

  /// What [lines] cost when delivered to the area. A coupon that does not work is explained in the answer.
  Future<CheckoutQuote> quote({required int areaId, required List<CartLine> lines, String coupon = '', String? phone}) async =>
      CheckoutQuote.fromJson(await _api.post('/checkout/quote', body: {
        'area_id': areaId,
        'payment_method': 'cod',
        'phone': ?phone,
        if (coupon.isNotEmpty) 'coupon_code': coupon,
        'items': [
          for (final l in lines) {'variant_id': l.variantId, 'qty': l.qty},
        ],
      }) as Json);

  Future<PagedList<OrderSummary>> myOrders({int page = 1}) async {
    final res = await _api.getPage('/me/orders', query: {'page': '$page', 'limit': '20'});
    return PagedList(items: jList(res.items, OrderSummary.fromJson), page: res.page, hasMore: res.hasMore, total: res.total);
  }

  Future<OrderDetail> myOrder(String code) async =>
      OrderDetail.fromJson(await _api.get('/me/orders/${_seg(code)}') as Json);

  Future<OrderDetail> cancel(String code, String reason) async =>
      OrderDetail.fromJson(await _api.post('/me/orders/${_seg(code)}/cancel', body: {'reason': reason}) as Json);

  /// Returns the return-request code.
  Future<String> requestReturn(String code, ReturnRequest request) async {
    final data = await _api.post('/me/orders/${_seg(code)}/returns', body: request.toJson());
    return data is Json ? jStr(data, 'code') : '';
  }

  Future<OrderDetail> track(String code, String phone) async => OrderDetail.fromJson(
        await _api.get('/orders/track', query: {'code': code.trim().toUpperCase(), 'phone': phone.trim()}) as Json,
      );
}
