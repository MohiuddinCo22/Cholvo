import 'package:flutter_test/flutter_test.dart';
import 'package:cholvo_customer/main.dart';

void main() {
  testWidgets('customer migration bootstrap renders', (tester) async {
    await tester.pumpWidget(const CholvoCustomerBootstrap());
    expect(find.text('CHOLVO Customer'), findsOneWidget);
    expect(find.textContaining('existing app remains unchanged'), findsOneWidget);
  });
}
