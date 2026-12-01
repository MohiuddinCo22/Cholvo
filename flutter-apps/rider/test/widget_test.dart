import 'package:flutter_test/flutter_test.dart';
import 'package:cholvo_rider/main.dart';

void main() {
  testWidgets('rider migration bootstrap renders', (tester) async {
    await tester.pumpWidget(const CholvoRiderBootstrap());
    expect(find.text('CHOLVO Rider'), findsOneWidget);
    expect(find.textContaining('rider native features are not ported yet'), findsOneWidget);
  });
}
