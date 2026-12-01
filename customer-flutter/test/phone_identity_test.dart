import 'package:flutter_test/flutter_test.dart';
import 'package:customer_flutter/core/auth/customer_auth_repository.dart';

void main() {
  group('Customer phone identity', () {
    test('normalizes spaces without changing digits', () {
      expect(normalizeBdPhone('017 1234 5678'), '01712345678');
    });

    test('accepts valid Bangladesh mobile numbers', () {
      expect(isValidBdPhone('01712345678'), isTrue);
    });

    test('rejects invalid phone numbers', () {
      expect(isValidBdPhone('1712345678'), isFalse);
      expect(isValidBdPhone('017123456789'), isFalse);
    });

    test('creates the legacy Firebase email identity', () {
      expect(customerEmailForPhone('01712345678'), '01712345678@cholvo.app');
    });

    test('rejects invalid phone before creating an email identity', () {
      expect(() => customerEmailForPhone('123'), throwsFormatException);
    });
  });
}
