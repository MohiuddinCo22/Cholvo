import 'dart:convert';
import 'dart:math';

import 'food_models.dart';

class CartLine {
  const CartLine({required this.item, required this.qty});
  final MenuItem item;
  final int qty;
  int get subtotal => item.price * qty;
}

/// Single-restaurant cart. Adding from another restaurant replaces the cart,
/// as in the legacy app.
class FoodCart {
  String? restaurantId;
  String? restaurantName;
  final Map<String, CartLine> _lines = {};

  List<CartLine> get lines => _lines.values.toList(growable: false);
  bool get isEmpty => _lines.isEmpty;
  int get total => _lines.values.fold(0, (sum, l) => sum + l.subtotal);

  void add(Store store, MenuItem item, int delta) {
    if (restaurantId != store.id) {
      _lines.clear();
      restaurantId = store.id;
      restaurantName = store.name;
    }
    final qty = (_lines[item.id]?.qty ?? 0) + delta;
    if (qty <= 0) {
      _lines.remove(item.id);
    } else {
      _lines[item.id] = CartLine(item: item, qty: qty);
    }
    if (_lines.isEmpty) clear();
  }

  void clear() {
    _lines.clear();
    restaurantId = null;
    restaurantName = null;
  }
}

/// Builds the body for POST /api/legacy/food-orders. Prices are not sent:
/// the server prices items from the menu.
Map<String, dynamic> buildFoodOrderPayload({
  required FoodCart cart,
  required String address,
  required int deliveryFee,
  double? distanceKm,
  String? note,
}) {
  final trimmedNote = (note ?? '').trim();
  return {
    'restaurantId': cart.restaurantId,
    'address': address.length > 300 ? address.substring(0, 300) : address,
    'items': [
      for (final l in cart.lines) {'menuItemId': l.item.id, 'qty': l.qty},
    ],
    'deliveryFee': deliveryFee,
    if (distanceKm != null) 'distanceKm': distanceKm,
    if (trimmedNote.isNotEmpty)
      'note': trimmedNote.length > 200 ? trimmedNote.substring(0, 200) : trimmedNote,
  };
}

/// Reuses one idempotency key while the payload is unchanged, so a retry after
/// a network failure cannot create a duplicate order.
class IdempotencyKeys {
  IdempotencyKeys({Random? random}) : _random = random ?? Random.secure();

  final Random _random;
  String? _signature;
  String? _key;

  String keyFor(Map<String, dynamic> payload) {
    final signature = jsonEncode(payload);
    if (signature != _signature || _key == null) {
      _signature = signature;
      _key = 'food-create-${List.generate(16, (_) => _random.nextInt(256).toRadixString(16).padLeft(2, '0')).join()}';
    }
    return _key!;
  }

  void reset() {
    _signature = null;
    _key = null;
  }
}
