// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE MOKAWLON SEAL AT SIX OF ITS NINE PLACES (pathwalk item 50; the owner, 27 Nov 2026: the app's own badge is the Mokawlon icon inside
// a verification seal like Nafath's). The seal is `OfficialBadge(OfficialMark.mokawlon)`, drawn for an account whose status is `verified`
// and for NO other: not «pending» (a half-badge for an unreviewed claim would let a contractor buy credibility by submitting something
// that never passes), not «rejected», not an unknown word. Held here where it stands beside a name on a list or a page: the directory
// card, the contractor's page, the home strip's rated card, the gallery tile, the photograph's page and a book's row. The other three
// places (the public profile, the property page, the goods page) and the chat card and the header have their own suites beside the
// screens they belong to. Each place: the seal for `verified` only, its size, no word beside it where the line is short, read aloud as
// «موثّق من منصة مقاولون», and NO second tick beside it (the plain `Icons.verified` the card once drew for anyone who typed a number
// into a signup field).
import 'dart:io' show File;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart' show RenderParagraph, TextBox;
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
import 'package:real_state/ui/widgets/contractor_card.dart';
import 'package:real_state/ui/widgets/home/animations.dart' show PressableCard;
import 'package:real_state/ui/widgets/home/rated_workers_carousel.dart';
import 'package:real_state/ui/widgets/ideas/idea_tile.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// What the seal reads aloud (COPY-FINAL «50», word for word).
const String _meaning = 'موثّق من منصة مقاولون';

/// The same, as a pattern: the words may stand alone or be merged into the label of the line they are in.
final RegExp _spoken = RegExp(RegExp.escape(_meaning));

/// Every status the server could say, and the only one that draws the seal.
const List<(String?, bool)> _statuses = <(String?, bool)>[
  ('verified', true), ('unverified', false), ('pending', false), ('rejected', false), (null, false), ('platinum', false),
];

final Finder _seal = find.byKey(const ValueKey<String>('officialBadge-mokawlon'));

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

/// The seal as PAINTED: a rect with real numbers, inside [within] (the card, or the screen). A `WidgetSpan` cut off by `maxLines` and an ellipsis keeps its
/// widget (`find` sees it, `getSize` says its side) and is never placed: its painted rect is NaN. Layout size proves nothing about what a person sees.
void _expectPainted(WidgetTester tester, Finder seal, {required Rect within, required String why}) {
  final Rect r = tester.getRect(seal);
  expect(r.isFinite, isTrue, reason: '$why: the seal was never placed (painted rect $r)');
  expect(r.width, greaterThan(0), reason: '$why: painted rect $r');
  expect(within.inflate(0.5).contains(r.topLeft) && within.inflate(0.5).contains(r.bottomRight), isTrue, reason: '$why: painted rect $r is outside $within');
}

/// The seal drawn exactly when [shows], once, at [side] (logical pixels at the 400-wide design), with no word beside it and no second tick.
void _expectSeal(WidgetTester tester, {required bool shows, required double side, required String why, int count = 1}) {
  expect(_seal.evaluate().length, shows ? count : 0, reason: why);
  expect(find.byIcon(Icons.verified).evaluate().length, shows ? count : 0, reason: '$why: the seal is the only rosette, no plain tick beside it');
  if (!shows) return;
  _expectPainted(tester, _seal.first, within: const Rect.fromLTWH(0, 0, 360, 800), why: why);
  expect(tester.getSize(_seal.first).width, closeTo(side, 0.01), reason: '$why: its side');
  expect(find.bySemanticsLabel(_spoken), findsWidgets, reason: '$why: read aloud');
  expect(find.descendant(of: _seal.first, matching: find.byType(Text)), findsNothing, reason: '$why: no word beside it on a short line');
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
    for (final (String? status, bool shows) in _statuses) {
      testWidgets('status ${status ?? 'absent'}: ${shows ? 'the seal, 16, beside the name' : 'no seal'}', (WidgetTester tester) async {
        await _phone(tester);
        await tester.pumpWidget(_app(Scaffold(body: ListView(children: <Widget>[ContractorCard(worker: _worker(status), onTap: () {})]))));
        await tester.pump(const Duration(milliseconds: 50));
        expect(find.text('مقاول 1'), findsOneWidget, reason: 'CONTROL: the card is built');
        _expectSeal(tester, shows: shows, side: 16.r, why: 'card, $status');
        if (shows) expect(find.byKey(const ValueKey<String>('contractorCardMokawlon')), findsOneWidget);
        expect(tester.takeException(), isNull);
      });
    }
  });

  group('the directory card with a long name (REVIEW S1\'s sweep: the seal is never a span of an ellipsized text)', () {
    testWidgets('a name of two lines: the seal is painted beside it, whole, inside the card', (WidgetTester tester) async {
      await _phone(tester);
      await tester.pumpWidget(_app(Scaffold(body: ListView(children: <Widget>[ContractorCard(worker: _worker('verified', name: _longName), onTap: () {})]))));
      await tester.pump(const Duration(milliseconds: 50));
      final Finder card = find.byType(ContractorCard);
      expect(find.textContaining(_longName.substring(0, 12)), findsOneWidget, reason: 'CONTROL: the name is drawn');
      _expectPainted(tester, _seal, within: tester.getRect(card), why: 'card, long name');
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

    for (final (String? status, bool shows) in _statuses) {
      testWidgets('status ${status ?? 'absent'}: ${shows ? 'the seal, 20, beside the name' : 'no seal'}', (WidgetTester tester) async {
        await pump(tester, _worker(status));
        expect(find.text('مقاول 1'), findsOneWidget, reason: 'CONTROL: the page is built');
        _expectSeal(tester, shows: shows, side: 20.r, why: 'page, $status');
        if (shows) expect(find.byKey(const ValueKey<String>('workerMokawlon')), findsOneWidget);
        await leave(tester);
      });
    }

    testWidgets('a name of two lines: the seal is painted beside it, inside the screen', (WidgetTester tester) async {
      await pump(tester, _worker('verified', name: _longName));
      expect(find.textContaining(_longName.substring(0, 12)), findsOneWidget, reason: 'CONTROL: the page is built');
      _expectPainted(tester, _seal, within: const Rect.fromLTWH(0, 0, 360, 800), why: 'page, long name');
      await leave(tester);
    });

    testWidgets('«نفاذ» alone is no platform seal, and with it the seal stands beside the name above «نفاذ», which is under it', (WidgetTester tester) async {
      await pump(tester, _worker('unverified', nafath: true));
      expect(find.byKey(const ValueKey<String>('workerNafath')), findsOneWidget, reason: 'CONTROL: «نفاذ» is drawn');
      expect(_seal, findsNothing, reason: '«نفاذ» is the state\'s word, not the platform\'s');
      await leave(tester);
      await pump(tester, _worker('verified', nafath: true));
      expect(tester.getRect(_seal).bottom, lessThanOrEqualTo(tester.getRect(find.byKey(const ValueKey<String>('workerNafath'))).top + 0.5),
          reason: 'platform, then «نفاذ»');
      await leave(tester);
    });
  });

  group('the home strip\'s rated card (rated_workers_carousel.dart)', () {
    for (final double scale in <double>[1.0, 1.3]) {
      testWidgets('the seal, 14, on the verified cards only, in a name that runs to two lines, at 360 wide and text ×$scale: nothing overflows',
          (WidgetTester tester) async {
        await _phone(tester);
        final List<UserModel> workers = <UserModel>[
          for (final (String? s, bool _) in _statuses)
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
        expect(_seal.evaluate().length, 1, reason: 'one verified worker of six: one seal');
        expect(find.byIcon(Icons.verified).evaluate().length, 1, reason: 'and no plain tick');
        expect(tester.getSize(_seal).width, closeTo(14.r, 0.01), reason: 'not the tick\'s 12: a 12 seal would draw a 7 px logo');
        _expectPainted(tester, _seal, within: tester.getRect(find.byType(RatedWorkersCarousel)), why: 'rated card, ×$scale');
        // Beside the name (not a span of it), the seal is a node of its own: a screen reader reads its words after the name.
        expect(find.bySemanticsLabel(_spoken), findsOneWidget);
        expect(tester.takeException(), isNull, reason: 'the name\'s fixed two-line block holds the seal');
      });
    }
  });

  // PATHWALK R5 A4, REVIEW S1: the seal was the LAST span of a two-line, ellipsized rich text, so a name that fills two lines never painted it, while the
  // widget stood in the tree and read 14 wide. Held in the app's own font, for names of three lengths, at the text sizes a phone uses.
  group('the home strip\'s rated card draws the seal whatever the name\'s length (REVIEW S1)', () {
    const Map<String, String> names = <String, String>{
      'short': 'سلطان',
      'two lines': 'مؤسسة قمم الحديثة للمقاولات العامة والتجارة',
      'more than two lines': 'مؤسسة قمم الحديثة للمقاولات العامة والتجارة والصيانة والتشغيل والإنشاءات',
    };
    for (final double scale in <double>[1.0, 1.3]) {
      for (final MapEntry<String, String> n in names.entries) {
        testWidgets('${n.key}, text ×$scale: the seal is PAINTED, whole, inside the card, and the name still has its two lines', (WidgetTester tester) async {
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
          _expectPainted(tester, _seal, within: card, why: '«${n.key}», ×$scale');
          expect(tester.getRect(_seal).width, closeTo(14.r, 0.01), reason: 'painted at its own side, never scaled down to fit');
          final Rect text = tester.getRect(name);
          expect(text.right, lessThanOrEqualTo(card.right + 0.5), reason: 'the name stays inside the card');
          expect(tester.getRect(_seal).overlaps(text.deflate(0.5)), isFalse, reason: 'the seal stands beside the name, not over it');
          // BESIDE it: on its left (a right-to-left line), 3 away from the name's LAST GLYPH (the painted text, not its box: a box that is stretched to the card's
          // width leaves a short name at the right edge and the seal parked a hand's width from it).
          final RenderParagraph paragraph = tester.renderObject<RenderParagraph>(name);
          final List<TextBox> glyphs = paragraph.getBoxesForSelection(TextSelection(baseOffset: 0, extentOffset: n.value.length));
          final double glyphLeft = glyphs.map((TextBox b) => paragraph.localToGlobal(Offset(b.left, 0)).dx).reduce((double a, double b) => a < b ? a : b);
          // A name of one line ends where its glyphs end; a name that wraps leaves slack at the end of its lines, so there the box's own edge is the measure.
          if (n.key == 'short') {
            expect(glyphLeft - tester.getRect(_seal).right, closeTo(3.w, 1.0), reason: 'the seal follows the name\'s last glyph (name ends at $glyphLeft, seal at ${tester.getRect(_seal)})');
          } else {
            expect(text.left - tester.getRect(_seal).right, closeTo(3.w, 0.6), reason: 'the seal follows the name\'s box, which fills the room the seal leaves');
          }
          // Level with the name's FIRST line (12.5 at a line height of 1.25, at the text size in use), whatever the name's length.
          final double firstLine = 12.5.r * 1.25 * scale;
          expect(tester.getRect(_seal).center.dy, closeTo(text.top + firstLine / 2, 1.5), reason: 'level with the first line (painted ${tester.getRect(_seal)}, name $text)');
          expect(tester.takeException(), isNull);
        });
      }
    }
  });

  test('THE GALLERY\'S PROJECTION: a photograph carries contractorVerified for a verified contractor and for no other status (it feeds the tile, the photo page and a book\'s row)', () {
    for (final (String? status, bool shows) in _statuses) {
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

    testWidgets('a name of two lines: the seal is painted beside it, inside the tile', (WidgetTester tester) async {
      await _phone(tester);
      await tester.pumpWidget(_app(Scaffold(body: Center(child: SizedBox(width: 170, height: 230, child: IdeaTile(photo: photo(true, name: _longName), onTap: () {}))))));
      await tester.pump(const Duration(milliseconds: 50));
      _expectPainted(tester, _seal, within: tester.getRect(find.byType(IdeaTile)), why: 'tile, long name');
    });

    for (final bool verified in <bool>[true, false]) {
      testWidgets('contractorVerified $verified: ${verified ? 'the seal, 14, beside the maker\'s name, on the dark photo\'s scrim' : 'no seal'}',
          (WidgetTester tester) async {
        await _phone(tester);
        await tester.pumpWidget(_app(Scaffold(body: Center(child: SizedBox(width: 170, height: 230, child: IdeaTile(photo: photo(verified), onTap: () {}))))));
        await tester.pump(const Duration(milliseconds: 50));
        expect(find.text('مقاول الاختبار'), findsOneWidget, reason: 'CONTROL: the attribution is drawn');
        _expectSeal(tester, shows: verified, side: 14.r, why: 'tile, $verified');
      });
    }
  });

  group('the photograph\'s page (idea_photo_page.dart)', () {
    testWidgets('a name that fills the line: the seal is painted beside it, inside the screen', (WidgetTester tester) async {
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
      _expectPainted(tester, _seal, within: const Rect.fromLTWH(0, 0, 360, 800), why: 'photo page, long name');
      await tester.pump(const Duration(seconds: 6));
    });

    for (final bool verified in <bool>[true, false]) {
      testWidgets('contractorVerified $verified: ${verified ? 'the seal, 15, beside the contractor\'s name' : 'no seal'}', (WidgetTester tester) async {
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
        _expectSeal(tester, shows: verified, side: 15.r, why: 'photo page, $verified');
        await tester.pump(const Duration(seconds: 6));
      });
    }
  });

  group('a book\'s row (ideabook_page.dart)', () {
    for (final bool verified in <bool>[true, false]) {
      testWidgets('contractorVerified $verified: ${verified ? 'the seal, 14, beside the maker\'s name' : 'no seal'}', (WidgetTester tester) async {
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
        _expectSeal(tester, shows: verified, side: 14.r, why: 'book row, $verified');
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
