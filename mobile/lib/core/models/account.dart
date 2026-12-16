import 'package:equatable/equatable.dart';

import 'package:shecozy_app/core/json.dart';

class AppUser extends Equatable {
  const AppUser({required this.id, this.fullName, this.phone, this.email});
  final int id;
  final String? fullName;
  final String? phone;
  final String? email;

  String get displayName => fullName ?? phone ?? 'Customer';

  factory AppUser.fromJson(Json j) => AppUser(
        id: jInt(j, 'id'),
        fullName: jStrOrNull(j, 'full_name'),
        phone: jStrOrNull(j, 'phone'),
        email: jStrOrNull(j, 'email'),
      );

  @override
  List<Object?> get props => [id, fullName, phone, email];
}

/// Division / district / area from `/locations/*`.
class Place extends Equatable {
  const Place({required this.id, required this.name});
  final int id;
  final String name;

  factory Place.fromJson(Json j) => Place(id: jInt(j, 'id'), name: jStr(j, 'name_en', jStr(j, 'name')));

  @override
  List<Object?> get props => [id, name];
}

class Address extends Equatable {
  const Address({
    required this.id,
    required this.label,
    required this.recipientName,
    required this.phone,
    required this.areaId,
    required this.addressLine,
    this.landmark,
    this.isDefault = false,
  });
  final int id;
  final String label;
  final String recipientName;
  final String phone;
  final int areaId;
  final String addressLine;
  final String? landmark;
  final bool isDefault;

  factory Address.fromJson(Json j) => Address(
        id: jInt(j, 'id'),
        label: jStr(j, 'label', 'Home'),
        recipientName: jStr(j, 'recipient_name'),
        phone: jStr(j, 'phone'),
        areaId: jInt(j, 'area_id'),
        addressLine: jStr(j, 'address_line'),
        landmark: jStrOrNull(j, 'landmark'),
        isDefault: jBool(j, 'is_default'),
      );

  @override
  List<Object?> get props => [id, label, recipientName, phone, areaId, addressLine, landmark, isDefault];
}

/// Body for creating/updating an address.
class AddressInput extends Equatable {
  const AddressInput({
    required this.label,
    required this.recipientName,
    required this.phone,
    required this.areaId,
    required this.addressLine,
    this.landmark,
    this.isDefault = false,
  });
  final String label;
  final String recipientName;
  final String phone;
  final int areaId;
  final String addressLine;
  final String? landmark;
  final bool isDefault;

  Json toJson() => {
        'label': label,
        'recipient_name': recipientName,
        'phone': phone,
        'area_id': areaId,
        'address_line': addressLine,
        if (landmark != null && landmark!.isNotEmpty) 'landmark': landmark,
        'is_default': isDefault,
      };

  @override
  List<Object?> get props => [label, recipientName, phone, areaId, addressLine, landmark, isDefault];
}

class AppNotification extends Equatable {
  const AppNotification({
    required this.id,
    required this.title,
    required this.body,
    this.type = '',
    this.data = const {},
    this.readAt,
    this.createdAt,
  });
  final int id;
  final String type;
  final String title;
  final String body;
  final Json data;
  final DateTime? readAt;
  final DateTime? createdAt;

  bool get isRead => readAt != null;

  /// In-app route the notification points at, if any.
  String? get route {
    final code = jStrOrNull(data, 'order_code');
    if (code != null) return '/order/$code';
    final slug = jStrOrNull(data, 'product_slug');
    if (slug != null) return '/product/$slug';
    return null;
  }

  AppNotification markedRead(DateTime at) => AppNotification(
        id: id,
        type: type,
        title: title,
        body: body,
        data: data,
        readAt: readAt ?? at,
        createdAt: createdAt,
      );

  factory AppNotification.fromJson(Json j) => AppNotification(
        id: jInt(j, 'id'),
        type: jStr(j, 'type'),
        title: jStr(j, 'title'),
        body: jStr(j, 'body'),
        data: jMap(j, 'data'),
        readAt: jDate(j, 'read_at'),
        createdAt: jDate(j, 'created_at'),
      );

  @override
  List<Object?> get props => [id, title, body, readAt];
}
