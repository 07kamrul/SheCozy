/// Defensive readers for API JSON: the backend is the source of truth, but the
/// app must never crash on a missing or retyped field.
library;

typedef Json = Map<String, dynamic>;

String jStr(Json j, String key, [String fallback = '']) {
  final v = j[key];
  if (v == null) return fallback;
  return v is String ? v : '$v';
}

String? jStrOrNull(Json j, String key) {
  final v = j[key];
  if (v == null) return null;
  final s = v is String ? v : '$v';
  return s.isEmpty ? null : s;
}

int jInt(Json j, String key, [int fallback = 0]) {
  final v = j[key];
  if (v is num) return v.toInt();
  if (v is String) return int.tryParse(v) ?? fallback;
  return fallback;
}

int? jIntOrNull(Json j, String key) {
  final v = j[key];
  if (v is num) return v.toInt();
  if (v is String) return int.tryParse(v);
  return null;
}

double jDouble(Json j, String key, [double fallback = 0]) {
  final v = j[key];
  if (v is num) return v.toDouble();
  if (v is String) return double.tryParse(v) ?? fallback;
  return fallback;
}

bool jBool(Json j, String key, [bool fallback = false]) {
  final v = j[key];
  return v is bool ? v : fallback;
}

DateTime? jDate(Json j, String key) {
  final v = j[key];
  return v is String ? DateTime.tryParse(v)?.toLocal() : null;
}

Json jMap(Json j, String key) {
  final v = j[key];
  return v is Map<String, dynamic> ? v : const {};
}

/// Parses a list of objects with [parse], skipping malformed entries.
List<T> jList<T>(Object? raw, T Function(Json) parse) {
  if (raw is! List) return const [];
  return List.unmodifiable([
    for (final item in raw)
      if (item is Map<String, dynamic>) parse(item),
  ]);
}

List<String> jStrings(Object? raw) =>
    raw is List ? List.unmodifiable([for (final v in raw) if (v != null) '$v']) : const [];
