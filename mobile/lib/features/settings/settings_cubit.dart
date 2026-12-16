import 'package:flutter_bloc/flutter_bloc.dart';

import 'package:shecozy_app/core/api.dart';
import 'package:shecozy_app/core/models.dart';
import 'package:shecozy_app/data/content_repository.dart';

/// Public storefront settings (WhatsApp number, hotline...). Failures keep defaults.
class SettingsCubit extends Cubit<PublicSettings> {
  SettingsCubit(this._repo) : super(PublicSettings.empty);
  final ContentRepository _repo;

  Future<void> load() async {
    try {
      emit(await _repo.publicSettings());
    } on ApiException {
      // Optional features (e.g. WhatsApp button) simply stay hidden.
    }
  }
}
