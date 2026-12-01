import 'package:flutter_test/flutter_test.dart';
import 'package:cholvo_merchant/main.dart';

void main() {
  testWidgets('merchant migration bootstrap renders', (tester) async {
    await tester.pumpWidget(const CholvoMerchantBootstrap());
    expect(find.text('CHOLVO Merchant'), findsOneWidget);
    expect(find.textContaining('existing app remains unchanged'), findsOneWidget);
  });
}
