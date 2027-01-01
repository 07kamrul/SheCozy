import 'dart:async';

import 'package:equatable/equatable.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import 'package:shecozy_app/core/api.dart';
import 'package:shecozy_app/core/load_status.dart';
import 'package:shecozy_app/core/models.dart';
import 'package:shecozy_app/data/order_repository.dart';

/// Waits for the shopper to stop typing before asking the server.
const Duration kQuoteDelay = Duration(milliseconds: 300);

class QuoteState extends Equatable {
  const QuoteState({this.status = LoadStatus.initial, this.quote, this.error});
  final LoadStatus status;

  /// Only set while it belongs to what is in the form now.
  final CheckoutQuote? quote;
  final String? error;

  @override
  List<Object?> get props => [status, quote, error];
}

/// The total of the checkout, asked again whenever the area, the bag or the coupon changes.
class QuoteCubit extends Cubit<QuoteState> {
  QuoteCubit(this._repo) : super(const QuoteState());
  final OrderRepository _repo;
  Timer? _timer;
  int _latest = 0;

  void refresh({required int? areaId, required List<CartLine> lines, String coupon = '', String? phone}) {
    _timer?.cancel();
    final request = ++_latest;
    if (areaId == null || lines.isEmpty) {
      emit(const QuoteState());
      return;
    }
    emit(const QuoteState(status: LoadStatus.loading));
    _timer = Timer(kQuoteDelay, () => _load(request, areaId, lines, coupon, phone));
  }

  Future<void> _load(int request, int areaId, List<CartLine> lines, String coupon, String? phone) async {
    QuoteState next;
    try {
      final quote = await _repo.quote(areaId: areaId, lines: lines, coupon: coupon, phone: phone);
      next = QuoteState(status: LoadStatus.success, quote: quote);
    } on ApiException catch (e) {
      next = QuoteState(status: LoadStatus.failure, error: e.message);
    }
    // An answer to an older question would show the wrong total.
    if (!isClosed && request == _latest) emit(next);
  }

  @override
  Future<void> close() {
    _timer?.cancel();
    return super.close();
  }
}
