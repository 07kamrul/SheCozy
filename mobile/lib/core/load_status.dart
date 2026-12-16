import 'package:shecozy_app/core/api.dart';

enum LoadStatus { initial, loading, success, failure }

/// User-facing message for any error thrown by the data layer.
String friendlyError(Object error) => switch (error) {
      ApiException(:final message) => message,
      _ => 'Something went wrong. Please try again.',
    };
