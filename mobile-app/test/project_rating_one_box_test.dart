// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A PROJECT IS RATED IN ONE BOX (the owner, 23 Nov 2026: «projetc rating anywhere should be the same with the four criteria»): the
// customer's «قيّم هذا المقاول» (ReviewComposerSheet) and the contractor's «قيّم العميل» (CustomerReviewSheet), each with the stars,
// «تقييم تفصيلي (اختياري)» with the rated side's four, the words, «أقر…» and «أرسل التقييم». The finished payment plan used to draw a
// box of its own, with stars and words only, and so could any page after it. This reads the app's own source: a star row, or the
// words «أرسل التقييم», anywhere but the two boxes (and the property/goods deal's, a rating per deal that is not a project's) is a
// third box, and the next page to want one opens the two instead.
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/ui/widgets/reviews/review_widgets.dart';

List<File> _dartFiles() => <File>[
      for (final FileSystemEntity e in Directory('lib').listSync(recursive: true))
        if (e is File && e.path.endsWith('.dart')) e,
    ];

/// The file's code: its comment lines (a page may SAY «أرسل التقييم» of the box it opens) are not a box.
String _code(File f) => f.readAsLinesSync().where((String l) => !l.trimLeft().startsWith('//')).join('\n');

List<String> _holding(Pattern what) => <String>[
      for (final File f in _dartFiles())
        if (_code(f).contains(what)) f.path.replaceAll('\\', '/'),
    ]..sort();

void main() {
  test('A STAR ROW is drawn by the two boxes and the deal\'s sheet, and by nothing else', () {
    expect(_holding('StarInput('), <String>[
      'lib/ui/widgets/chat/deal_review_sheet.dart',
      'lib/ui/widgets/reviews/review_widgets.dart',
    ]);
  });

  test('«أرسل التقييم» is written by the two boxes and the deal\'s sheet, and by nothing else', () {
    expect(_holding('أرسل التقييم'), <String>[
      'lib/ui/widgets/chat/deal_review_sheet.dart',
      'lib/ui/widgets/reviews/review_widgets.dart',
    ]);
  });

  test('THE CUSTOMER\'S BOX is opened by the offers page, the contractor\'s profile, the chat and the finished plan', () {
    expect(_holding('ReviewComposerSheet('), <String>[
      'lib/ui/pages/chat_room_page.dart',
      'lib/ui/pages/each_worker_page.dart',
      'lib/ui/widgets/applications_section.dart',
      'lib/ui/widgets/project_plan/plan_widgets.dart',
      'lib/ui/widgets/reviews/review_widgets.dart',
    ]);
  });

  test('THE CONTRACTOR\'S BOX is opened by the hired quote\'s card, the chat and the finished plan', () {
    expect(_holding('CustomerReviewSheet('), <String>[
      'lib/ui/pages/chat_room_page.dart',
      'lib/ui/widgets/applications_section.dart',
      'lib/ui/widgets/project_plan/plan_widgets.dart',
      'lib/ui/widgets/reviews/review_widgets.dart',
    ]);
  });

  test('«قيّم المقاول» is ONE sentence: the hired quote\'s card writes it as a literal (the site reads that literal), the plan\'s card by the constant', () {
    expect(kRateContractorTitle, 'قيّم المقاول');
    expect(File('lib/ui/widgets/applications_section.dart').readAsStringSync(), contains("'$kRateContractorTitle',"));
  });

  for (final (String, Widget Function()) box in <(String, Widget Function())>[
    ('«قيّم هذا المقاول»', () => const ReviewComposerSheet(contractorName: 'مقاول', raterPhone: '', raterName: '', raterImageUrl: '', projectDate: '')),
    ('«قيّم العميل»', () => const CustomerReviewSheet(raterName: '')),
  ]) {
    testWidgets('THE TWO BOXES ARE ONE SHAPE: ${box.$1} has the stars, the detailed scores, the words, the note that it is final, «أقر…» and «أرسل التقييم»',
        (WidgetTester tester) async {
      tester.view.physicalSize = const Size(1080, 4800);
      tester.view.devicePixelRatio = 2.625;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(home: Scaffold(body: box.$2())),
      ));
      expect(find.byType(StarInput), findsWidgets);
      expect(find.text('تقييم تفصيلي (اختياري)'), findsOneWidget);
      expect(find.text('اكتب تجربتك (اختياري)'), findsOneWidget);
      expect(find.text('يُنشر تقييمك ولا يمكن تعديله بعد الإرسال.'), findsOneWidget, reason: 'the note: a rating is published and final');
      expect(find.text('أقر بأن هذا التقييم يعبّر عن تجربة حقيقية، وأتحمل مسؤوليته كاملة.'), findsOneWidget);
      expect(find.text('أرسل التقييم'), findsOneWidget);
    });
  }
}
