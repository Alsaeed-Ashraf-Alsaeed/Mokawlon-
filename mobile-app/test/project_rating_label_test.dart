// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE CONTRACTOR'S PROJECT RATING SAYS WHAT IT IS (owner, 12 Nov 2026: the profile's rating card is the combination of the three kinds,
// and the directory keeps the project rating; gen4 asked that the cards showing it say so). Three places draw it: the strip on the
// account's own profile, the public contractor page, and the directory card. The strip and the public page are heavy screens, so each
// is held to the ONE phrase that names it, read from the source (a label typed in place would drift from the page that lists the
// kinds), and the phrase itself is pinned as text: a pin on names does not pin text. The directory card is light, so it is PUMPED:
// the owner asked for the words on it in plain sight («with the words too»), which a source pin cannot see, and putting words on a
// card that shares its row with the contractor's name is a layout question, answered here on a small phone with large text.
import 'dart:io' show File;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show ByteData, FontLoader;
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/ratings_summary_model.dart';
import 'package:real_state/logic/favourites/saved_contractors.dart';
import 'package:real_state/main.dart' show isGuestUser;
import 'package:real_state/ui/widgets/contractor_card.dart';
import 'package:shared_preferences/shared_preferences.dart';

String _src(String path) => File(path).readAsStringSync();

const String _phrase = 'تقييم المشاريع';
// A long name, as a company's often is: the row it shares with the rating is where words on the card would cost it.
const String _longName = 'مؤسسة ضحى القمة للمقاولات العامة والتشطيبات';

UserModel _worker({num? rating, bool available = true}) => UserModel.fromJson(<String, dynamic>{
      // An API id, so the heart is drawn and takes its place in the row, as on the directory.
      'apiId': '01a0c1d2-0000-7000-8000-00000000cd01',
      'name': _longName,
      'location': 'الرياض',
      if (rating != null) 'commulativeRating': rating,
      'isAvailable': available,
    });

/// The card on a phone [width] logical pixels wide, with the system's text scaled by [textScale].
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
    // layout no phone draws (as test/home_strip_remount_test.dart does).
    final ByteData font = ByteData.sublistView(File('assets/fonts/font.ttf').readAsBytesSync());
    for (final String family in <String>['font', 'Roboto']) {
      await (FontLoader(family)..addFont(Future<ByteData>.value(font))).load();
    }
  });
  tearDown(() => isGuestUser = wasGuest);

  test('each kind names its own rating in one phrase: «تقييم» and the kind\'s plural', () {
    expect(RatingKind.project.ratingOf, 'تقييم المشاريع');
    expect(RatingKind.property.ratingOf, 'تقييم العقارات');
    expect(RatingKind.good.ratingOf, 'تقييم السلع');
  });

  test('neither the own profile nor the public contractor page draws a row of numbers naming a rating (owner, 15 Nov: «remove the whole row»)', () {
    final String strip = _src('lib/ui/widgets/profile/profile_shell.dart');
    expect(strip, isNot(contains('ratingOf')), reason: 'the own profile\'s header names no rating: the ratings card under it does');
    final String page = _src('lib/ui/pages/each_worker_page.dart');
    expect(page, isNot(contains('RatingKind.project.ratingOf')), reason: 'the public page\'s header has no row of numbers either (owner, 15 Nov)');
    expect(page, isNot(contains("'التقييم',\n                  Icons.star,")), reason: 'the public page names the rating again by a bare word');
  });

  testWidgets('THE DIRECTORY CARD SHOWS THE WORDS: «تقييم المشاريع» in plain sight, UNDER the number, not behind a press and hold',
      (WidgetTester tester) async {
    await _pumpCard(tester, _worker(rating: 4.6));
    expect(find.text('4.6'), findsOneWidget);
    expect(find.text(_phrase), findsOneWidget, reason: 'the card does not say what its number is');
    expect(find.byTooltip(_phrase), findsNothing, reason: 'the words are hidden behind a press and hold again');
    final Rect number = tester.getRect(find.text('4.6'));
    final Rect words = tester.getRect(find.text(_phrase));
    expect(words.top, greaterThanOrEqualTo(number.bottom), reason: 'the words are beside the number, not under it');
    expect(tester.takeException(), isNull);
  });

  testWidgets('THE NAME KEEPS ITS ROOM: on a 360 phone the contractor\'s name keeps at least half the card, and with large text (1.3), '
      'the «busy» pill and a 320 phone nothing in the card overflows', (WidgetTester tester) async {
    await _pumpCard(tester, _worker(rating: 4.6));
    final double card = tester.getSize(find.byType(ContractorCard)).width;
    final double name = tester.getSize(find.text(_longName)).width;
    expect(name, greaterThanOrEqualTo(card / 2), reason: 'the words took the name\'s room: name $name of card $card');
    for (final double width in <double>[360, 320]) {
      await _pumpCard(tester, _worker(rating: 4.6, available: false), width: width, textScale: 1.3);
      expect(tester.takeException(), isNull, reason: 'a row of the card overflowed at $width with large text');
      expect(find.text(_phrase), findsOneWidget);
    }
  });

  testWidgets('a screen reader reads the card as one, and the words right after the number', (WidgetTester tester) async {
    final SemanticsHandle handle = tester.ensureSemantics();
    await _pumpCard(tester, _worker(rating: 4.6));
    final String label = tester.getSemantics(find.text('4.6')).label;
    expect(label, contains(_longName), reason: 'the card is no longer read as one');
    expect(label, contains('4.6\n$_phrase'), reason: 'the number is read without saying what it is');
    handle.dispose();
  });

  testWidgets('an unrated contractor says «جديد», and names no rating it does not have', (WidgetTester tester) async {
    await _pumpCard(tester, _worker());
    expect(find.text('جديد'), findsOneWidget);
    expect(find.textContaining(_phrase), findsNothing, reason: 'an unrated card names a rating');
    expect(tester.takeException(), isNull);
  });

  test('the ratings page\'s line under a kind\'s tab uses the same phrase', () {
    expect(_src('lib/ui/pages/ratings_page.dart'), contains("'\${kind.ratingOf} · \${rating.count}'"));
  });
}
