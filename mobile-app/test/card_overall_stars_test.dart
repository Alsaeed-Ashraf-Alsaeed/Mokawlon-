// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE CARD'S STARS ARE THE OVERALL, WITH HOW MANY RATINGS IT IS MADE OF (owner, 15 Nov 2026, first-hand, asked which number
// «٤٫٥ نجوم فأعلى» should read: «use the starts on hte cards and this should be the over all rating which is the avrage of the three
// ratings types the goods the projects and hre properties»; and «one with 5 ratings can be on top of one with 20 rating with 4.9
// right»). The server serves `overall` {count, avg} on every contractor card (0456) beside the project figures, which stay what the
// contractor page's «تقييم المشاريع» shows. Here: the mapper keeps the two apart, the directory card draws «4.8 (12)» under
// «التقييم العام» and says it in one sentence, an unrated card says «جديد», a server with no `overall` leaves the card as it was, the
// home strip draws the count, and the words fit a small phone with large text.
import 'dart:io' show File;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart' show RenderParagraph;
import 'package:flutter/services.dart' show ByteData, FontLoader;
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/contractors_api.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/trades_api.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/ratings_summary_model.dart';
import 'package:real_state/logic/favourites/saved_contractors.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:real_state/main.dart' show isGuestUser;
import 'package:real_state/ui/pages/ratings_page.dart' show kRatingsOverall;
import 'package:real_state/ui/widgets/contractor_card.dart';
import 'package:real_state/ui/widgets/home/rated_workers_carousel.dart';
import 'package:real_state/ui/widgets/profile/profile_rating_card.dart' show kRatingCardOverall;
import 'package:real_state/ui/widgets/request/reputation_badge.dart';
import 'package:shared_preferences/shared_preferences.dart';

const String _overallWords = 'التقييم العام';
const String _projectWords = 'تقييم المشاريع';
// A long name, as a company's often is: the row it shares with the stars is where a wider pill would cost it.
const String _longName = 'مؤسسة ضحى القمة للمقاولات العامة والتشطيبات';

const Map<String, dynamic> _places = <String, dynamic>{
  'regions': <Map<String, dynamic>>[<String, dynamic>{'id': 1, 'name': 'منطقة الرياض'}],
  'cities': <Map<String, dynamic>>[
    <String, dynamic>{'id': 10, 'name': 'الرياض', 'regionId': 1, 'isRegion': true},
  ],
  'districts': <Map<String, dynamic>>[],
};
const Map<String, dynamic> _trades = <String, dynamic>{
  'items': <Map<String, dynamic>>[<String, dynamic>{'id': 3, 'label': 'سباكة'}],
};

/// A C1 card as the server sends it after 0456: the project figures and, beside them, the overall.
Map<String, dynamic> _wire({Object? overall = _absent, num? ratingAvg = 4.5, int ratingCount = 4}) => <String, dynamic>{
      'id': '01a0c1d2-0000-7000-8000-00000000cd02',
      'name': _longName,
      'imageUrl': '',
      'aboutMe': '',
      'cityId': 10,
      'regionId': 1,
      'verified': false,
      'isAvailable': true,
      'ratingCount': ratingCount,
      'ratingAvg': ratingAvg,
      if (!identical(overall, _absent)) 'overall': overall,
      'trades': <int>[3],
      'portfolioCount': 0,
      'responseMinutes': null,
      'joinedAt': '2026-11-01T00:00:00Z',
    };
const Object _absent = Object();

UserModel _fromWire(Map<String, dynamic> wire, {bool detail = false}) =>
    UserModel.fromJson(contractorJsonFromApi(wire, PlaceNames.fromJson(_places), TradeNames.fromJson(_trades), detail: detail));

/// The card's model with [overall] as the server's block, or none at all, and the project average [project].
UserModel _worker({Object? overall = _absent, num? project = 4.6, bool available = true}) => UserModel.fromJson(<String, dynamic>{
      // An API id, so the heart is drawn and takes its place in the row, as on the directory.
      'apiId': '01a0c1d2-0000-7000-8000-00000000cd01',
      'name': _longName,
      'location': 'الرياض',
      if (project != null) 'commulativeRating': project,
      if (!identical(overall, _absent)) 'overall': overall,
      'isAvailable': available,
      'image': '',
      'personalImage': '',
    });

Map<String, dynamic> _tally(int count, double? avg) => <String, dynamic>{'count': count, 'avg': avg};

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

/// Emits a fixed state and fetches nothing.
class _StubUsersCubit extends UsersCubit {
  _StubUsersCubit(UserStates initial) {
    emit(initial);
  }
}

Future<void> _pumpStrip(WidgetTester tester, List<UserModel> workers, {double width = 360, double textScale = 1.0}) async {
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
          child: BlocProvider<UsersCubit>(
            create: (_) => _StubUsersCubit(WorkersByRatingStates(workersByRating: workers, completed: true)),
            child: const Scaffold(body: SingleChildScrollView(child: RatedWorkersSection())),
          ),
        ),
      ),
    ),
  ));
  await tester.pump();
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
    // layout no phone draws (as test/project_rating_label_test.dart does).
    final ByteData font = ByteData.sublistView(File('assets/fonts/font.ttf').readAsBytesSync());
    for (final String family in <String>['font', 'Roboto']) {
      await (FontLoader(family)..addFont(Future<ByteData>.value(font))).load();
    }
  });
  tearDown(() => isGuestUser = wasGuest);

  group('the mapper keeps the overall and the project figures apart', () {
    test('a card and a contractor page (C1 and C2): the overall is its own field; the project average stays where the contractor '
        'page\'s «تقييم المشاريع» reads it', () {
      for (final bool detail in <bool>[false, true]) {
        final UserModel m = _fromWire(_wire(overall: _tally(12, 4.8)), detail: detail);
        expect(<Object?>[m.overallRating?.count, m.overallRating?.avg], <Object?>[12, 4.8], reason: 'detail: $detail');
        expect(m.commulativeRating, 4.5, reason: 'the project average became the overall (detail: $detail)');
        expect(ratingOf(m), 4.5, reason: 'the contractor page header would show the overall under «تقييم المشاريع»');
      }
    });

    test('an unrated contractor\'s overall is a count of 0 and no average; a server with no `overall` gives none at all', () {
      final UserModel none = _fromWire(_wire(overall: _tally(0, null), ratingAvg: null, ratingCount: 0));
      expect(<Object?>[none.overallRating?.count, none.overallRating?.avg], <Object?>[0, null]);
      expect(_fromWire(_wire()).overallRating, isNull, reason: 'an older server\'s card must leave the card as it was');
    });
  });

  group('cardStarsOf: what the card draws', () {
    test('the overall with its count, when the server sent one', () {
      final CardStars s = cardStarsOf(_worker(overall: _tally(12, 4.8)));
      expect(<Object?>[s.rating, s.count, s.overall], <Object?>[4.8, 12, true]);
    });

    test('no rating at all when the overall has none, whatever the project figure says', () {
      final CardStars s = cardStarsOf(_worker(overall: _tally(0, null), project: 4.6));
      expect(<Object?>[s.rating, s.count, s.overall], <Object?>[null, 0, true]);
    });

    test('the project rating with no count, when the server sent no overall', () {
      final CardStars s = cardStarsOf(_worker(project: 4.6));
      expect(<Object?>[s.rating, s.count, s.overall], <Object?>[4.6, 0, false]);
    });
  });

  test('a shared contractor carries the card\'s stars in words: the overall and its count, the project rating with no overall, '
      'nothing when unrated', () {
    expect(cardStarsShareLine(_worker(overall: _tally(12, 4.8), project: 4.6)), 'التقييم: 4.8 من 5، 12 تقييمًا');
    expect(cardStarsShareLine(_worker(overall: _tally(1, 5.0))), 'التقييم: 5.0 من 5، تقييم واحد');
    expect(cardStarsShareLine(_worker(project: 4.6)), 'التقييم: 4.6 من 5');
    expect(cardStarsShareLine(_worker(overall: _tally(0, null), project: 4.6)), isNull);
    expect(cardStarsShareLine(_worker(project: null)), isNull);
  });

  group('the directory card', () {
    testWidgets('draws «4.8 (12)» under «التقييم العام», not the project rating, and says it in one sentence',
        (WidgetTester tester) async {
      final SemanticsHandle handle = tester.ensureSemantics();
      await _pumpCard(tester, _worker(overall: _tally(12, 4.8), project: 4.6));
      expect(find.text('4.8 (12)'), findsOneWidget);
      expect(find.text(_overallWords), findsOneWidget, reason: 'the card does not say what its number is');
      expect(find.text(_projectWords), findsNothing, reason: 'the overall is labelled as the project rating');
      expect(find.text('4.6'), findsNothing, reason: 'the card still draws the project average');
      final Rect number = tester.getRect(find.text('4.8 (12)'));
      final Rect words = tester.getRect(find.text(_overallWords));
      expect(words.top, greaterThanOrEqualTo(number.bottom), reason: 'the words are beside the number, not under it');
      final String label = tester.getSemantics(find.byType(ContractorCard)).label;
      expect(label, contains('$_overallWords 4.8 من 5، 12 تقييمًا'), reason: 'a screen reader does not hear what the stars are');
      expect(label, isNot(contains('4.8 (12)')), reason: 'a screen reader reads the bracket instead of the sentence');
      expect(tester.takeException(), isNull);
      handle.dispose();
    });

    testWidgets('the count is said in Arabic: one, two, a few, many', (WidgetTester tester) async {
      final SemanticsHandle handle = tester.ensureSemantics();
      for (final (int n, String said) in <(int, String)>[(1, 'تقييم واحد'), (2, 'تقييمان'), (5, '5 تقييمات'), (12, '12 تقييمًا')]) {
        await _pumpCard(tester, _worker(overall: _tally(n, 4.5)));
        expect(find.text('4.5 ($n)'), findsOneWidget);
        expect(tester.getSemantics(find.byType(ContractorCard)).label, contains('$_overallWords 4.5 من 5، $said'));
      }
      handle.dispose();
    });

    testWidgets('an unrated contractor says «جديد», and names no rating and no count', (WidgetTester tester) async {
      await _pumpCard(tester, _worker(overall: _tally(0, null), project: 4.6));
      expect(find.text('جديد'), findsOneWidget);
      expect(find.textContaining(_overallWords), findsNothing, reason: 'an unrated card names a rating');
      expect(find.textContaining('4.6'), findsNothing, reason: 'an unrated card draws the project figure');
      expect(find.textContaining('('), findsNothing);
      expect(tester.takeException(), isNull);
    });

    testWidgets('with no overall from the server, the card is as it was: the project rating, no count, «تقييم المشاريع»',
        (WidgetTester tester) async {
      await _pumpCard(tester, _worker(project: 4.6));
      expect(find.text('4.6'), findsOneWidget);
      expect(find.text(_projectWords), findsOneWidget);
      expect(find.textContaining(_overallWords), findsNothing);
      expect(find.textContaining('('), findsNothing);
    });

    testWidgets('THE NAME KEEPS ITS ROOM with the count: at least 45% of a 360 card, busy or not', (WidgetTester tester) async {
      // Measured on 15 Nov at 360: the name had 197 of 360 beside «★ 4.6»; «★ 4.8 (12)» costs it 19 (178), «(1234)» 30 (167). The
      // name is one line, cut with «…», so the count costs a long name two or three letters and a short one nothing. The bar is
      // 45% of the card: what the count costs and no more. The words moved INTO the pill, the regression the old card's test was
      // written for, would leave the name about 140 (39%). The «busy» pill is under the name, so it takes none of the name's room.
      for (final int count in <int>[12, 1234]) {
        await _pumpCard(tester, _worker(overall: _tally(count, 4.8)));
        final double card = tester.getSize(find.byType(ContractorCard)).width;
        final double free = tester.getSize(find.text(_longName)).width;
        expect(free, greaterThanOrEqualTo(card * 0.45), reason: 'the pill took the name\'s room: name $free of card $card ($count)');
        await _pumpCard(tester, _worker(overall: _tally(count, 4.8), available: false));
        expect(tester.getSize(find.text(_longName)).width, free, reason: 'the «busy» pill takes the name\'s room again ($count)');
      }
    });
  });

  group('the «busy» pill says its words, under the name', () {
    for (final String name in <String>[_longName, 'مقاول 2']) {
      testWidgets('«غير متاح حاليًا» whole on a 360 phone beside «4.8 (12)», for «$name» (it was cut to «…» on every phone)',
          (WidgetTester tester) async {
        await _pumpCard(tester, UserModel.fromJson(<String, dynamic>{
          'apiId': '01a0c1d2-0000-7000-8000-00000000cd03', 'name': name, 'location': 'الرياض',
          'overall': _tally(12, 4.8), 'isAvailable': false, 'image': '', 'personalImage': ''}));
        final RenderParagraph words = tester.renderObject<RenderParagraph>(find.text('غير متاح حاليًا'));
        expect(words.didExceedMaxLines, isFalse, reason: 'the busy words are cut (a ${words.size.width}px box)');
        expect(tester.getRect(find.text('غير متاح حاليًا')).top, greaterThanOrEqualTo(tester.getRect(find.text(name)).bottom),
            reason: 'the busy pill is back in the name\'s row');
        expect(tester.takeException(), isNull);
      });
    }
  });

  group('nothing in the card overflows (each drawn fresh: a card drawn after another hid an overflow)', () {
    for (final double scale in <double>[1.0, 1.3]) {
      for (final double width in <double>[360, 320]) {
        for (final int count in <int>[12, 1234]) {
          for (final bool busy in <bool>[false, true]) {
            testWidgets('$width wide, text ×$scale, $count ratings${busy ? ', busy' : ''}', (WidgetTester tester) async {
              await _pumpCard(tester, _worker(overall: _tally(count, 4.8), available: !busy), width: width, textScale: scale);
              expect(tester.takeException(), isNull, reason: 'a row of the card overflowed');
              expect(find.text('4.8 ($count)'), findsOneWidget);
              expect(find.text(_overallWords), findsOneWidget);
              expect(find.text('غير متاح حاليًا'), busy ? findsOneWidget : findsNothing);
            });
          }
        }
      }
    }
  });

  group('the home strip «الأفضل تقييماً»', () {
    testWidgets('draws the overall and its count, at last (it drew the project average and a count that was always 0)',
        (WidgetTester tester) async {
      await _pumpStrip(tester, <UserModel>[_worker(overall: _tally(12, 4.8), project: 4.6)]);
      expect(find.text('4.8'), findsOneWidget);
      expect(find.text('(12)'), findsOneWidget);
      expect(find.text('4.6'), findsNothing, reason: 'the strip still draws the project average');
    });

    testWidgets('with no overall from the server, the project rating and no count, as before', (WidgetTester tester) async {
      await _pumpStrip(tester, <UserModel>[_worker(project: 4.6)]);
      expect(find.text('4.6'), findsOneWidget);
      expect(find.textContaining('('), findsNothing);
    });

    // The strip drew no count before (it counted `assessments`, which the API never fills), so its row never had to hold one.
    for (final double scale in <double>[1.0, 1.3]) {
      for (final double width in <double>[360, 320]) {
        for (final bool busy in <bool>[false, true]) {
          testWidgets('nothing overflows with a four-figure count: $width wide, text ×$scale${busy ? ', busy' : ''}',
              (WidgetTester tester) async {
            await _pumpStrip(tester, <UserModel>[_worker(overall: _tally(1234, 4.8), available: !busy)], width: width, textScale: scale);
            expect(tester.takeException(), isNull, reason: 'a row of the strip\'s card overflowed');
            expect(find.text('(1234)'), findsOneWidget);
          });
        }
      }
    }
  });

  test('one word for the overall everywhere: the card\'s, the ratings page\'s and the profile\'s ratings card\'s «التقييم العام» are '
      'the same text', () {
    expect(kOverallRatingWord, _overallWords);
    expect(kRatingsOverall, kOverallRatingWord);
    expect(kRatingCardOverall, kOverallRatingWord);
  });
}
