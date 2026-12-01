import '../../core/network/cholvo_api_client.dart';
import 'food_cart.dart';
import 'food_models.dart';

/// Source of store and menu documents. The Firestore implementation lives in
/// the app; tests use a fake. Callers must query `active == true` stores and
/// `available == true` menu items because Firestore rules only allow those.
abstract class StoreSource {
  Future<List<Store>> activeStores();
  Future<List<MenuItem>> availableMenu(String restaurantId);
}

class FoodRepository {
  FoodRepository({
    required CholvoApiClient api,
    required StoreSource stores,
    IdempotencyKeys? keys,
  })  : _api = api,
        _stores = stores,
        _keys = keys ?? IdempotencyKeys();

  final CholvoApiClient _api;
  final StoreSource _stores;
  final IdempotencyKeys _keys;

  Future<List<Store>> loadStores() async => sortStores(await _stores.activeStores());

  Future<List<MenuItem>> loadMenu(String restaurantId) => _stores.availableMenu(restaurantId);

  Future<List<FoodOrder>> loadOrders() async {
    final result = await _api.get('/legacy/food-orders');
    final list = result['foodOrders'];
    if (list is! List) return const [];
    final orders = [
      for (final o in list)
        if (o is Map) FoodOrder.fromMap(Map<String, dynamic>.from(o)),
    ];
    orders.sort((a, b) => b.createdAtMs.compareTo(a.createdAtMs));
    return orders;
  }

  /// Returns [TrackingInfo.unknown] on 404. Other errors propagate so callers
  /// can keep the last known state on transient failures.
  Future<TrackingInfo> loadTracking(String trackingNumber) async {
    try {
      final result = await _api.get('/orders/${Uri.encodeComponent(trackingNumber)}/tracking');
      return TrackingInfo.fromMap(result);
    } on CholvoApiException catch (e) {
      if (e.statusCode == 404) return TrackingInfo.unknown;
      rethrow;
    }
  }

  Future<void> placeOrder({
    required FoodCart cart,
    required String address,
    required int deliveryFee,
    double? distanceKm,
    String? note,
  }) async {
    if (cart.isEmpty) throw StateError('EMPTY_CART');
    final payload = buildFoodOrderPayload(
      cart: cart,
      address: address,
      deliveryFee: deliveryFee,
      distanceKm: distanceKm,
      note: note,
    );
    await _api.post('/legacy/food-orders', body: payload, idempotencyKey: _keys.keyFor(payload));
    _keys.reset();
  }

  Future<void> cancelOrder(String orderId) => _api.post(
        '/legacy/food-orders/${Uri.encodeComponent(orderId)}/cancel',
        body: const {},
        idempotencyKey: 'food-cancel-$orderId',
      );
}
