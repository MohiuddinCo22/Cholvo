import 'dart:convert';

import 'package:customer_flutter/core/network/cholvo_api_client.dart';
import 'package:customer_flutter/features/food/food_cart.dart';
import 'package:customer_flutter/features/food/food_models.dart';
import 'package:customer_flutter/features/food/food_repository.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

class _FakeStores implements StoreSource {
  @override
  Future<List<Store>> activeStores() async => [
        Store.fromMap('b', {'name': 'Zed', 'open': true}),
        Store.fromMap('a', {'name': 'Alpha', 'open': false}),
        Store.fromMap('c', {'name': 'Beta'}),
      ];

  @override
  Future<List<MenuItem>> availableMenu(String id) async => const [];
}

FoodRepository _repo(MockClient client, {IdempotencyKeys? keys}) => FoodRepository(
      api: CholvoApiClient(
        tokenProvider: () async => 'tok',
        httpClient: client,
        baseUrl: 'https://api.test',
      ),
      stores: _FakeStores(),
      keys: keys,
    );

void main() {
  const store = Store(id: 'r1', name: 'Rest', open: true, raw: {});
  const biryani = MenuItem(id: 'm1', name: 'Biryani', price: 250);
  const tea = MenuItem(id: 'm2', name: 'Tea', price: 20);

  group('FoodCart', () {
    test('adds, totals and removes lines', () {
      final cart = FoodCart()
        ..add(store, biryani, 2)
        ..add(store, tea, 1);
      expect(cart.total, 520);
      cart.add(store, tea, -1);
      expect(cart.lines.length, 1);
    });

    test('switching restaurant replaces the cart', () {
      final cart = FoodCart()..add(store, biryani, 1);
      cart.add(const Store(id: 'r2', name: 'Other', open: true, raw: {}), tea, 1);
      expect(cart.restaurantId, 'r2');
      expect(cart.lines.single.item.id, 'm2');
    });

    test('emptying the cart clears the restaurant', () {
      final cart = FoodCart()..add(store, biryani, 1);
      cart.add(store, biryani, -1);
      expect(cart.isEmpty, isTrue);
      expect(cart.restaurantId, isNull);
    });
  });

  group('payload and idempotency', () {
    test('payload has ids and quantities, no prices, trims note', () {
      final cart = FoodCart()..add(store, biryani, 2);
      final p = buildFoodOrderPayload(
          cart: cart, address: 'Dhaka', deliveryFee: 60, distanceKm: 2.5, note: '  less spicy ');
      expect(p['restaurantId'], 'r1');
      expect(p['items'], [
        {'menuItemId': 'm1', 'qty': 2}
      ]);
      expect(p['note'], 'less spicy');
      expect(p['distanceKm'], 2.5);
    });

    test('omits blank note and distance; truncates long address', () {
      final cart = FoodCart()..add(store, biryani, 1);
      final p = buildFoodOrderPayload(cart: cart, address: 'x' * 400, deliveryFee: 60, note: '  ');
      expect(p.containsKey('note'), isFalse);
      expect(p.containsKey('distanceKm'), isFalse);
      expect((p['address'] as String).length, 300);
    });

    test('same payload keeps key, changed payload gets a new key', () {
      final keys = IdempotencyKeys();
      final a = keys.keyFor({'x': 1});
      expect(keys.keyFor({'x': 1}), a);
      expect(keys.keyFor({'x': 2}), isNot(a));
      keys.reset();
      expect(keys.keyFor({'x': 2}), startsWith('food-create-'));
    });
  });

  group('FoodRepository', () {
    test('open stores sort first, then by name', () async {
      final repo = _repo(MockClient((_) async => http.Response('{}', 200)));
      final stores = await repo.loadStores();
      expect(stores.map((s) => s.id), ['c', 'b', 'a']);
    });

    test('loadOrders parses and sorts newest first', () async {
      final client = MockClient((req) async {
        expect(req.url.path, '/api/legacy/food-orders');
        expect(req.headers['Authorization'], 'Bearer tok');
        return http.Response(
            jsonEncode({
              'foodOrders': [
                {'id': 'o1', 'tn': 'T1', 'foodTotal': 100, 'deliveryFee': 50, 'createdAt': 1000},
                {'id': 'o2', 'tn': 'T2', 'foodTotal': 10, 'deliveryFee': 5, 'createdAt': {'_seconds': 5}},
              ]
            }),
            200);
      });
      final orders = await _repo(client).loadOrders();
      expect(orders.map((o) => o.id), ['o2', 'o1']);
      expect(orders.last.total, 150);
    });

    test('tracking 404 maps to unknown; other errors propagate', () async {
      final notFound = MockClient((_) async => http.Response('{}', 404));
      expect((await _repo(notFound).loadTracking('T1')).status, 'Unknown');
      final boom = MockClient((_) async => http.Response('{}', 500));
      expect(_repo(boom).loadTracking('T1'), throwsA(isA<CholvoApiException>()));
    });

    test('placeOrder posts once and resets the key after success', () async {
      final seen = <String?>[];
      final client = MockClient((req) async {
        seen.add(req.headers['Idempotency-Key']);
        return http.Response(jsonEncode({'ok': true}), 200);
      });
      final repo = _repo(client);
      final cart = FoodCart()..add(store, biryani, 1);
      await repo.placeOrder(cart: cart, address: 'Dhaka', deliveryFee: 60);
      await repo.placeOrder(cart: cart, address: 'Dhaka', deliveryFee: 60);
      expect(seen.length, 2);
      expect(seen[0], isNot(seen[1]));
    });

    test('failed placeOrder retry reuses the same key', () async {
      final seen = <String?>[];
      var fail = true;
      final client = MockClient((req) async {
        seen.add(req.headers['Idempotency-Key']);
        if (fail) {
          fail = false;
          return http.Response('{}', 503);
        }
        return http.Response(jsonEncode({'ok': true}), 200);
      });
      final repo = _repo(client);
      final cart = FoodCart()..add(store, biryani, 1);
      await expectLater(
          repo.placeOrder(cart: cart, address: 'Dhaka', deliveryFee: 60), throwsA(isA<CholvoApiException>()));
      await repo.placeOrder(cart: cart, address: 'Dhaka', deliveryFee: 60);
      expect(seen[0], seen[1]);
    });

    test('empty cart is rejected before any request', () {
      final repo = _repo(MockClient((_) async => fail('no request expected')));
      expect(repo.placeOrder(cart: FoodCart(), address: 'x', deliveryFee: 0), throwsStateError);
    });
  });

  test('status helpers', () {
    expect(isFinalStatus('Delivered'), isTrue);
    expect(isFinalStatus('cancelled by user'), isTrue);
    expect(isFinalStatus('On the way'), isFalse);
    expect(TrackingInfo.fromMap({'status': 'X', 'times': {'a': 2000}}).times['a'], 2000);
  });
}
