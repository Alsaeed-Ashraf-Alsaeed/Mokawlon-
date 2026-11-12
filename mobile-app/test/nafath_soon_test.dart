// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// NAFATH IS NOT OPEN YET (owner, 12 Nov 2026: "yes for nafath": the card and the sheet say «قريبًا», in his words, and offer no
// button): the profile card (NafathBanner) and the introduction (NafathPromptSheet) while `kNafathComingSoon` is true, and what
// each still does. A gate that is ON (the server has Nafath working) keeps the wording and the button it always had.
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/nafath/nafath_gate.dart';
import 'package:real_state/ui/widgets/nafath/nafath_notice.dart';

Widget _host(Widget child) => ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Directionality(textDirection: TextDirection.rtl, child: Scaffold(body: SingleChildScrollView(child: child))),
      ),
    );

const NafathGate _on = NafathGate(requiredForPublishers: true);

Finder _key(String k) => find.byKey(ValueKey<String>(k));

void main() {
  group('the profile card', () {
    testWidgets('NOT OPEN YET: «قريبًا», the owner\'s line, and no button to press', (WidgetTester tester) async {
      await tester.pumpWidget(_host(const NafathBanner(verified: false, gate: NafathGate.off)));
      expect(find.text('وثّق هويتك عبر النفاذ الوطني'), findsOneWidget, reason: 'the title is what it was');
      expect(_key('nafathSoon'), findsOneWidget);
      expect(find.text('قريبًا'), findsOneWidget);
      expect(find.text('التوثيق عبر النفاذ الوطني سيتوفر قريبًا'), findsOneWidget);
      expect(_key('nafathCta'), findsNothing, reason: 'a button into a start the server cannot run is not offered');
      expect(find.text('وثّق هويتك عبر النفاذ'), findsNothing);
    });

    testWidgets('a verified account sees nothing', (WidgetTester tester) async {
      await tester.pumpWidget(_host(const NafathBanner(verified: true, gate: NafathGate.off)));
      expect(_key('nafathSoon'), findsNothing);
      expect(find.byType(Container), findsNothing);
    });

    testWidgets('a gate that is ON keeps its wording and its button, and has no «قريبًا»', (WidgetTester tester) async {
      await tester.pumpWidget(_host(const NafathBanner(verified: false, gate: _on)));
      expect(find.text('التوثيق عبر النفاذ الوطني مطلوب'), findsOneWidget);
      expect(_key('nafathSoon'), findsNothing);
      expect(_key('nafathCta'), findsOneWidget);
      expect(find.text('وثّق هويتك عبر النفاذ'), findsOneWidget);
    });
  });

  group('the introduction sheet', () {
    testWidgets('NOT OPEN YET: «قريبًا», the line, no start button; the two ways out stay', (WidgetTester tester) async {
      await tester.pumpWidget(_host(const NafathPromptSheet(phone: '', gate: NafathGate.off)));
      expect(find.text('وثّق هويتك عبر النفاذ الوطني'), findsOneWidget);
      expect(_key('nafathSoon'), findsOneWidget);
      expect(find.text('التوثيق عبر النفاذ الوطني سيتوفر قريبًا'), findsOneWidget);
      expect(_key('nafathCta'), findsNothing);
      expect(find.text('وثّق هويتك عبر النفاذ'), findsNothing);
      expect(find.text('لا تظهر هذه الرسالة مرة أخرى'), findsOneWidget);
      expect(find.text('تخطٍّ الآن'), findsOneWidget);
    });

    testWidgets('a gate that is ON keeps the start button', (WidgetTester tester) async {
      await tester.pumpWidget(_host(const NafathPromptSheet(phone: '', gate: _on)));
      expect(_key('nafathSoon'), findsNothing);
      expect(_key('nafathCta'), findsOneWidget);
      expect(find.text('وثّق هويتك عبر النفاذ'), findsOneWidget);
    });
  });
}
