import 'dart:math';

const int _keyBytes = 16;

/// A key that lets the server recognise a repeated order, so it is placed only once.
String newIdempotencyKey() {
  final random = Random.secure();
  return [
    for (var i = 0; i < _keyBytes; i++) random.nextInt(256).toRadixString(16).padLeft(2, '0'),
  ].join();
}
