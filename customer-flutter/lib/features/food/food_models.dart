/// Domain models for the customer food flow. They mirror the legacy React app
/// (customer-app/src/data.js) and carry no Flutter or Firebase dependency.

int _asInt(Object? v) => v is num ? v.round() : int.tryParse('${v ?? ''}') ?? 0;

/// Converts Firestore Timestamp-like values, API maps and ISO strings to ms.
int timeToMillis(Object? value) {
  if (value == null) return 0;
  if (value is num) return value.toInt();
  if (value is DateTime) return value.millisecondsSinceEpoch;
  if (value is Map) {
    final s = value['seconds'] ?? value['_seconds'];
    if (s is num) return (s * 1000).toInt();
  }
  if (value is String) return DateTime.tryParse(value)?.millisecondsSinceEpoch ?? 0;
  try {
    // ignore: avoid_dynamic_calls
    final dynamic d = (value as dynamic).toDate();
    if (d is DateTime) return d.millisecondsSinceEpoch;
  } catch (_) {}
  return 0;
}

class Store {
  const Store({required this.id, required this.name, required this.open, required this.raw});

  factory Store.fromMap(String id, Map<String, dynamic> m) =>
      Store(id: id, name: '${m['name'] ?? ''}', open: m['open'] != false, raw: m);

  final String id;
  final String name;
  final bool open;
  final Map<String, dynamic> raw;
}

/// Open stores first, then by name, matching the legacy ordering.
List<Store> sortStores(Iterable<Store> stores) {
  final list = stores.toList();
  list.sort((a, b) {
    if (a.open != b.open) return a.open ? -1 : 1;
    return a.name.compareTo(b.name);
  });
  return list;
}

class MenuItem {
  const MenuItem({required this.id, required this.name, required this.price});

  factory MenuItem.fromMap(String id, Map<String, dynamic> m) =>
      MenuItem(id: id, name: '${m['name'] ?? ''}', price: _asInt(m['price']));

  final String id;
  final String name;
  final int price;
}

class FoodOrder {
  const FoodOrder({
    required this.id,
    required this.trackingNumber,
    required this.restaurantName,
    required this.status,
    required this.foodTotal,
    required this.deliveryFee,
    required this.createdAtMs,
  });

  factory FoodOrder.fromMap(Map<String, dynamic> m) => FoodOrder(
        id: '${m['id'] ?? ''}',
        trackingNumber: '${m['tn'] ?? ''}',
        restaurantName: '${m['restaurantName'] ?? 'Food'}',
        status: '${m['status'] ?? ''}',
        foodTotal: _asInt(m['foodTotal']),
        deliveryFee: _asInt(m['deliveryFee']),
        createdAtMs: timeToMillis(m['createdAt']),
      );

  final String id;
  final String trackingNumber;
  final String restaurantName;
  final String status;
  final int foodTotal;
  final int deliveryFee;
  final int createdAtMs;

  int get total => foodTotal + deliveryFee;
}

final _finalStatus = RegExp(r'^(Delivered|Cancelled|Returned)', caseSensitive: false);

/// True when an order or tracking status is terminal.
bool isFinalStatus(String? status) => _finalStatus.hasMatch(status ?? '');

class TrackingInfo {
  const TrackingInfo({
    required this.status,
    required this.updatedAtMs,
    required this.times,
    required this.deliveries,
  });

  /// A 404 from the tracking endpoint maps to this placeholder.
  static const unknown = TrackingInfo(status: 'Unknown', updatedAtMs: 0, times: {}, deliveries: []);

  factory TrackingInfo.fromMap(Map<String, dynamic> m) {
    final rawTimes = m['times'];
    final times = <String, int>{};
    if (rawTimes is Map) {
      rawTimes.forEach((k, v) => times['$k'] = timeToMillis(v));
    }
    final rawDeliveries = m['deliveries'];
    return TrackingInfo(
      status: (m['status'] ?? 'Unknown').toString(),
      updatedAtMs: timeToMillis(m['updatedAt']),
      times: times,
      deliveries: rawDeliveries is List ? rawDeliveries : const [],
    );
  }

  final String status;
  final int updatedAtMs;
  final Map<String, int> times;
  final List<dynamic> deliveries;
}
