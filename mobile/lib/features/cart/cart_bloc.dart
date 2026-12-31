import 'dart:async';
import 'dart:convert';

import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:shecozy_app/core/idempotency.dart';
import 'package:shecozy_app/core/models.dart';

/// Events for [CartBloc].
sealed class CartEvent {
  const CartEvent();
}

class CartItemAdded extends CartEvent {
  const CartItemAdded(this.line);
  final CartLine line;
}

class CartQtyChanged extends CartEvent {
  const CartQtyChanged(this.variantId, this.qty);
  final int variantId;
  final int qty;
}

class CartLineRemoved extends CartEvent {
  const CartLineRemoved(this.variantId);
  final int variantId;
}

class CartCleared extends CartEvent {
  const CartCleared();
}

/// Immutable cart state.
class CartState {
  const CartState({this.lines = const [], this.loaded = false});
  final List<CartLine> lines;
  final bool loaded;

  double get subtotal => lines.fold(0, (sum, l) => sum + l.lineTotal);
  int get itemCount => lines.fold(0, (sum, l) => sum + l.qty);

  CartState copyWith({List<CartLine>? lines, bool? loaded}) =>
      CartState(lines: lines ?? this.lines, loaded: loaded ?? this.loaded);
}

/// Cart with SharedPreferences persistence; quantities clamp to 1..10 like the API.
class CartBloc extends Bloc<CartEvent, CartState> {
  CartBloc({required this._prefs}) : super(const CartState()) {
    on<CartItemAdded>(_onAdded);
    on<CartQtyChanged>(_onQtyChanged);
    on<CartLineRemoved>(_onRemoved);
    on<CartCleared>(_onCleared);
    _restore();
  }

  static const String _storageKey = 'cart_v1';
  static const String _orderKeyKey = 'cart_order_key_v1';
  static const int maxQty = 10;
  final SharedPreferences _prefs;

  /// The same for every try to order this bag, also after leaving the checkout or restarting the app: when an
  /// answer gets lost, trying again must not order twice. Emptying the bag ends it.
  String get orderKey {
    final saved = _prefs.getString(_orderKeyKey);
    if (saved != null) return saved;
    final key = newIdempotencyKey();
    unawaited(_prefs.setString(_orderKeyKey, key));
    return key;
  }

  void _restore() {
    final raw = _prefs.getString(_storageKey);
    if (raw != null) {
      try {
        final decoded = jsonDecode(raw) as List<dynamic>;
        final lines = [
          for (final j in decoded) CartLine.fromJson(j as Map<String, dynamic>),
        ];
        // ignore: invalid_use_of_visible_for_testing_member
    emit(CartState(lines: lines, loaded: true));
        return;
      } on FormatException {
        // Corrupt cart data: start fresh rather than crash.
      }
    }
    // ignore: invalid_use_of_visible_for_testing_member
    emit(state.copyWith(loaded: true));
  }

  /// Persistence is fire-and-forget; state changes never wait on disk.
  void _persist(List<CartLine> lines) {
    unawaited(
      _prefs.setString(_storageKey, jsonEncode([for (final l in lines) l.toJson()])),
    );
  }

  void _onAdded(CartItemAdded event, Emitter<CartState> emit) {
    final existing = state.lines.indexWhere((l) => l.variantId == event.line.variantId);
    final lines = [...state.lines];
    if (existing >= 0) {
      final qty = (lines[existing].qty + event.line.qty).clamp(1, maxQty);
      lines[existing] = lines[existing].copyWith(qty: qty);
    } else {
      lines.add(event.line);
    }
    emit(state.copyWith(lines: lines));
    _persist(lines);
  }

  void _onQtyChanged(CartQtyChanged event, Emitter<CartState> emit) {
    final qty = event.qty.clamp(1, maxQty);
    final lines = [
      for (final l in state.lines)
        if (l.variantId == event.variantId) l.copyWith(qty: qty) else l,
    ];
    emit(state.copyWith(lines: lines));
    _persist(lines);
  }

  void _onRemoved(CartLineRemoved event, Emitter<CartState> emit) {
    final lines = state.lines.where((l) => l.variantId != event.variantId).toList();
    emit(state.copyWith(lines: lines));
    _persist(lines);
  }

  void _onCleared(CartCleared event, Emitter<CartState> emit) {
    unawaited(_prefs.remove(_orderKeyKey));
    emit(state.copyWith(lines: const []));
    _persist(const []);
  }
}
