// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «تقييمات المقاولين لصاحب الطلب» (0391; the owner, 9 Nov, items 15 and 17: "a rate and comment"): the
// ratings a project's customer received as a customer, each its stars, comment and the customer's own
// reply. D2's first ones come with the page; «عرض المزيد» asks G2 by D2's cursor only when tapped, and a
// page that does not come keeps the button and says so. The reviewer is never named: «مقاول».
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/ui/pages/contractor_reviews_page.dart' show kLoadMore, kLoadMoreFailed;
import 'package:real_state/ui/widgets/moderation/moderation_menu.dart';
import 'package:real_state/ui/widgets/request/poster_reviews.dart';
import 'package:real_state/ui/widgets/reviews/review_widgets.dart';

PosterReview _r(int i, {double rate = 4, String reply = ''}) => PosterReview(
      rate: rate,
      body: 'تعليق $i',
      reply: reply,
      repliedAt: reply.isEmpty ? '' : '2026-11-0${i}T10:00:00.000Z',
      writtenAt: '2026-10-0${i}T10:00:00.000Z',
    );

PosterReviewsPage _page(List<int> ids, String? next) =>
    PosterReviewsPage(items: <PosterReview>[for (final int i in ids) _r(i)], nextCursor: next);

/// The comments drawn, top to bottom.
List<String> _bodies(WidgetTester tester) => <String>[
      for (final ReviewTile t in tester.widgetList<ReviewTile>(find.byType(ReviewTile))) t.review.body,
    ];

Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 5; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Future<void> _pump(WidgetTester tester, PosterReviewsPage first, Future<PosterReviewsPage?> Function(String cursor) more) async {
  tester.view.physicalSize = const Size(400, 4000);
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 4000),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: Scaffold(body: SingleChildScrollView(child: PosterReviewsList(first: first, loadMore: more))),
      ),
    ),
  ));
  await tester.pump();
}

void main() {
  testWidgets('D2\'s ratings, each «مقاول», its stars, its comment, and the customer\'s reply under «رد صاحب الطلب» '
      'where there is one; no report control and no reply button; no «عرض المزيد» at the end of the list', (WidgetTester tester) async {
    await _pump(
      tester,
      PosterReviewsPage(items: <PosterReview>[_r(1, rate: 5, reply: 'شكرًا لك'), _r(2, rate: 3.5), _r(3)]),
      (String _) async => fail('nothing is asked without a cursor'),
    );
    expect(_bodies(tester), <String>['تعليق 1', 'تعليق 2', 'تعليق 3']);
    expect(find.text(kPosterReviewAuthor), findsNWidgets(3), reason: 'the reviewer is never named');
    expect(<String>[for (final ReviewStars s in tester.widgetList<ReviewStars>(find.byType(ReviewStars))) '${s.rating}'],
        <String>['5.0', '3.5', '4.0']);
    expect(find.text('3.5'), findsOneWidget);
    expect(find.text(kPosterReplyLabel), findsOneWidget, reason: 'one reply, under the review it answers');
    expect(find.text('شكرًا لك'), findsOneWidget);
    expect(find.text('رد المقاول'), findsNothing, reason: 'the customer answers here, not a contractor');
    // Marked by who answered, inside its own bubble at the end of the thread (the owner's «B», 15 Nov 2026: no icon over it).
    expect(find.descendant(of: find.byKey(const ValueKey<String>('review-reply-bubble')), matching: find.text(kPosterReplyLabel)),
        findsOneWidget, reason: 'the reply is marked as the customer\'s, in its own bubble');
    expect(find.byType(ModerationMenu), findsNothing);
    expect(find.text('رد على التقييم'), findsNothing);
    expect(find.text(kLoadMore), findsNothing);
  });

  testWidgets('«عرض المزيد» asks by D2\'s cursor only when tapped, once while it loads, appends below, and goes at the end', (WidgetTester tester) async {
    final List<String> asked = <String>[];
    Completer<PosterReviewsPage?> answer = Completer<PosterReviewsPage?>();
    await _pump(tester, _page(<int>[1, 2, 3], 'pr-2'), (String at) {
      asked.add(at);
      return answer.future;
    });
    expect(asked, isEmpty, reason: 'opening the page reads nothing more');
    await tester.tap(find.text(kLoadMore));
    await tester.pump();
    expect(find.text(kLoadMore), findsNothing, reason: 'a second tap while it loads cannot ask again');
    expect(find.byType(CircularProgressIndicator), findsOneWidget);
    answer.complete(_page(<int>[4, 5], 'pr-3'));
    await _settle(tester);
    expect(asked, <String>['pr-2']);
    expect(_bodies(tester), <String>['تعليق 1', 'تعليق 2', 'تعليق 3', 'تعليق 4', 'تعليق 5']);
    answer = Completer<PosterReviewsPage?>()..complete(_page(<int>[6], null));
    await tester.tap(find.text(kLoadMore));
    await _settle(tester);
    expect(asked, <String>['pr-2', 'pr-3'], reason: 'the next page by the cursor the last one gave');
    expect(_bodies(tester).last, 'تعليق 6');
    expect(find.text(kLoadMore), findsNothing, reason: 'the end of the list');
    expect(find.byType(CircularProgressIndicator), findsNothing);
  });

  testWidgets('a page that does not come keeps the button and the list and says so; no network is said as such', (WidgetTester tester) async {
    Object? failure;
    await _pump(tester, _page(<int>[1, 2, 3], 'pr-2'), (String _) async {
      final Object? f = failure;
      if (f != null) throw f;
      return null; // the project is no longer shown (404)
    });
    for (final (Object?, String) c in <(Object?, String)>[
      (null, kLoadMoreFailed),
      (const ApiException(400, 'bad_cursor'), kLoadMoreFailed),
      (Exception('down'), kLoadMoreFailed),
      (const ApiException(0, 'network'), 'تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت'),
    ]) {
      failure = c.$1;
      await tester.tap(find.text(kLoadMore));
      await _settle(tester);
      expect(find.text(c.$2), findsOneWidget, reason: '${c.$1}');
      expect(find.text(kLoadMore), findsOneWidget, reason: 'the button stays after ${c.$1}');
      expect(_bodies(tester).length, 3);
      await tester.pump(const Duration(seconds: 5)); // the toast goes
      await _settle(tester);
    }
  });
}
