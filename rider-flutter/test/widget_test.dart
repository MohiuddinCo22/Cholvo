import 'package:flutter_test/flutter_test.dart';
import 'package:rider_flutter/main.dart';

void main() {
  testWidgets('shows the Flutter migration foundation', (tester) async {
    await tester.pumpWidget(const CholvoApp());
    expect(find.text('Flutter foundation is ready'), findsOneWidget);
  });
}
