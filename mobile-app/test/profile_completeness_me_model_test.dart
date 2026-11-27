// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «ملفك مكتمل N%» ON THE ACCOUNT'S OWN PROFILE, scored over the model it is really given: the one built from `/me` (pathwalk, 27 Nov 2026; the walk's F53, «Mikael 2
// (Nafath + FAL, name, photo) reads 0%»). What was found, from the code:
//   * the model IS the API's: `meJsonFromApi` carries the name, the photo, the about, the trades and the hourly rate the card counts, and the two badges it does not;
//   * the card scores five things, 35 / 20 / 20 / 15 / 10: trades, hourly rate, about, photo, past works. Name, Nafath and FAL are not among them;
//   * the photo counts the moment `imageUrl` is not empty, so a profile whose photo comes through never reads 0 (the walk's own page drew the role's fallback
//     avatar, the worker with the plans, which is what an empty `imageUrl` draws: F18);
//   * the past works are read from `user.projects`, which `/me` NEVER fills (the account's works are read on their own page): the 10 were unreachable, every
//     account was scored out of 100 with 10 it could not earn, and told «أضف أعمالًا سابقة» about works nobody had asked after.
// So a model that does not carry the works is scored over what it does carry (the four terms, 90), and not told about works; one that does carry them counts them.
// Fixtures: none phone-shaped (backend/etl/fixtures/known-numbers.txt).
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/me_api.dart' show userModelFromMe;
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/profile_completeness.dart';
import 'package:real_state/ui/widgets/profile/completeness_card.dart';

/// `GET /me` for a contractor, as `backend/core/src/me.ts` `readMe` answers it: only what the test names is filled.
Map<String, dynamic> _me({
  String imageUrl = '',
  String aboutMe = '',
  String? hourlyRateText,
  List<String> trades = const <String>[],
  bool nafath = true,
  bool fal = true,
  String role = 'contractor',
}) =>
    <String, dynamic>{
      'id': '01a0c1d2-0000-7000-8000-0000000000a1',
      'phone': null,
      'name': 'مقاول للاختبار',
      'slug': 'contractor-test',
      'role': role,
      'city': <String, dynamic>{'id': 1, 'name': 'الرياض'},
      'imageUrl': imageUrl,
      'aboutMe': aboutMe,
      'verificationStatus': 'unverified',
      'nafathVerified': nafath,
      'falVerified': fal,
      'createdAt': '2026-11-01T10:00:00.000Z',
      'contractor': <String, dynamic>{
        'isAvailable': true,
        'hourlyRateText': hourlyRateText,
        'trades': <Map<String, dynamic>>[
          for (final String t in trades) <String, dynamic>{'id': 1, 'label': t, 'primary': true},
        ],
      },
    };

ProfileCompleteness _of(Map<String, dynamic> me) => ProfileCompleteness.of(userModelFromMe(me));

void main() {
  group('the model the card is given is the API\'s, and carries what the card counts', () {
    test('every counted field arrives from /me: trades, hourly rate, about, photo (so a filled profile is not scored from an empty model)', () {
      final UserModel user = userModelFromMe(_me(
        imageUrl: '/files/photo-1.jpg',
        aboutMe: 'خبرة عشر سنوات',
        hourlyRateText: '120 ريال',
        trades: <String>['كهربائي'],
      ));
      expect(<Object>[user.services, user.hourlyRate, user.aboutMe, user.imageUrl], <Object>[<dynamic>['كهربائي'], '120 ريال', 'خبرة عشر سنوات', '/files/photo-1.jpg']);
      expect(user.projects, isEmpty, reason: '/me never carries the works: the card must not read them as «none»');
      expect(user.portfolioTotal, isNull, reason: 'and it carries no count of them either');
    });
  });

  group('the account of the walk (Nafath, FAL and a name)', () {
    test('WITH ITS PHOTO it reads 17%, never 0: the photo counts (15 of the 90 the card can know)', () {
      final ProfileCompleteness c = _of(_me(imageUrl: '/files/photo-1.jpg'));
      expect(c.percent, 17);
      expect(c.gaps.map((ProfileGap g) => g.label), isNot(contains('أضف صورة لملفك')), reason: 'the photo it has is not asked for again');
      expect(c.topGap!.label, 'أضف تخصصاتك');
    });

    test('WITH NO PHOTO (the fallback avatar the walk saw) and nothing else counted it reads 0%, and says what to add first: its trades', () {
      final ProfileCompleteness c = _of(_me());
      expect(c.percent, 0);
      expect(c.shouldPrompt, isTrue);
      expect(c.topGap!.label, 'أضف تخصصاتك');
      expect(c.gaps.map((ProfileGap g) => g.label), <String>['أضف تخصصاتك', 'حدد سعر ساعة العمل', 'اكتب نبذة عنك', 'أضف صورة لملفك'],
          reason: 'the four it can know, most costly first, and not the works');
    });
  });

  group('a profile filled in is complete, and a profile half filled is half', () {
    test('FULLY FILLED: trades, rate, about and photo from /me read 100%, with nothing left to say and no card', () {
      final ProfileCompleteness c = _of(_me(
        imageUrl: '/files/photo-1.jpg',
        aboutMe: 'خبرة عشر سنوات',
        hourlyRateText: '120 ريال',
        trades: <String>['كهربائي', 'سباك'],
      ));
      expect(c.percent, 100, reason: 'the 10 for works was unreachable from /me: a full profile read 90, with a gap for works nobody asked after');
      expect(c.isComplete, isTrue);
      expect(c.gaps, isEmpty);
      expect(c.shouldPrompt, isFalse);
    });

    test('PARTLY FILLED: trades and a rate read 61% (55 of 90), and the next thing to add is the about, then the photo', () {
      final ProfileCompleteness c = _of(_me(hourlyRateText: '120 ريال', trades: <String>['كهربائي']));
      expect(c.percent, 61);
      expect(c.shouldPrompt, isTrue);
      expect(c.gaps.map((ProfileGap g) => g.label), <String>['اكتب نبذة عنك', 'أضف صورة لملفك']);
    });

    test('EACH TERM ALONE is its share of the 90: trades 39, rate 22, about 22, photo 17', () {
      expect(_of(_me(trades: <String>['كهربائي'])).percent, 39);
      expect(_of(_me(hourlyRateText: '120')).percent, 22);
      expect(_of(_me(aboutMe: 'نبذة')).percent, 22);
      expect(_of(_me(imageUrl: '/files/p.jpg')).percent, 17);
    });

    test('THE PROMPT\'S THRESHOLD DID NOT MOVE: every combination that was hidden (70 and over of 100) is still hidden, every one that was shown still shown', () {
      // The old points over 100, and the same profile scored over 90: no combination lands between 63 and 70, so the card shows for exactly the profiles it showed for.
      final List<({int old, ProfileCompleteness now})> cases = <({int old, ProfileCompleteness now})>[
        (old: 35 + 20 + 20 + 15, now: _of(_me(trades: <String>['x'], hourlyRateText: '1', aboutMe: 'a', imageUrl: 'p'))),
        (old: 35 + 20 + 15, now: _of(_me(trades: <String>['x'], hourlyRateText: '1', imageUrl: 'p'))),
        (old: 35 + 20 + 20, now: _of(_me(trades: <String>['x'], hourlyRateText: '1', aboutMe: 'a'))),
        (old: 35 + 20, now: _of(_me(trades: <String>['x'], hourlyRateText: '1'))),
        (old: 20 + 20 + 15, now: _of(_me(hourlyRateText: '1', aboutMe: 'a', imageUrl: 'p'))),
        (old: 35 + 15, now: _of(_me(trades: <String>['x'], imageUrl: 'p'))),
        (old: 0, now: _of(_me())),
      ];
      for (final ({int old, ProfileCompleteness now}) c in cases) {
        expect(c.now.shouldPrompt, c.old < 70, reason: 'was ${c.old} of 100, now ${c.now.percent}%');
      }
    });
  });

  group('the past works count where the model carries them, and are not guessed where it does not', () {
    UserModel withWorks({int? total, List<dynamic> projects = const <dynamic>[]}) {
      final UserModel u = userModelFromMe(_me(imageUrl: '/f.jpg', aboutMe: 'a', hourlyRateText: '1', trades: <String>['x']));
      u.portfolioTotal = total;
      u.projects = <dynamic>[...projects];
      return u;
    }

    test('SERVED AS NONE (portfolioTotal 0): 90%, the works asked for, the card still not shown (it stops before 100)', () {
      final ProfileCompleteness c = ProfileCompleteness.of(withWorks(total: 0));
      expect(c.percent, 90);
      expect(c.topGap!.label, 'أضف أعمالًا سابقة');
      expect(c.shouldPrompt, isFalse);
    });

    test('SERVED AS SOME (portfolioTotal 3), or a list that holds some: 100%, nothing to add', () {
      expect(ProfileCompleteness.of(withWorks(total: 3)).percent, 100);
      expect(ProfileCompleteness.of(withWorks(total: 3)).isComplete, isTrue);
      expect(ProfileCompleteness.of(withWorks(projects: <dynamic>[<String, dynamic>{'name': 'فيلا'}])).percent, 100);
    });

    test('NOT SERVED (the account\'s own model): not asked for, not counted short', () {
      final ProfileCompleteness c = ProfileCompleteness.of(withWorks());
      expect(c.percent, 100);
      expect(c.gaps.map((ProfileGap g) => g.label), isNot(contains('أضف أعمالًا سابقة')));
    });
  });

  test('a customer is never scored: 100%, nothing to say (the profile\'s other half is untouched)', () {
    final ProfileCompleteness c = _of(_me(role: 'customer'));
    expect(c.percent, 100);
    expect(c.gaps, isEmpty);
  });

  group('the card, drawn from /me', () {
    Future<void> pumpCard(WidgetTester tester, UserModel user) => tester.pumpWidget(ScreenUtilInit(
          designSize: const Size(400, 800),
          builder: (BuildContext context, Widget? _) => MaterialApp(
            home: Directionality(textDirection: TextDirection.rtl, child: Scaffold(body: ProfileCompletenessCard(user: user))),
          ),
        ));

    testWidgets('PARTLY FILLED: «ملفك مكتمل 61%» and the next thing to add', (WidgetTester tester) async {
      await pumpCard(tester, userModelFromMe(_me(hourlyRateText: '120 ريال', trades: <String>['كهربائي'])));
      expect(find.text('ملفك مكتمل 61%'), findsOneWidget);
      expect(find.text('اكتب نبذة عنك'), findsOneWidget);
    });

    testWidgets('FULLY FILLED: no card at all (it was «90%» over a gap for works, then hidden: it is simply not drawn)', (WidgetTester tester) async {
      await pumpCard(tester, userModelFromMe(_me(imageUrl: '/f.jpg', aboutMe: 'a', hourlyRateText: '1', trades: <String>['x'])));
      expect(find.textContaining('ملفك مكتمل'), findsNothing);
    });

    testWidgets('THE WALK\'S ACCOUNT WITH ITS PHOTO: «ملفك مكتمل 17%», not 0%', (WidgetTester tester) async {
      await pumpCard(tester, userModelFromMe(_me(imageUrl: '/files/photo-1.jpg')));
      expect(find.text('ملفك مكتمل 17%'), findsOneWidget);
      expect(find.text('ملفك مكتمل 0%'), findsNothing);
    });
  });
}
