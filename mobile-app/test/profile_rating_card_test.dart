// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE PROFILE'S RATING CARD (S-R; owner, 12 Nov 2026): every account has ratings of three kinds, and the card on its profile shows their
// combination; pressing it opens the page with the details of each kind. Made «way better» (owner, 14 Nov 2026): the overall big, and a
// row per kind under it with its stars, average and count, or «لا توجد بعد». With none it says so and still opens the page. The numbers come
// with the account read, so the card is drawn from a value and asks nothing.
import 'dart:io' show File;

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/me_api.dart' show userModelFromMe;
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/ratings_summary_model.dart';
import 'package:real_state/ui/widgets/profile/profile_rating_card.dart';
import 'package:real_state/ui/widgets/reviews/review_widgets.dart' show ReviewStars;

RatingsSummary _summary(int count, double? avg) => RatingsSummary(
      overall: KindRating(count: count, avg: avg),
      project: KindRating.none,
      property: KindRating.none,
      good: KindRating.none,
    );

const RatingsSummary _mixed = RatingsSummary(
  overall: KindRating(count: 12, avg: 4.7),
  project: KindRating(count: 8, avg: 4.5),
  property: KindRating(count: 4, avg: 4.8),
  good: KindRating.none,
);

Future<void> _pump(WidgetTester tester, RatingsSummary? summary, VoidCallback onOpen, {double width = 400}) async {
  tester.view.physicalSize = Size(width, 800);
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(home: Scaffold(body: Center(child: ProfileRatingCard(summary: summary, onOpen: onOpen)))),
  ));
}

void main() {
  testWidgets('THE COMBINATION: stars, the average to one decimal, and how many in all', (WidgetTester tester) async {
    await _pump(tester, _summary(12, 4.6), () {});
    expect(find.text(kRatingCardTitle), findsOneWidget);
    expect(find.text('4.6'), findsOneWidget);
    expect(find.text('$kRatingCardOverall ${kPublisherRatingCount(12)}'), findsOneWidget);
    expect(find.text('التقييم العام (12 تقييمًا)'), findsOneWidget, reason: 'the words themselves, not only the constants');
    expect(find.byIcon(Icons.star), findsNWidgets(4), reason: 'the overall\'s stars only: no kind here has any, so no kind draws stars');
    expect(find.byIcon(Icons.star_half), findsOneWidget, reason: '4.6 is drawn to the nearest half: four and a half stars');
    expect(find.text(kRatingCardNone), findsNothing);
  });

  testWidgets('NO RATINGS: THE CARD SAYS SO AND STILL OPENS THE PAGE', (WidgetTester tester) async {
    int opened = 0;
    await _pump(tester, RatingsSummary.empty, () => opened++);
    expect(find.text(kRatingCardNone), findsOneWidget);
    expect(find.text('(0)'), findsNothing);
    expect(find.byKey(const ValueKey<String>('profile-rating-overall')), findsNothing);
    for (final RatingKind k in RatingKind.values) {
      expect(find.byKey(ValueKey<String>('profile-rating-kind-${k.wire}')), findsNothing, reason: 'none at all is said once, not three times');
    }
    await tester.tap(find.byKey(const ValueKey<String>('profile-rating-card')));
    expect(opened, 1);
  });

  testWidgets('A SERVER THAT SENDS NO COUNTS YET: THE NAME AND THE WAY IN, NO NUMBER IT DID NOT COUNT', (WidgetTester tester) async {
    int opened = 0;
    await _pump(tester, null, () => opened++);
    expect(find.text(kRatingCardTitle), findsOneWidget);
    expect(find.text(kRatingCardNone), findsNothing, reason: 'unknown is not "none"');
    expect(find.textContaining('('), findsNothing);
    await tester.tap(find.text(kRatingCardTitle));
    expect(opened, 1);
  });

  testWidgets('A ROW PER KIND UNDER THE OVERALL: each its own stars, average and count; a kind with none says so', (WidgetTester tester) async {
    await _pump(tester, _mixed, () {});
    final Finder overall = find.byKey(const ValueKey<String>('profile-rating-overall'));
    expect(find.descendant(of: overall, matching: find.text('4.7')), findsOneWidget);
    expect(find.descendant(of: overall, matching: find.text('التقييم العام (12 تقييمًا)')), findsOneWidget);
    Finder row(RatingKind k) => find.byKey(ValueKey<String>('profile-rating-kind-${k.wire}'));
    Finder inRow(RatingKind k, String text) => find.descendant(of: row(k), matching: find.text(text));
    expect(inRow(RatingKind.project, 'المشاريع'), findsOneWidget);
    expect(inRow(RatingKind.project, '4.5'), findsOneWidget);
    expect(inRow(RatingKind.project, '(8)'), findsOneWidget);
    expect(find.descendant(of: row(RatingKind.project), matching: find.byIcon(Icons.star_half)), findsOneWidget, reason: '4.5 is four and a half');
    expect(inRow(RatingKind.property, 'العقارات'), findsOneWidget);
    expect(inRow(RatingKind.property, '4.8'), findsOneWidget);
    expect(inRow(RatingKind.property, '(4)'), findsOneWidget);
    expect(inRow(RatingKind.good, 'السلع'), findsOneWidget);
    expect(inRow(RatingKind.good, kRatingCardKindNone), findsOneWidget);
    expect(find.descendant(of: row(RatingKind.good), matching: find.byType(ReviewStars)), findsNothing, reason: 'no stars for a kind never rated');
    expect(find.text(kRatingCardNone), findsNothing);
    // In the order the page's tabs have: projects, properties, goods.
    final double p = tester.getTopLeft(row(RatingKind.project)).dy, h = tester.getTopLeft(row(RatingKind.property)).dy;
    expect(p, lessThan(h));
    expect(h, lessThan(tester.getTopLeft(row(RatingKind.good)).dy));
  });

  testWidgets('A NARROW PHONE: NOTHING OVERFLOWS', (WidgetTester tester) async {
    await _pump(tester, const RatingsSummary(
      overall: KindRating(count: 12345, avg: 4.5),
      project: KindRating(count: 10234, avg: 4.5),
      property: KindRating(count: 2000, avg: 4.4),
      good: KindRating(count: 111, avg: 3.5),
    ), () {}, width: 320);
    expect(find.byKey(const ValueKey<String>('profile-rating-kind-good')), findsOneWidget);
  });

  testWidgets('THE CARD IS AS TALL AS WHAT IT SAYS: a parent offering the whole screen does not stretch it', (WidgetTester tester) async {
    // A render in the phone's face (15 Nov) showed the first version of the rows filling a 800-high Align: its Column took the most.
    await _pump(tester, _mixed, () {});
    final double h = tester.getSize(find.byKey(const ValueKey<String>('profile-rating-card'))).height;
    expect(h, lessThan(300), reason: 'title, overall, rule and three rows: about 200 on a 400x800 design, not the screen');
    await _pump(tester, RatingsSummary.empty, () {});
    expect(tester.getSize(find.byKey(const ValueKey<String>('profile-rating-card'))).height, lessThan(120));
    expect(tester.takeException(), isNull);
  });

  test('THE ACCOUNT CARRIES THE SAME COUNTS (`ratings` on GET /me); WITHOUT THEM THE MODEL HOLDS NONE', () {
    final Map<String, dynamic> me = <String, dynamic>{
      'id': 'me',
      'phone': '+966500000001',
      'name': 'سلطان',
      'role': 'customer',
      'ratings': <String, dynamic>{
        'overall': <String, dynamic>{'count': 12, 'avg': 4.6},
        'project': <String, dynamic>{'count': 8, 'avg': 4.5},
        'property': <String, dynamic>{'count': 4, 'avg': 4.8},
        'good': <String, dynamic>{'count': 0, 'avg': null},
      },
    };
    final UserModel user = userModelFromMe(me);
    expect(user.ratings, isNotNull);
    expect(user.ratings!.overall.count, 12);
    expect(user.ratings!.overall.avg, 4.6);
    expect(user.ratings!.of(RatingKind.property).avg, 4.8);
    expect(user.ratings!.of(RatingKind.good).count, 0);
    me.remove('ratings');
    expect(userModelFromMe(me).ratings, isNull, reason: 'an older server sends none: the card then shows only its name');
  });

  test('THE PROFILE DRAWS IT UNDER THE HEADER FOR A SIGNED-IN ACCOUNT, WHATEVER ITS ROLE, AND OPENS THE PAGE WITH THE CARD\'S NUMBERS', () {
    final String page = File('lib/ui/pages/profile_page.dart').readAsStringSync();
    expect(page, contains('ProfileRatingCard(summary: user.ratings, onOpen: () => _openRatings(user))'));
    expect(page, contains('if (!isGuestUser && user != null) ...<Widget>['), reason: 'a guest has no ratings and an account not yet loaded has no numbers');
    expect(page, contains('RatingsPage(seed: user.ratings, replierImageUrl: user.imageUrl)'));
    final int header = page.indexOf('ProfileHeaderCard(');
    final int card = page.indexOf('ProfileRatingCard(summary');
    expect(header, isNonNegative);
    expect(card, greaterThan(header), reason: 'under the header');
    // Not a contractor-only block: the card sits outside the `_isContractor` strip, which is in the shell.
    final String shell = File('lib/ui/widgets/profile/profile_shell.dart').readAsStringSync();
    expect(shell, isNot(contains('ProfileRatingCard')));
  });

  test('HOW MANY RATINGS, IN THE WORDS ARABIC COUNTS THEM BY (phone\'s finding, 15 Nov: «من 7 تقييم» on a contractor\'s page)', () {
    const Map<int, String> alone = <int, String>{
      1: 'تقييم واحد', 2: 'تقييمان', 3: '3 تقييمات', 7: '7 تقييمات', 10: '10 تقييمات', 11: '11 تقييمًا', 12: '12 تقييمًا',
      99: '99 تقييمًا', 100: '100 تقييم', 101: '101 تقييم', 102: '102 تقييم', 103: '103 تقييمات', 110: '110 تقييمات',
      111: '111 تقييمًا', 200: '200 تقييم', 1234: '1234 تقييمًا',
    };
    alone.forEach((int n, String words) => expect(ratingsCounted(n), words, reason: '$n'));
    expect(ratingsCounted(2, afterPreposition: true), 'تقييمين', reason: '«من تقييمين»: the dual after a preposition');
    for (final int n in <int>[1, 3, 12, 100]) {
      expect(ratingsCounted(n, afterPreposition: true), ratingsCounted(n), reason: 'only the dual changes after «من»: $n');
    }
    expect(kPublisherRatingCount(1), '(تقييم واحد)');
    expect(kPublisherRatingCount(2), '(تقييمان)');
    expect(kPublisherRatingCount(12), '(12 تقييمًا)');
  });
}
