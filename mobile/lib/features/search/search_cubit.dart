import 'dart:async';

import 'package:equatable/equatable.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import 'package:shecozy_app/core/api.dart';
import 'package:shecozy_app/core/models.dart';
import 'package:shecozy_app/data/catalog_repository.dart';

/// Minimum characters before the backend accepts a suggestion query.
const int kMinSuggestLength = 2;
const Duration kSuggestDebounce = Duration(milliseconds: 300);

class SearchState extends Equatable {
  const SearchState({this.query = '', this.suggestions = Suggestions.empty, this.isLoading = false, this.error});
  final String query;
  final Suggestions suggestions;
  final bool isLoading;
  final String? error;

  @override
  List<Object?> get props => [query, suggestions, isLoading, error];
}

/// Debounced typeahead against `/search/suggest`; stale responses are dropped.
class SearchCubit extends Cubit<SearchState> {
  SearchCubit(this._repo, {this._debounce = kSuggestDebounce}) : super(const SearchState());
  final CatalogRepository _repo;
  final Duration _debounce;
  Timer? _timer;

  void onQueryChanged(String raw) {
    final q = raw.trim();
    _timer?.cancel();
    if (q.length < kMinSuggestLength) {
      emit(SearchState(query: q));
      return;
    }
    emit(SearchState(query: q, suggestions: state.suggestions, isLoading: true));
    _timer = Timer(_debounce, () => _fetch(q));
  }

  Future<void> _fetch(String q) async {
    try {
      final suggestions = await _repo.suggest(q);
      if (isClosed || state.query != q) return;
      emit(SearchState(query: q, suggestions: suggestions));
    } on ApiException catch (e) {
      if (isClosed || state.query != q) return;
      emit(SearchState(query: q, error: e.message));
    }
  }

  @override
  Future<void> close() {
    _timer?.cancel();
    return super.close();
  }
}
