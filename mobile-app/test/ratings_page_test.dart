// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE RATINGS PAGE ON SCREEN (S-R; owner, 12 Nov 2026): the combined rating on top, a tab for each kind with its own count (an empty one
// says so and is never hidden), the ratings newest first, a page at a time, and the account's one answer to a rating, stopped at the
// kind's bound in CODE POINTS (300 for a project's rating, 400 for a property's), which is how the server counts. The store is a fake
// that pages a fixed list; the cubit is the real one.
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart' show ApiException;
import 'package:real_state/data/api/my_ratings_api.dart';
import 'package:real_state/data/models/rate__model.dart' show ReviewCriterion;
import 'package:real_state/data/text_cut.dart';
import 'package:real_state/ui/pages/ratings_page.dart';

RatingItem _item(RatingKind kind, String id,
        {double rate = 5, String body = '', String reply = '', String rater = 'ناصر', Map<ReviewCriterion, double> criteria = const <ReviewCriterion, double>{}}) =>
    RatingItem(
      kind: kind,
      id: id,
      thingId: 't-$id',
      title: 'عنوان $id',
      rate: rate,
      body: body,
      writtenAt: DateTime.utc(2026, 11, 12, 10),
      reply: reply,
      repliedAt: reply.isEmpty ? null : DateTime.utc(2026, 11, 12, 12),
      raterName: rater,
      criteria: criteria,
    );

class _Store implements MyRatingsStore {
  _Store(this.all, {required this.summary, this.size = 20});

  final List<RatingItem> all;
  final RatingsSummary summary;
  final int size;
  final List<String> calls = <String>[];
  Object? failPages;
  Object? failReply;

  @override
  Future<RatingsRead> page({RatingKind? kind, String? cursor}) async {
    calls.add('page ${kind?.wire ?? 'all'} ${cursor ?? '-'}');
    if (failPages != null) throw failPages!;
    final List<RatingItem> rows = <RatingItem>[for (final RatingItem i in all) if (kind == null || i.kind == kind) i];
    final int from = cursor == null ? 0 : int.parse(cursor);
    return RatingsRead(
      summary: summary,
      items: rows.skip(from).take(size).toList(),
      next: from + size < rows.length ? '${from + size}' : null,
    );
  }

  @override
  Future<DateTime> reply(RatingItem item, String text) async {
    calls.add('reply ${item.kind.wire} ${item.id} ${codePointCount(text)}');
    if (failReply != null) throw failReply!;
    return DateTime.utc(2026, 11, 13);
  }
}

const RatingsSummary _three = RatingsSummary(
  overall: KindRating(count: 3, avg: 4.5),
  project: KindRating(count: 1, avg: 4.3),
  property: KindRating(count: 1, avg: 5.0),
  good: KindRating(count: 1, avg: 4.0),
);

void main() {
  Future<void> pump(WidgetTester tester, _Store store, {RatingsSummary? seed, double width = 400}) async {
    tester.view.physicalSize = Size(width, 1600);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(home: RatingsPage(store: store, seed: seed)),
    ));
    await tester.pumpAndSettle();
  }

  List<RatingItem> three() => <RatingItem>[
        _item(RatingKind.project, 'p1', rate: 4.3, body: 'عمل متقن'),
        _item(RatingKind.property, 'h1', rate: 3.5, body: 'تعامل راقٍ', reply: 'شكرًا لك'),
        _item(RatingKind.good, 'g1', rate: 4),
      ];

  testWidgets('THE COMBINED RATING ON TOP, A TAB FOR EACH KIND WITH ITS COUNT, AND EVERY RATING WITH WHAT IT IS OF', (WidgetTester tester) async {
    await pump(tester, _Store(three(), summary: _three));
    expect(find.text(kRatingsTitle), findsOneWidget);
    expect(find.text('4.5'), findsOneWidget, reason: 'the combined average, one decimal');
    expect(find.text('من 3 تقييم'), findsOneWidget);
    for (final String tab in <String>['الكل (3)', 'المشاريع (1)', 'العقارات (1)', 'السلع (1)']) {
      expect(find.text(tab), findsOneWidget, reason: tab);
    }
    for (final String id in <String>['p1', 'h1', 'g1']) {
      expect(find.text('عنوان $id'), findsOneWidget, reason: 'the title of the thing rated: $id');
    }
    expect(find.text('مشروع'), findsOneWidget);
    expect(find.text('عقار'), findsOneWidget);
    expect(find.text('سلعة'), findsOneWidget);
    expect(find.text('عمل متقن'), findsOneWidget);
    expect(find.text('شكرًا لك'), findsOneWidget, reason: 'an answer already given is drawn under its rating');
    expect(find.text('رد على التقييم'), findsNWidgets(2),
        reason: 'two buttons: the project and the good ratings with no answer yet. The property has its answer');
    expect(tester.takeException(), isNull);
  });

  testWidgets('THE SEED IS DRAWN UNTIL THE FIRST PAGE ANSWERS', (WidgetTester tester) async {
    final _Store store = _Store(three(), summary: _three);
    tester.view.physicalSize = const Size(400, 1600);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: RatingsPage(store: store, seed: const RatingsSummary(overall: KindRating(count: 9, avg: 3.2), project: KindRating.none, property: KindRating.none, good: KindRating.none)),
      ),
    ));
    expect(find.text('3.2'), findsOneWidget, reason: 'the profile\'s own numbers show before the page has read anything');
    await tester.pumpAndSettle();
    expect(find.text('4.5'), findsOneWidget);
    expect(find.text('3.2'), findsNothing);
  });

  testWidgets('NO RATINGS AT ALL: THE CARD SAYS SO ONCE, AND EVERY TAB IS STILL THERE WITH ITS EMPTY LINE', (WidgetTester tester) async {
    await pump(tester, _Store(<RatingItem>[], summary: RatingsSummary.empty));
    expect(find.text(kRatingsNone), findsOneWidget);
    for (final String tab in <String>['الكل (0)', 'المشاريع (0)', 'العقارات (0)', 'السلع (0)']) {
      expect(find.text(tab), findsOneWidget, reason: 'an empty kind is never hidden: $tab');
    }
    await tester.tap(find.text('السلع (0)'));
    await tester.pumpAndSettle();
    expect(find.text('لا توجد تقييمات للسلع بعد'), findsOneWidget);
    await tester.tap(find.text('العقارات (0)'));
    await tester.pumpAndSettle();
    expect(find.text('لا توجد تقييمات للعقارات بعد'), findsOneWidget);
    expect(find.text('لا توجد تقييمات للسلع بعد'), findsNothing);
  });

  testWidgets('A KIND\'S TAB SHOWS ITS OWN RATINGS AND ITS OWN AVERAGE; GOING BACK DRAWS ALL', (WidgetTester tester) async {
    final _Store store = _Store(three(), summary: _three);
    await pump(tester, store);
    await tester.tap(find.text('العقارات (1)'));
    await tester.pumpAndSettle();
    expect(find.text('عنوان h1'), findsOneWidget);
    expect(find.text('عنوان p1'), findsNothing);
    expect(find.text('تقييم العقارات · 1'), findsOneWidget);
    expect(find.text('5.0'), findsOneWidget);
    expect(store.calls.last, 'page property -');
    await tester.tap(find.text('الكل (3)'));
    await tester.pumpAndSettle();
    expect(find.text('عنوان p1'), findsOneWidget);
    expect(find.text('عنوان g1'), findsOneWidget);
  });

  // The owner, 14 Nov 2026: «the outter ratings has details that are not in the rating in the ratings page liek the time compliance
  // and so on , move these to the ratings page». Each project rating carries its scores; the projects tab sums them up on top.
  testWidgets('THE PROJECTS TAB: «تفاصيل تقييم المشاريع» averages each criterion over its ratings; every project rating shows its own '
      'scores, a half as a half; no other tab has the summary', (WidgetTester tester) async {
    final _Store store = _Store(<RatingItem>[
      _item(RatingKind.project, 'p1', rate: 4, criteria: <ReviewCriterion, double>{ReviewCriterion.workmanship: 5, ReviewCriterion.punctuality: 4.5}),
      _item(RatingKind.project, 'p2', rate: 4, criteria: <ReviewCriterion, double>{ReviewCriterion.workmanship: 4, ReviewCriterion.cleanliness: 3}),
      _item(RatingKind.property, 'h1', rate: 3.5),
    ], summary: _three);
    await pump(tester, store);
    final Finder summary = find.byKey(const ValueKey<String>('ratings-criteria-summary'));
    expect(summary, findsNothing, reason: 'the combined tab has no criteria summary');
    final Finder p1 = find.ancestor(of: find.text('عنوان p1'), matching: find.byType(Column)).first;
    expect(find.descendant(of: p1, matching: find.text('الالتزام بالمواعيد')), findsOneWidget, reason: 'the rating\'s own scores');
    expect(find.descendant(of: p1, matching: find.text('4.5')), findsOneWidget, reason: 'a half is drawn as a half');
    expect(find.descendant(of: p1, matching: find.text('5')), findsOneWidget);

    await tester.tap(find.textContaining('${RatingKind.project.plural} ('));
    await tester.pumpAndSettle();
    expect(summary, findsOneWidget);
    expect(find.descendant(of: summary, matching: find.text(kRatingsCriteriaTitle)), findsOneWidget);
    // جودة التنفيذ (5 + 4) / 2 = 4.5, الالتزام بالمواعيد 4.5 alone, نظافة الموقع 3 alone; مطابقة السعر scored by nobody: left out.
    expect(find.descendant(of: summary, matching: find.text('4.5')), findsNWidgets(2));
    expect(find.descendant(of: summary, matching: find.text('3.0')), findsOneWidget);
    expect(find.descendant(of: summary, matching: find.text(ReviewCriterion.priceAccuracy.label)), findsNothing);

    await tester.tap(find.textContaining('${RatingKind.property.plural} ('));
    await tester.pumpAndSettle();
    expect(summary, findsNothing, reason: 'a property rating has no criteria');
  });

  testWidgets('THE PROJECTS TAB WITH NO SCORED RATING draws no summary, only its ratings', (WidgetTester tester) async {
    final _Store store = _Store(<RatingItem>[_item(RatingKind.project, 'p1', rate: 4)], summary: _three);
    await pump(tester, store);
    await tester.tap(find.textContaining('${RatingKind.project.plural} ('));
    await tester.pumpAndSettle();
    expect(find.text('عنوان p1'), findsOneWidget, reason: 'CONTROL: the tab is drawn');
    expect(find.byKey(const ValueKey<String>('ratings-criteria-summary')), findsNothing);
    expect(find.text(kRatingsCriteriaTitle), findsNothing);
  });

  testWidgets('«عرض المزيد» READS THE NEXT PAGE AND GOES WHEN THERE IS NONE', (WidgetTester tester) async {
    final _Store store = _Store(three(), summary: _three, size: 2);
    await pump(tester, store);
    expect(find.text('عنوان g1'), findsNothing);
    expect(find.text(kRatingsMore), findsOneWidget);
    await tester.tap(find.text(kRatingsMore));
    await tester.pumpAndSettle();
    expect(find.text('عنوان g1'), findsOneWidget);
    expect(find.text(kRatingsMore), findsNothing);
    expect(store.calls, <String>['page all -', 'page all 2']);
  });

  testWidgets('A FIRST READ THAT FAILS IS SAID AND READ AGAIN ON «إعادة المحاولة»', (WidgetTester tester) async {
    final _Store store = _Store(three(), summary: _three)..failPages = const ApiException(0, 'network');
    await pump(tester, store);
    await tester.pump(const Duration(seconds: 5));
    expect(find.text(kRatingsLoadFailed), findsWidgets);
    expect(find.text(kRatingsRetry), findsOneWidget);
    store.failPages = null;
    await tester.tap(find.text(kRatingsRetry));
    await tester.pumpAndSettle();
    expect(find.text('عنوان p1'), findsOneWidget);
    expect(find.text(kRatingsRetry), findsNothing);
  });

  testWidgets('AN ANSWER: THE SHEET, THE SEND, THE ANSWER UNDER THE RATING, AND NO BUTTON LEFT', (WidgetTester tester) async {
    final _Store store = _Store(three(), summary: _three);
    await pump(tester, store);
    await tester.tap(find.text('رد على التقييم').first);
    await tester.pumpAndSettle();
    expect(find.text('ردك على تقييم ناصر'), findsOneWidget);
    await tester.enterText(find.byType(TextField), '  شكرًا على الثقة  ');
    await tester.tap(find.text('نشر الرد'));
    await tester.pumpAndSettle();
    expect(store.calls.last, 'reply project p1 15', reason: 'trimmed: 15 code points');
    expect(find.text('شكرًا على الثقة'), findsOneWidget);
    expect(find.text('رد على التقييم'), findsOneWidget, reason: 'the answered rating keeps a button, or the good\'s lost its own');
    expect(find.text(kRatingReplyDone), findsOneWidget, reason: 'the toast');
    await tester.pump(const Duration(seconds: 6));
  });

  testWidgets('THE SHEET STOPS AT THE KIND\'S BOUND IN CODE POINTS: 300 FOR A PROJECT, 400 FOR A PROPERTY AND A GOOD, MARKS AND EMOJI COUNTED AS THE SERVER COUNTS', (WidgetTester tester) async {
    final _Store store = _Store(<RatingItem>[
      _item(RatingKind.project, 'p1'),
      _item(RatingKind.property, 'h1'),
      _item(RatingKind.good, 'g1'),
    ], summary: _three);
    await pump(tester, store);
    String typed() => tester.widget<TextField>(find.byType(TextField)).controller!.text;

    // The project's rating: 200 letters each typed with a shadda are 200 letters to a reader and 400 code points.
    await tester.tap(find.text('رد على التقييم').first);
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), 'بّ' * 200);
    await tester.pump();
    expect(codePointCount(typed()), 300, reason: 'the project bound, in code points: the field stopped it, not the server after the sheet closed');
    await tester.enterText(find.byType(TextField), '😀' * 400);
    await tester.pump();
    expect(codePointCount(typed()), 300, reason: 'emoji are two UTF-16 units and one code point each');
    await tester.tap(find.text('نشر الرد'));
    await tester.pumpAndSettle();
    expect(store.calls.last, 'reply project p1 300');

    // The property's rating: 400.
    await tester.tap(find.text('رد على التقييم').first);
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), 'بّ' * 300);
    await tester.pump();
    expect(codePointCount(typed()), 400);
    await tester.tap(find.text('نشر الرد'));
    await tester.pumpAndSettle();
    expect(store.calls.last, 'reply property h1 400');

    // The good's rating: 400 too (S-G2).
    await tester.tap(find.text('رد على التقييم'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), 'بّ' * 300);
    await tester.pump();
    expect(codePointCount(typed()), 400);
    await tester.tap(find.text('نشر الرد'));
    await tester.pumpAndSettle();
    expect(store.calls.last, 'reply good g1 400');
    await tester.pump(const Duration(seconds: 6));
  });

  testWidgets('A REFUSED ANSWER IS SAID AND THE BUTTON STAYS FOR ANOTHER TRY', (WidgetTester tester) async {
    final _Store store = _Store(three(), summary: _three)..failReply = const ApiException(0, 'network');
    await pump(tester, store);
    await tester.tap(find.text('رد على التقييم').first);
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), 'شكرًا');
    await tester.tap(find.text('نشر الرد'));
    await tester.pumpAndSettle();
    expect(find.text(kRatingReplyDone), findsNothing);
    expect(find.text('رد على التقييم'), findsNWidgets(2), reason: 'nothing was recorded: the button is still there');
    await tester.pump(const Duration(seconds: 6));
  });

  testWidgets('A NARROW PHONE: NOTHING OVERFLOWS, THE TABS WRAP', (WidgetTester tester) async {
    await pump(tester, _Store(three(), summary: _three), width: 320);
    expect(tester.takeException(), isNull);
    expect(find.text('السلع (1)'), findsOneWidget);
  });
}
