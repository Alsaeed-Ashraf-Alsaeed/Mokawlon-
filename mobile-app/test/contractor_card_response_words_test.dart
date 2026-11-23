// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «خلال 47 يومًا» WITH NOTHING BEFORE IT (pathwalk F04; owner, 23 Nov 2026: «15- fix it»). The directory card's pill drew the
// contractor's average time to send his first offer as the bare words «خلال 47 يومًا»: a customer could not tell what happens
// within 47 days. The pill now says the whole sentence, «يرد عادةً خلال 47 يومًا» — usually answers within 47 days — the one the
// contractor's own page already said, and still fits a small phone with large text on one line.
import 'dart:io' show File;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart' show RenderParagraph;
import 'package:flutter/services.dart' show ByteData, FontLoader;
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/logic/favourites/saved_contractors.dart';
import 'package:real_state/main.dart' show isGuestUser;
import 'package:real_state/ui/widgets/contractor_card.dart';
import 'package:real_state/ui/widgets/request/response_badge.dart' show responseBadgeWords;
import 'package:shared_preferences/shared_preferences.dart';

/// A contractor who answered three projects, [days] days on average each, and has [jobs] finished jobs.
UserModel _worker({required int days, int jobs = 12}) => UserModel.fromJson(<String, dynamic>{
      'apiId': '01a0c1d2-0000-7000-8000-00000000cd01',
      'name': 'مؤسسة فوز المدنية للمقاولات العامة',
      'location': 'الرياض',
      'jobsDoneCount': jobs,
      'quoteResponses': 3,
      'quoteResponseMinutes': 3 * days * 24 * 60,
      'isAvailable': true,
      'image': '',
      'personalImage': '',
    });

Future<void> _pumpCard(WidgetTester tester, UserModel worker, {double width = 360, double textScale = 1.0}) async {
  tester.view.devicePixelRatio = 3;
  tester.view.physicalSize = Size(width * 3, 800 * 3);
  addTearDown(tester.view.reset);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: MediaQuery(
        data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(textScale)),
        child: Directionality(
          textDirection: TextDirection.rtl,
          child: Scaffold(body: ListView(children: <Widget>[ContractorCard(worker: worker, onTap: () {})])),
        ),
      ),
    ),
  ));
  await tester.pump(const Duration(milliseconds: 50));
}

void main() {
  late bool wasGuest;
  setUp(() async {
    wasGuest = isGuestUser;
    isGuestUser = true;
    SharedPreferences.setMockInitialValues(<String, Object>{});
    SavedContractors.instance.clearInMemory();
    await SavedContractors.instance.load();
    // The app's own font, under the default family too: the test font draws every glyph a full em wide, which would measure a
    // layout no phone draws (as test/card_overall_stars_test.dart does).
    final ByteData font = ByteData.sublistView(File('assets/fonts/font.ttf').readAsBytesSync());
    for (final String family in <String>['font', 'Roboto']) {
      await (FontLoader(family)..addFont(Future<ByteData>.value(font))).load();
    }
  });
  tearDown(() => isGuestUser = wasGuest);

  test('the sentence: «يرد عادةً» then the model\'s own «خلال …», for an hour, hours and days alike', () {
    expect(responseBadgeWords('خلال ساعة'), 'يرد عادةً خلال ساعة');
    expect(responseBadgeWords(_worker(days: 47).responseLabel!), 'يرد عادةً خلال 47 يومًا');
    expect(responseBadgeWords(_worker(days: 3).responseLabel!), 'يرد عادةً خلال 3 أيام');
  });

  testWidgets('the directory card says what the 47 days are: «يرد عادةً خلال 47 يومًا», and never the bare «خلال 47 يومًا»',
      (WidgetTester tester) async {
    await _pumpCard(tester, _worker(days: 47));
    expect(find.text('يرد عادةً خلال 47 يومًا'), findsOneWidget);
    expect(find.text('خلال 47 يومًا'), findsNothing, reason: 'the number with no word before it is what the walk flagged');
  });

  for (final double scale in <double>[1.0, 1.3]) {
    testWidgets('on a 360 phone at text ×$scale the sentence is drawn whole on one line, beside the finished jobs',
        (WidgetTester tester) async {
      await _pumpCard(tester, _worker(days: 47), textScale: scale);
      final Finder words = find.text('يرد عادةً خلال 47 يومًا');
      expect(words, findsOneWidget);
      final RenderParagraph paragraph = tester.renderObject<RenderParagraph>(words);
      expect(paragraph.didExceedMaxLines, isFalse, reason: 'cut with «…»: the number is the part a customer reads');
      expect(find.text('12 عمل منجز'), findsOneWidget);
      expect(tester.takeException(), isNull, reason: 'no overflow');
    });
  }

  testWidgets('a contractor who has not answered three projects draws no pill at all (as before)', (WidgetTester tester) async {
    final UserModel few = UserModel.fromJson(<String, dynamic>{
      'apiId': '01a0c1d2-0000-7000-8000-00000000cd02', 'name': 'مقاول', 'location': 'الرياض', 'jobsDoneCount': 2,
      'quoteResponses': 2, 'quoteResponseMinutes': 100, 'image': '', 'personalImage': '',
    });
    await _pumpCard(tester, few);
    expect(find.textContaining('يرد عادةً'), findsNothing);
  });
}
