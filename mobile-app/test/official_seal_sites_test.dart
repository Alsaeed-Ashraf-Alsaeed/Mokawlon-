// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// NO MOKAWLON SEAL AT ANY OF ITS SIX LIST AND PAGE PLACES (legal issue 17; the owner, 10 Dec 2026: «don't display the mokalwon verifcation
// badge only»). From 27 Nov to 10 Dec the platform's own seal, `OfficialBadge(OfficialMark.mokawlon)`, stood beside a verified contractor's
// name on the directory card, the contractor's page, the home strip's rated card, the gallery tile, the photograph's page and a book's row
// (pathwalk item 50). Now NO status draws it, «verified» included: no seal, no plain tick (the `Icons.verified` the card once drew for anyone
// who typed a number into a signup field), and nothing read aloud as «موثّق من منصة مقاولون». The places keep their layout: a long name is
// still drawn whole inside its card or screen, at the text sizes a phone uses. The other places (the public profile, the property page, the
// goods page, the chat card and the header) have their own suites beside the screens they belong to.
import 'dart:io' show File;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show ByteData, FontLoader;
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/ideabooks_remote.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/idea_model.dart';
import 'package:real_state/logic/favourites/saved_contractors.dart';
import 'package:real_state/logic/ideas/ideabooks_store.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:real_state/main.dart' show isGuestUser;
import 'package:real_state/ui/pages/each_worker_page.dart';
import 'package:real_state/ui/pages/idea_photo_page.dart';
import 'package:real_state/ui/pages/ideabook_page.dart';
import 'package:real_state/ui/widgets/badges/official_badge.dart';
import 'package:real_state/ui/widgets/contractor_card.dart';
import 'package:real_state/ui/widgets/home/animations.dart' show PressableCard;
import 'package:real_state/ui/widgets/home/rated_workers_carousel.dart';
import 'package:real_state/ui/widgets/ideas/idea_tile.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// What the platform's seal read aloud (COPY-FINAL «50»), as a pattern: the words may stand alone or be merged into the label of
/// the line they are in.
final RegExp _spoken = RegExp(RegExp.escape('موثّق من منصة مقاولون'));

/// Every status the server could say. None of them draws a seal now; «verified» first, the one that did.
const List<String?> _statuses = <String?>['verified', 'unverified', 'pending', 'rejected', null, 'platinum'];

/// A name that fills two lines of a card at 360 wide in the app's own font.
const String _longName = 'مؤسسة قمم الحديثة للمقاولات العامة والتجارة والصيانة والتشغيل';

UserModel _worker(String? status, {bool nafath = false, String name = 'مقاول 1'}) => UserModel.fromJson(<String, dynamic>{
      'apiId': '01a0c1d2-0000-7000-8000-00000000cd07', 'name': name, 'phone': '', 'wasCustomer': false, 'location': 'الرياض',
      'overall': <String, dynamic>{'count': 7, 'avg': 4.5}, 'isAvailable': true, 'image': '', 'personalImage': '',
      'nafathVerified': nafath,
      if (status != null) 'verificationStatus': status,
    });

Future<void> _phone(WidgetTester tester, {double width = 360}) async {
  tester.view.devicePixelRatio = 3;
  tester.view.physicalSize = Size(width * 3, 800 * 3);
  addTearDown(tester.view.reset);
}

Widget _app(Widget home, {double textScale = 1.0}) => ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        builder: (BuildContext context, Widget? child) =>
            MediaQuery(data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(textScale)), child: child!),
        home: Directionality(textDirection: TextDirection.rtl, child: home),
      ),
    );

/// No seal of any kind where only the platform's could have stood: no badge, no rosette, no tick, and nothing read aloud as the
/// platform's words. (The fixtures carry no «نفاذ» and no «فال» unless a test says so.)
void _expectNoSeal(WidgetTester tester, {required String why}) {
  expect(find.byType(OfficialBadge), findsNothing, reason: why);
  expect(find.byIcon(Icons.verified), findsNothing, reason: '$why: no rosette and no plain tick');
  expect(find.bySemanticsLabel(_spoken), findsNothing, reason: '$why: nothing read aloud as the platform\'s seal');
}

/// [box] painted with real numbers, inside [within]: a name the place still draws whole.
void _expectInside(WidgetTester tester, Finder box, {required Rect within, required String why}) {
  final Rect r = tester.getRect(box);
  expect(r.isFinite && r.width > 0, isTrue, reason: '$why: painted rect $r');
  expect(within.inflate(0.5).contains(r.topLeft) && within.inflate(0.5).contains(r.bottomRight), isTrue, reason: '$why: painted rect $r is outside $within');
}

void main() {
  late bool wasGuest;
  setUp(() async {
    wasGuest = isGuestUser;
    isGuestUser = true;
    SharedPreferences.setMockInitialValues(<String, Object>{});
    SavedContractors.instance.clearInMemory();
    await SavedContractors.instance.load();
    // THE APP'S OWN FONT, under the default family too: the test font draws every glyph a full em wide, which measures a layout no phone draws
    // (a name that fills two lines there fits one line here, and the other way round), as contractor_card_response_words_test.dart does.
    final ByteData font = ByteData.sublistView(File('assets/fonts/font.ttf').readAsBytesSync());
    for (final String family in <String>['font', 'Roboto']) {
      await (FontLoader(family)..addFont(Future<ByteData>.value(font))).load();
    }
  });
  tearDown(() => isGuestUser = wasGuest);

  group('the directory card (contractor_card.dart)', () {
    for (final String? status in _statuses) {
      testWidgets('status ${status ?? 'absent'}: no seal', (WidgetTester tester) async {
        await _phone(tester);
        await tester.pumpWidget(_app(Scaffold(body: ListView(children: <Widget>[ContractorCard(worker: _worker(status), onTap: () {})]))));
        await tester.pump(const Duration(milliseconds: 50));
        expect(find.text('مقاول 1'), findsOneWidget, reason: 'CONTROL: the card is built');
        _expectNoSeal(tester, why: 'card, $status');
        expect(tester.takeException(), isNull);
      });
    }
  });

  group('the directory card with a long name', () {
    testWidgets('a verified contractor\'s name of two lines: drawn inside the card, no seal, nothing overflows', (WidgetTester tester) async {
      await _phone(tester);
      await tester.pumpWidget(_app(Scaffold(body: ListView(children: <Widget>[ContractorCard(worker: _worker('verified', name: _longName), onTap: () {})]))));
      await tester.pump(const Duration(milliseconds: 50));
      final Finder card = find.byType(ContractorCard);
      final Finder name = find.textContaining(_longName.substring(0, 12));
      expect(name, findsOneWidget, reason: 'CONTROL: the name is drawn');
      _expectInside(tester, name, within: tester.getRect(card), why: 'card, long name');
      _expectNoSeal(tester, why: 'card, long name');
      expect(tester.takeException(), isNull);
    });
  });

  group('the contractor\'s own page (each_worker_page.dart)', () {
    Future<void> pump(WidgetTester tester, UserModel worker) async {
      await _phone(tester);
      final UsersCubit users = UsersCubit();
      addTearDown(users.close);
      await tester.pumpWidget(BlocProvider<NotificationsCubit>(
        create: (_) => NotificationsCubit(),
        child: _app(BlocProvider<UsersCubit>.value(value: users, child: EachWorkerPage(worker: worker))),
      ));
      for (int i = 0; i < 20; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
    }

    Future<void> leave(WidgetTester tester) async {
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump(const Duration(seconds: 6));
    }

    for (final String? status in _statuses) {
      testWidgets('status ${status ?? 'absent'}: no seal', (WidgetTester tester) async {
        await pump(tester, _worker(status));
        expect(find.text('مقاول 1'), findsOneWidget, reason: 'CONTROL: the page is built');
        _expectNoSeal(tester, why: 'page, $status');
        await leave(tester);
      });
    }

    testWidgets('a verified contractor\'s name of two lines: drawn inside the screen, no seal', (WidgetTester tester) async {
      await pump(tester, _worker('verified', name: _longName));
      final Finder name = find.textContaining(_longName.substring(0, 12));
      expect(name, findsOneWidget, reason: 'CONTROL: the page is built');
      _expectInside(tester, name.first, within: const Rect.fromLTWH(0, 0, 360, 800), why: 'page, long name');
      _expectNoSeal(tester, why: 'page, long name');
      await leave(tester);
    });

    testWidgets('«نفاذ» is the only mark of a verified contractor with «نفاذ»: the state\'s, never the platform\'s beside it', (WidgetTester tester) async {
      await pump(tester, _worker('verified', nafath: true));
      expect(find.byKey(const ValueKey<String>('workerNafath')), findsOneWidget, reason: 'CONTROL: «نفاذ» is drawn');
      expect(find.byType(OfficialBadge), findsOneWidget, reason: 'and it is the only badge');
      expect(tester.widget<OfficialBadge>(find.byType(OfficialBadge)).mark, OfficialMark.nafath);
      expect(find.bySemanticsLabel(_spoken), findsNothing);
      await leave(tester);
    });
  });

  group('the home strip\'s rated card (rated_workers_carousel.dart)', () {
    for (final double scale in <double>[1.0, 1.3]) {
      testWidgets('no seal on any card, the verified one included, in a name that runs to two lines, at 360 wide and text ×$scale: nothing overflows',
          (WidgetTester tester) async {
        await _phone(tester);
        final List<UserModel> workers = <UserModel>[
          for (final String? s in _statuses)
            UserModel.fromJson(<String, dynamic>{
              'phone': 'p-$s', 'name': 'مؤسسة قمم الحديثة للمقاولات العامة والتجارة', 'wasCustomer': false, 'location': 'الرياض',
              'overall': <String, dynamic>{'count': 3, 'avg': 4.0}, 'image': '', 'personalImage': '',
              if (s != null) 'verificationStatus': s,
            }),
        ];
        final UsersCubit cubit = _Stub(WorkersByRatingStates(workersByRating: workers, completed: true));
        addTearDown(cubit.close);
        await tester.pumpWidget(_app(
          BlocProvider<UsersCubit>.value(value: cubit, child: const Scaffold(body: SingleChildScrollView(child: RatedWorkersSection()))),
          textScale: scale,
        ));
        await tester.pump();
        // The cards fade in: nothing is read aloud from a card that is still transparent.
        await tester.pump(const Duration(seconds: 1));
        // The row scrolls: six cards, the first ones on screen. The first is the verified one.
        expect(find.byType(RatedWorkersCarousel), findsOneWidget, reason: 'CONTROL: the strip is built');
        expect(find.textContaining('مؤسسة قمم', findRichText: true), findsWidgets, reason: 'CONTROL: the names are drawn');
        _expectNoSeal(tester, why: 'rated cards, ×$scale');
        expect(tester.takeException(), isNull, reason: 'the name\'s fixed two-line block holds');
      });
    }
  });

  // The rated card's name keeps its fixed two-line block whatever its length, now with no seal beside it (pathwalk R5 A4, REVIEW S1 held
  // the seal there; legal issue 17 took it away). Held in the app's own font, for names of three lengths, at the text sizes a phone uses.
  group('the home strip\'s rated card: a verified contractor\'s name of any length, no seal', () {
    const Map<String, String> names = <String, String>{
      'short': 'سلطان',
      'two lines': 'مؤسسة قمم الحديثة للمقاولات العامة والتجارة',
      'more than two lines': 'مؤسسة قمم الحديثة للمقاولات العامة والتجارة والصيانة والتشغيل والإنشاءات',
    };
    for (final double scale in <double>[1.0, 1.3]) {
      for (final MapEntry<String, String> n in names.entries) {
        testWidgets('${n.key}, text ×$scale: the name is drawn inside the card, no seal, nothing overflows', (WidgetTester tester) async {
          await _phone(tester);
          final UserModel worker = UserModel.fromJson(<String, dynamic>{
            'phone': 'p-v', 'name': n.value, 'wasCustomer': false, 'location': 'الرياض',
            'overall': <String, dynamic>{'count': 3, 'avg': 4.0}, 'image': '', 'personalImage': '', 'verificationStatus': 'verified',
          });
          final UsersCubit cubit = _Stub(WorkersByRatingStates(workersByRating: <UserModel>[worker], completed: true));
          addTearDown(cubit.close);
          await tester.pumpWidget(_app(
            BlocProvider<UsersCubit>.value(value: cubit, child: const Scaffold(body: SingleChildScrollView(child: RatedWorkersSection()))),
            textScale: scale,
          ));
          await tester.pump();
          await tester.pump(const Duration(seconds: 1));
          expect(find.byType(RatedWorkersCarousel), findsOneWidget, reason: 'CONTROL: the strip is built');
          final Finder name = find.textContaining(n.value, findRichText: true);
          expect(name, findsOneWidget, reason: 'CONTROL: the name is drawn');
          final Rect card = tester.getRect(find.ancestor(of: name, matching: find.byType(PressableCard)).first);
          _expectInside(tester, name, within: card, why: '«${n.key}», ×$scale');
          _expectNoSeal(tester, why: '«${n.key}», ×$scale');
          expect(tester.takeException(), isNull);
        });
      }
    }
  });

  // The data is still carried (a saved book keeps it, and a moderator's tools may read it); no place draws it.
  test('THE GALLERY\'S PROJECTION: a photograph carries contractorVerified for a verified contractor and for no other status', () {
    for (final String? status in _statuses) {
      final bool shows = status == 'verified';
      final UserModel contractor = UserModel.fromJson(<String, dynamic>{
        'phone': 'p-1', 'name': 'مقاول 1', 'wasCustomer': false, 'location': 'الرياض',
        'projects': <dynamic>[<String, dynamic>{'imageUrl': 'https://files.example.invalid/a.webp', 'name': 'مجلس', 'date': '2026-08-23 10:00:00.000'}],
        if (status != null) 'verificationStatus': status,
      });
      final List<IdeaPhoto> photos = IdeaPhoto.fromContractor(contractor);
      expect(photos, hasLength(1), reason: 'CONTROL: the portfolio is projected');
      expect(photos.single.contractorVerified, shows, reason: 'status ${status ?? 'absent'}');
    }
  });

  group('the gallery tile (idea_tile.dart)', () {
    IdeaPhoto photo(bool verified, {String name = 'مقاول الاختبار'}) => IdeaPhoto(
          imageUrl: '', title: 'مجلس', note: '', contractorPhone: 'p-1', contractorName: name, contractorImageUrl: '',
          contractorLocation: 'الخرج', contractorVerified: verified);

    testWidgets('a verified maker\'s name of two lines: drawn inside the tile, no seal', (WidgetTester tester) async {
      await _phone(tester);
      await tester.pumpWidget(_app(Scaffold(body: Center(child: SizedBox(width: 170, height: 230, child: IdeaTile(photo: photo(true, name: _longName), onTap: () {}))))));
      await tester.pump(const Duration(milliseconds: 50));
      final Finder name = find.textContaining(_longName.substring(0, 12));
      expect(name, findsOneWidget, reason: 'CONTROL: the attribution is drawn');
      _expectInside(tester, name, within: tester.getRect(find.byType(IdeaTile)), why: 'tile, long name');
      _expectNoSeal(tester, why: 'tile, long name');
    });

    for (final bool verified in <bool>[true, false]) {
      testWidgets('contractorVerified $verified: no seal', (WidgetTester tester) async {
        await _phone(tester);
        await tester.pumpWidget(_app(Scaffold(body: Center(child: SizedBox(width: 170, height: 230, child: IdeaTile(photo: photo(verified), onTap: () {}))))));
        await tester.pump(const Duration(milliseconds: 50));
        expect(find.text('مقاول الاختبار'), findsOneWidget, reason: 'CONTROL: the attribution is drawn');
        _expectNoSeal(tester, why: 'tile, $verified');
      });
    }
  });

  group('the photograph\'s page (idea_photo_page.dart)', () {
    testWidgets('a verified contractor\'s name that fills the line: drawn inside the screen, no seal', (WidgetTester tester) async {
      await _phone(tester);
      final UsersCubit users = UsersCubit();
      addTearDown(users.close);
      const IdeaPhoto photo = IdeaPhoto(
          imageUrl: '', title: 'مجلس', note: '', contractorPhone: 'p-1', contractorName: _longName, contractorImageUrl: '',
          contractorLocation: 'الخرج', contractorVerified: true);
      await tester.pumpWidget(BlocProvider<NotificationsCubit>(
        create: (_) => NotificationsCubit(),
        child: _app(BlocProvider<UsersCubit>.value(value: users, child: const IdeaPhotoPage(photo: photo))),
      ));
      for (int i = 0; i < 6; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
      final Finder name = find.textContaining(_longName.substring(0, 12));
      expect(name, findsWidgets, reason: 'CONTROL: the name is drawn');
      _expectInside(tester, name.first, within: const Rect.fromLTWH(0, 0, 360, 800), why: 'photo page, long name');
      _expectNoSeal(tester, why: 'photo page, long name');
      await tester.pump(const Duration(seconds: 6));
    });

    for (final bool verified in <bool>[true, false]) {
      testWidgets('contractorVerified $verified: no seal', (WidgetTester tester) async {
        await _phone(tester);
        final UsersCubit users = UsersCubit();
        addTearDown(users.close);
        final IdeaPhoto photo = IdeaPhoto(
            imageUrl: '', title: 'مجلس', note: '', contractorPhone: 'p-1', contractorName: 'مقاول الاختبار', contractorImageUrl: '',
            contractorLocation: 'الخرج', contractorVerified: verified);
        await tester.pumpWidget(BlocProvider<NotificationsCubit>(
          create: (_) => NotificationsCubit(),
          child: _app(BlocProvider<UsersCubit>.value(value: users, child: IdeaPhotoPage(photo: photo))),
        ));
        for (int i = 0; i < 6; i++) {
          await tester.pump(const Duration(milliseconds: 100));
        }
        expect(find.text('مقاول الاختبار'), findsWidgets, reason: 'CONTROL: the name is drawn');
        _expectNoSeal(tester, why: 'photo page, $verified');
        await tester.pump(const Duration(seconds: 6));
      });
    }
  });

  group('a book\'s row (ideabook_page.dart)', () {
    for (final bool verified in <bool>[true, false]) {
      testWidgets('contractorVerified $verified: no seal', (WidgetTester tester) async {
        await _phone(tester);
        const String owner = 'p-owner';
        final Ideabook book = Ideabook(
          id: '01a0c1d2-0000-7000-8000-0000000000b1', title: 'دفتر', createdAt: '', updatedAt: '2026-11-01T10:00:00.000Z',
          items: <IdeaItem>[
            IdeaItem(
              photo: IdeaPhoto(
                  imageUrl: 'https://files.example.invalid/ideas/1.webp', title: 'مجلس', note: '', contractorPhone: 'p-1', contractorName: 'مقاول الاختبار',
                  contractorImageUrl: '', contractorLocation: 'الخرج', contractorVerified: verified),
              savedAt: '2026-11-01T10:00:00.000Z',
            ),
          ],
        );
        SharedPreferences.setMockInitialValues(<String, Object>{
          'ideabooks|$owner': <String>[book.encode()],
          'ideabooks|$owner|syncedAt': DateTime.now().millisecondsSinceEpoch,
        });
        Ideabooks.instance.remoteForTesting = _Shelf();
        Ideabooks.instance.clearInMemory();
        await Ideabooks.instance.load(owner: owner);
        addTearDown(() {
          Ideabooks.instance.remoteForTesting = null;
          Ideabooks.instance.clearInMemory();
        });
        final UsersCubit users = UsersCubit()..phone = owner;
        addTearDown(users.close);
        await tester.pumpWidget(_app(BlocProvider<UsersCubit>.value(value: users, child: const IdeabookPage(bookId: '01a0c1d2-0000-7000-8000-0000000000b1'))));
        for (int i = 0; i < 8; i++) {
          await tester.pump(const Duration(milliseconds: 100));
        }
        expect(find.text('مقاول الاختبار'), findsOneWidget, reason: 'CONTROL: the row is drawn');
        _expectNoSeal(tester, why: 'book row, $verified');
      });
    }
  });
}

class _Stub extends UsersCubit {
  _Stub(UserStates initial) {
    emit(initial);
  }
}

class _Shelf implements IdeabooksRemote {
  @override
  Future<IdeabooksPull> pull(String ownerPhone, Map<String, String> mine) async => const IdeabooksPull();
  @override
  Future<String?> save({required String ownerPhone, required Ideabook book}) async => null;
  @override
  Future<void> delete({required String ownerPhone, required String bookId}) async {}
}
