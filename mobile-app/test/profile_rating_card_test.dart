// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE PROFILE'S RATING CARD (S-R; owner, 12 Nov 2026): every account has ratings of three kinds, and the card on its profile shows their
// combination; pressing it opens the page with the details of each kind. With none it says so and still opens the page. The numbers come
// with the account read, so the card is drawn from a value and asks nothing.
import 'dart:io' show File;

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/me_api.dart' show userModelFromMe;
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/ratings_summary_model.dart';
import 'package:real_state/ui/widgets/profile/profile_rating_card.dart';

RatingsSummary _summary(int count, double? avg) => RatingsSummary(
      overall: KindRating(count: count, avg: avg),
      project: KindRating.none,
      property: KindRating.none,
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
    expect(find.text('(12)'), findsOneWidget);
    expect(find.byIcon(Icons.star), findsNWidgets(4));
    expect(find.byIcon(Icons.star_half), findsOneWidget, reason: '4.6 is drawn to the nearest half: four and a half stars');
    expect(find.text(kRatingCardNone), findsNothing);
  });

  testWidgets('NO RATINGS: THE CARD SAYS SO AND STILL OPENS THE PAGE', (WidgetTester tester) async {
    int opened = 0;
    await _pump(tester, RatingsSummary.empty, () => opened++);
    expect(find.text(kRatingCardNone), findsOneWidget);
    expect(find.text('(0)'), findsNothing);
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

  testWidgets('A NARROW PHONE: NOTHING OVERFLOWS', (WidgetTester tester) async {
    await _pump(tester, _summary(1234, 4.5), () {}, width: 320);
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
    expect(page, contains('RatingsPage(seed: user.ratings)'));
    final int header = page.indexOf('ProfileHeaderCard(');
    final int card = page.indexOf('ProfileRatingCard(summary');
    expect(header, isNonNegative);
    expect(card, greaterThan(header), reason: 'under the header');
    // Not a contractor-only block: the card sits outside the `_isContractor` strip, which is in the shell.
    final String shell = File('lib/ui/widgets/profile/profile_shell.dart').readAsStringSync();
    expect(shell, isNot(contains('ProfileRatingCard')));
  });
}
