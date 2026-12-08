// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE RATINGS PAGE ON SCREEN (S-R; owner, 12 Nov 2026): the combined rating on top, a tab for each kind with its own count (an empty one
// says so and is never hidden), the ratings newest first, a page at a time, and the account's one answer to a rating, stopped at the
// kind's bound in CODE POINTS (300 for a project's rating, 400 for a property's), which is how the server counts. The store is a fake
// that pages a fixed list; the cubit is the real one.
import 'dart:io' show File;

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart' show ApiException;
import 'package:real_state/data/api/my_ratings_api.dart';
import 'package:real_state/data/models/rate__model.dart' show ReviewCriterion;
import 'package:real_state/data/text_cut.dart';
import 'package:real_state/ui/pages/ratings_page.dart';
import 'package:real_state/ui/widgets/home/remote_image.dart' show RemoteAvatar;
import 'package:real_state/ui/widgets/reviews/review_widgets.dart';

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
  Future<void> pump(WidgetTester tester, _Store store,
      {RatingsSummary? seed, double width = 400, String replierImageUrl = '', String replyLabel = kRatingYourReply, bool readOnly = false, bool settle = true, bool rtl = false,
      String? focusId}) async {
    tester.view.physicalSize = Size(width, 1600);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
          // The app is Arabic (main.dart's `Locale('ar')`): [rtl] draws the page right to left, as a phone does.
          builder: rtl ? (BuildContext _, Widget? child) => Directionality(textDirection: TextDirection.rtl, child: child!) : null,
          home: RatingsPage(store: store, seed: seed, replierImageUrl: replierImageUrl, replyLabel: replyLabel, readOnly: readOnly, focusId: focusId)),
    ));
    if (settle) {
      await tester.pumpAndSettle();
    } else {
      // A photo from the network spins until it fails, so the page is pumped a few frames rather than settled.
      for (int i = 0; i < 5; i++) {
        await tester.pump(const Duration(milliseconds: 50));
      }
    }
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
    expect(find.text('من 3 تقييمات'), findsOneWidget);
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
    expect(find.byKey(const ValueKey<String>('review-thread-line')), findsOneWidget, reason: 'the property, answered already');
    await tester.tap(find.text('رد على التقييم').first);
    await tester.pumpAndSettle();
    expect(find.text('ردك على تقييم \u2068ناصر\u2069'), findsOneWidget);
    await tester.enterText(find.byType(TextField), '  شكرًا على الثقة  ');
    await tester.tap(find.text('نشر الرد'));
    await tester.pumpAndSettle();
    expect(store.calls.last, 'reply project p1 15', reason: 'trimmed: 15 code points');
    expect(find.text('شكرًا على الثقة'), findsOneWidget);
    expect(find.byKey(const ValueKey<String>('review-thread-line')), findsNWidgets(2), reason: 'the answer just sent hangs from its rating too');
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

  // 0458 (the owner, 15 Nov 2026: «when a user get a rating show them a notifcation and a banner with reply to this notifcation»): a
  // notice of one rating opens this page on it — marked, in view — with the box to answer it while it may still be answered.
  group('A NOTICE OF ONE RATING OPENS THE PAGE ON IT, WITH THE BOX TO ANSWER IT', () {
    const Key focused = ValueKey<String>('rating-focused');
    List<RatingItem> projects(int n) => <RatingItem>[for (int i = 0; i < n; i++) _item(RatingKind.project, 'p$i', body: 'تقييم رقم $i')];
    bool onScreen(WidgetTester tester, Finder f) {
      final Rect r = tester.getRect(f);
      return r.top >= 0 && r.top < 1600;
    }

    testWidgets('on the first page: that rating marked, the box open over it with its stars, and the answer sent drawn under it', (WidgetTester tester) async {
      final _Store store = _Store(three(), summary: _three);
      await pump(tester, store, focusId: 'g1');
      expect(find.byType(ReviewReplySheet), findsOneWidget, reason: 'the box opened by itself');
      expect(find.byKey(const ValueKey<String>('reply-sheet-stars')), findsOneWidget, reason: 'the stars it gave, over a rating with no words');
      expect(find.byKey(focused), findsOneWidget, reason: 'one rating marked');
      expect(find.descendant(of: find.byKey(focused), matching: find.text('عنوان g1')), findsOneWidget, reason: 'the one the notice named');
      await tester.enterText(find.byType(TextField), 'شكرًا جزيلًا');
      await tester.tap(find.text('نشر الرد'));
      await tester.pumpAndSettle();
      expect(store.calls, <String>['page all -', 'reply good g1 12'], reason: 'one page read, and the answer to THAT rating (12 code points)');
      expect(find.descendant(of: find.byKey(focused), matching: find.text('شكرًا جزيلًا')), findsOneWidget);
      expect(find.text(kRatingReplyDone), findsOneWidget);
      await tester.pump(const Duration(seconds: 6));
    });

    testWidgets('further back: the pages are read until it is found and no further, and it is brought into view', (WidgetTester tester) async {
      final _Store store = _Store(projects(45), summary: _three);
      await pump(tester, store, focusId: 'p33');
      expect(store.calls, <String>['page all -', 'page all 20'], reason: 'p33 is on the second page: two reads, not three');
      expect(find.byType(ReviewReplySheet), findsOneWidget);
      expect(find.descendant(of: find.byKey(focused), matching: find.text('تقييم رقم 33')), findsWidgets);
      expect(onScreen(tester, find.byKey(focused)), isTrue, reason: 'scrolled to: ${tester.getRect(find.byKey(focused))}');
      await tester.tapAt(const Offset(200, 20));
      await tester.pumpAndSettle();
      expect(find.byType(ReviewReplySheet), findsNothing, reason: 'the box closes as any sheet does');
      expect(store.calls.where((String c) => c.startsWith('reply')), isEmpty, reason: 'closing the box sends nothing');
      expect(find.text('رد على التقييم'), findsWidgets, reason: 'the rating\'s own button is still there for later');
    });

    testWidgets('answered already: marked, its answer under it, and no box', (WidgetTester tester) async {
      final _Store store = _Store(three(), summary: _three);
      await pump(tester, store, focusId: 'h1');
      expect(find.byType(ReviewReplySheet), findsNothing);
      expect(find.descendant(of: find.byKey(focused), matching: find.text('شكرًا لك')), findsOneWidget);
    });

    testWidgets('not there (taken down since): the list read to its end, then said, and no box', (WidgetTester tester) async {
      final _Store store = _Store(projects(25), summary: _three);
      await pump(tester, store, focusId: '01a1e09d-f496-7cb7-93c2-b057858deac9');
      expect(store.calls, <String>['page all -', 'page all 20']);
      expect(find.text(kRatingGone), findsWidgets);
      expect(find.byType(ReviewReplySheet), findsNothing);
      expect(find.byKey(focused), findsNothing);
      await tester.pump(const Duration(seconds: 6));
    });

    testWidgets('a bounded search: five pages at most, then the page as it is, and nothing said', (WidgetTester tester) async {
      final _Store store = _Store(projects(150), summary: _three);
      await pump(tester, store, focusId: 'p140');
      expect(store.calls, <String>['page all -', 'page all 20', 'page all 40', 'page all 60', 'page all 80']);
      expect(find.text(kRatingGone), findsNothing, reason: 'not read to its end: it may be further back, so nothing is claimed');
      expect(find.byType(ReviewReplySheet), findsNothing);
    });

    testWidgets('a page that cannot answer (a public profile\'s) marks it and opens no box', (WidgetTester tester) async {
      final _Store store = _Store(three(), summary: _three);
      await pump(tester, store, focusId: 'p1', readOnly: true);
      expect(find.byKey(focused), findsOneWidget);
      expect(find.byType(ReviewReplySheet), findsNothing);
    });

    testWidgets('CONTROL: the page opened with no rating named reads one page and opens nothing', (WidgetTester tester) async {
      final _Store store = _Store(three(), summary: _three);
      await pump(tester, store);
      expect(store.calls, <String>['page all -']);
      expect(find.byType(ReviewReplySheet), findsNothing);
      expect(find.byKey(focused), findsNothing);
    });
  });

  testWidgets('A NARROW PHONE: NOTHING OVERFLOWS, THE TABS WRAP', (WidgetTester tester) async {
    await pump(tester, _Store(three(), summary: _three), width: 320);
    expect(tester.takeException(), isNull);
    expect(find.text('السلع (1)'), findsOneWidget);
  });

  const Key line = ValueKey<String>('review-thread-line');
  const Key elbow = ValueKey<String>('review-thread-elbow');
  const Key replier = ValueKey<String>('review-replier-avatar');
  const Key bubble = ValueKey<String>('review-reply-bubble');

  testWidgets('A FACEBOOK-STYLE THREAD (owner, 14 Nov 2026): a line from under the rater\'s photo down to the answer, an elbow into the '
      'answerer\'s photo, and the answer in its bubble with who answered and the day', (WidgetTester tester) async {
    await pump(tester, _Store(<RatingItem>[_item(RatingKind.property, 'h1', body: 'تعامل راقٍ', reply: 'شكرًا لك')], summary: _three),
        replierImageUrl: 'https://img.example/me.jpg', settle: false, rtl: true);
    expect(find.byKey(line), findsOneWidget);
    expect(find.byKey(elbow), findsOneWidget);
    expect(tester.widget<RemoteAvatar>(find.byKey(replier)).url, 'https://img.example/me.jpg', reason: 'the page\'s person\'s photo');
    expect(find.descendant(of: find.byKey(bubble), matching: find.text('شكرًا لك')), findsOneWidget);
    expect(find.descendant(of: find.byKey(bubble), matching: find.text(kRatingYourReply)), findsOneWidget);
    expect(find.descendant(of: find.byKey(bubble), matching: find.text('12 نوفمبر 2026')), findsOneWidget, reason: 'the answer\'s day, in Riyadh');

    // Geometry, in the Arabic page (right to left): one continuous line.
    final Rect rater = tester.getRect(find.descendant(of: find.byType(ReviewTile), matching: find.byType(RemoteAvatar)).first);
    final Rect l = tester.getRect(find.byKey(line)), e = tester.getRect(find.byKey(elbow)), a = tester.getRect(find.byKey(replier));
    expect(rater.right, greaterThan(a.right), reason: 'the rater\'s photo is at the start (right); the answer is indented under it');
    expect(l.top, greaterThanOrEqualTo(rater.bottom), reason: 'the line starts under the rater\'s photo');
    expect(l.center.dx, moreOrLessEquals(rater.center.dx, epsilon: 0.5), reason: 'straight down from the photo\'s middle');
    expect(l.bottom, moreOrLessEquals(e.top, epsilon: 0.5), reason: 'the elbow takes the line on where it stops');
    final ReviewThreadElbow painter = tester.widget<CustomPaint>(find.byKey(elbow)).painter! as ReviewThreadElbow;
    expect(painter.direction, TextDirection.rtl);
    expect(e.right - painter.x, moreOrLessEquals(l.center.dx, epsilon: 0.5), reason: 'the elbow starts down the same x');
    expect(e.left, moreOrLessEquals(a.right, epsilon: 0.5), reason: 'and ends at the answerer\'s photo');
    expect(e.bottom, moreOrLessEquals(a.center.dy, epsilon: 0.5), reason: 'at its middle');
    expect(tester.takeException(), isNull);
  });

  test('THE ELBOW\'S PATH turns from the start edge toward the end edge, whichever way the page reads', () {
    const Size box = Size(40, 12);
    final Rect rtl = const ReviewThreadElbow(x: 15, radius: 8, color: Colors.grey, direction: TextDirection.rtl).pathIn(box).getBounds();
    expect(rtl.right, 25, reason: 'down at 15 from the right edge');
    expect(rtl.left, 0, reason: 'to the left edge, where the answerer is');
    expect(rtl.top, 0);
    expect(rtl.bottom, 12);
    final Rect ltr = const ReviewThreadElbow(x: 15, radius: 8, color: Colors.grey, direction: TextDirection.ltr).pathIn(box).getBounds();
    expect(ltr.left, 15);
    expect(ltr.right, 40);
    final Rect flat = const ReviewThreadElbow(x: 15, radius: 30, color: Colors.grey, direction: TextDirection.rtl).pathIn(box).getBounds();
    expect(flat.top, 0, reason: 'a corner rounder than the box is clamped to it');
    expect(flat.bottom, 12);
  });

  testWidgets('NO ANSWER, NO THREAD: no line, no elbow, no answerer\'s photo; the button to answer instead', (WidgetTester tester) async {
    await pump(tester, _Store(<RatingItem>[_item(RatingKind.project, 'p1', body: 'عمل متقن')], summary: _three),
        replierImageUrl: 'https://img.example/me.jpg', settle: false);
    expect(find.byKey(line), findsNothing);
    expect(find.byKey(elbow), findsNothing);
    expect(find.byKey(replier), findsNothing);
    expect(find.byKey(bubble), findsNothing);
    expect(find.text('رد على التقييم'), findsOneWidget);
  });

  testWidgets('A NARROW PHONE WITH A LONG ANSWER AND A LONG NAME: the thread fits', (WidgetTester tester) async {
    await pump(
      tester,
      _Store(<RatingItem>[
        _item(RatingKind.project, 'p1', body: 'عمل متقن ' * 20, reply: 'شكرًا جزيلًا على ثقتك ' * 15,
            criteria: <ReviewCriterion, double>{for (final ReviewCriterion c in ReviewCriterion.values) c: 4.5}),
      ], summary: _three),
      width: 320,
      rtl: true,
      readOnly: true,
      replyLabel: 'رد مؤسسة الإنشاءات والمقاولات العامة المحدودة للتجارة',
    );
    expect(find.byKey(bubble), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  test('EVERY DOOR TO THE PAGE HANDS IT THE PHOTO OF THE PERSON WHO ANSWERS', () {
    String read(String p) => File(p).readAsStringSync();
    expect(read('lib/ui/pages/profile_page.dart'), contains('RatingsPage(seed: user.ratings, replierImageUrl: user.imageUrl)'));
    // ...and a notice of one rating names it besides (0458).
    expect(read('lib/ui/pages/notifications_page.dart'), contains('RatingsPage(seed: me.ratings, replierImageUrl: me.imageUrl, focusId: '));
    expect(read('lib/ui/pages/each_worker_page.dart'), contains('RatingsPage(seed: seed, replierImageUrl: eachWorker!.imageUrl)'));
    final String public = read('lib/ui/pages/public_profile_page.dart');
    expect(public, contains('replierImageUrl: imageUrl,'));
    expect(public, contains("seed: p.ratings, imageUrl: p.imageUrl ?? '')"));
    expect(read('lib/ui/pages/ratings_page.dart'), contains('replierImageUrl: replierImageUrl,'), reason: 'and the page hands it to the tile');
  });

  testWidgets('THE OWNER\'S «B» (15 Nov 2026): the top line names what was rated with the stars beside it; then the photo beside a '
      'Facebook bubble holding the name and the words; the scores under the bubble; then the answer', (WidgetTester tester) async {
    await pump(
      tester,
      _Store(<RatingItem>[
        _item(RatingKind.project, 'p1', rate: 4.5, body: 'عمل متقن', reply: 'شكرًا لك',
            criteria: <ReviewCriterion, double>{ReviewCriterion.workmanship: 5}),
      ], summary: _three),
      rtl: true,
    );
    final Finder top = find.byKey(const ValueKey<String>('review-top-line'));
    final Finder bubble = find.byKey(const ValueKey<String>('review-comment-bubble'));
    Finder inTop(Finder f) => find.descendant(of: top, matching: f);
    Finder inBubble(Finder f) => find.descendant(of: bubble, matching: f);
    expect(inTop(find.text('مشروع')), findsOneWidget, reason: 'the kind on the top line');
    expect(inTop(find.text('عنوان p1')), findsOneWidget, reason: 'the thing\'s title on the top line');
    expect(inTop(find.byType(ReviewStars)), findsOneWidget, reason: 'the stars beside it');
    expect(inTop(find.text('4.5')), findsOneWidget);
    expect(find.text('مشروع'), findsOneWidget, reason: 'said once: no line above the tile any more');
    expect(inBubble(find.text('ناصر')), findsOneWidget, reason: 'the name inside the comment\'s bubble');
    expect(inBubble(find.text('عمل متقن')), findsOneWidget, reason: 'and the words');
    expect(inBubble(find.textContaining(ReviewCriterion.workmanship.label)), findsNothing, reason: 'the scores sit under the bubble');
    expect(find.textContaining(ReviewCriterion.workmanship.label), findsOneWidget);

    // Right to left, as the phone draws it.
    final Rect title = tester.getRect(inTop(find.text('عنوان p1'))), stars = tester.getRect(inTop(find.byType(ReviewStars)));
    expect(stars.right, lessThanOrEqualTo(title.left + 0.5), reason: 'the stars beside the title, after it in Arabic');
    final Rect rater = tester.getRect(find.descendant(of: find.byType(ReviewTile), matching: find.byType(RemoteAvatar)).first);
    final Rect b = tester.getRect(bubble);
    expect(rater.left, greaterThanOrEqualTo(b.right - 0.5), reason: 'the photo at the start (right), the bubble beside it');
    expect(rater.top, moreOrLessEquals(b.top, epsilon: 0.5), reason: 'level with the bubble\'s top, as a comment\'s photo is');
    expect(tester.getRect(top).bottom, lessThanOrEqualTo(b.top), reason: 'the top line first');
    expect(b.bottom, lessThanOrEqualTo(tester.getRect(find.byKey(const ValueKey<String>('review-reply-bubble'))).top),
        reason: 'then the comment, then the answer');
    expect(tester.takeException(), isNull);
  });

  testWidgets('A LIST OF ONE THING (no kind, no title: a contractor\'s project ratings): the top line is the stars and the day', (WidgetTester tester) async {
    tester.view.physicalSize = const Size(400, 800);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: Scaffold(body: ReviewTile(review: _item(RatingKind.project, 'p1', rate: 4, body: 'جيد').toRateModel(), reportable: false)),
        ),
      ),
    ));
    final Finder top = find.byKey(const ValueKey<String>('review-top-line'));
    expect(find.descendant(of: top, matching: find.byType(ReviewStars)), findsOneWidget);
    expect(find.descendant(of: top, matching: find.text('4.0')), findsOneWidget);
    expect(find.descendant(of: top, matching: find.text('12 نوفمبر 2026')), findsOneWidget, reason: 'the day, in Riyadh');
    expect(find.text('مشروع'), findsNothing, reason: 'no kind where the tile was given none');
    expect(find.descendant(of: find.byKey(const ValueKey<String>('review-comment-bubble')), matching: find.text('ناصر')), findsOneWidget);
  });
}
