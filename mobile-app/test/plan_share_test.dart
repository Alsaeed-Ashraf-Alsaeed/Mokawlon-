// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The payment plan's share has no recipient (owner, 10 Nov 2026: contact is through the app only):
// it offers WhatsApp's own chooser and a copy, and never opens a chat with the other party's number.
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/project_plan_model.dart';
import 'package:real_state/ui/widgets/project_plan/plan_share.dart';

ProjectPlan _plan() => ProjectPlan(
      contractorPhone: '+966552160050',
      contractorName: 'مؤسسة البناء',
      acceptedByContractor: true,
      stages: <ProjectStage>[ProjectStage(id: 's1', title: 'الأساسات', amount: 50000, status: StageStatus.paid)],
    );

void main() {
  testWidgets('THE SHARE SHEET offers WhatsApp\'s chooser and a copy; WhatsApp opens with the text and no phone', (WidgetTester tester) async {
    final List<String> launched = <String>[];
    const MethodChannel launcher = MethodChannel('plugins.flutter.io/url_launcher');
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(launcher, (MethodCall call) async {
      if (call.method == 'launch') launched.add('${(call.arguments as Map<Object?, Object?>)['url']}');
      return true;
    });
    addTearDown(() => tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(launcher, null));
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Directionality(textDirection: TextDirection.rtl, child: Scaffold(body: Center(child: PlanShareButton(plan: _plan())))),
      ),
    ));
    await tester.tap(find.byTooltip('مشاركة الخطة'));
    await tester.pumpAndSettle();
    expect(<int>[
      find.text('مشاركة عبر واتساب').evaluate().length,
      find.text('نسخ النص').evaluate().length,
      find.text('إرسال عبر واتساب').evaluate().length,
    ], <int>[1, 1, 0]);
    await tester.tap(find.text('مشاركة عبر واتساب'));
    await tester.pumpAndSettle();
    expect(launched, hasLength(1));
    final Uri sent = Uri.parse(launched.single);
    expect(sent.scheme, 'whatsapp');
    expect(sent.queryParameters.containsKey('phone'), isFalse, reason: 'no recipient: WhatsApp opens on its own contact picker');
    expect(sent.queryParameters['text'], contains('الأساسات'));
    expect(launched.single, isNot(contains('966552160050')), reason: "the other party's number is nowhere in it");
  });
}
