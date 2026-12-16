import 'package:shecozy_app/core/api.dart';
import 'package:shecozy_app/core/json.dart';
import 'package:shecozy_app/core/models.dart';

/// Profile, addresses, wishlist and location lookups.
class AccountRepository {
  AccountRepository(this._api);
  final ApiClient _api;

  Future<AppUser> me() async => AppUser.fromJson(await _api.get('/me') as Json);

  Future<AppUser> updateProfile({required String fullName, String? email}) async => AppUser.fromJson(
        await _api.patch('/me', {'full_name': fullName, 'email': (email == null || email.isEmpty) ? null : email})
            as Json,
      );

  Future<List<Address>> addresses() async => jList(await _api.get('/me/addresses'), Address.fromJson);

  Future<Address> addAddress(AddressInput input) async =>
      Address.fromJson(await _api.post('/me/addresses', body: input.toJson()) as Json);

  Future<Address> updateAddress(int id, AddressInput input) async =>
      Address.fromJson(await _api.put('/me/addresses/$id', input.toJson()) as Json);

  Future<void> deleteAddress(int id) => _api.delete('/me/addresses/$id');

  Future<List<ProductCard>> wishlist() async => jList(await _api.get('/me/wishlist'), ProductCard.fromJson);

  Future<void> addToWishlist(int productId) => _api.post('/me/wishlist/$productId');

  Future<void> removeFromWishlist(int productId) => _api.delete('/me/wishlist/$productId');

  Future<List<Place>> divisions() async => jList(await _api.get('/locations/divisions'), Place.fromJson);

  Future<List<Place>> districts(int divisionId) async =>
      jList(await _api.get('/locations/districts', query: {'division': '$divisionId'}), Place.fromJson);

  Future<List<Place>> areas(int districtId) async =>
      jList(await _api.get('/locations/areas', query: {'district': '$districtId'}), Place.fromJson);
}
