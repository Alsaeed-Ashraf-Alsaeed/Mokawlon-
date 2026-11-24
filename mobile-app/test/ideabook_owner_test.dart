// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// EVERY IDEABOOK DOOR FILES UNDER ONE ACCOUNT, RESOLVED ONE WAY (the review of fixI, 24 Nov 2026). The save sheet and «+» fell back
// to the session's account when the cubit had read nothing yet; the rest (the book's rename, delete, note and remove, the filled
// bookmark of a tile and of the photo's page, the shelf's read again) passed the cubit's phone bare. Signed in, with the cubit still
// at `''` (the moment between a sign-in and its read of «me»), a filled bookmark tapped on the photo's page said «أُزيلت من دفاترك»
// while the shelf, refusing an owner of nobody, removed nothing. `ideabookOwner` is the one resolution every door goes through;
// the shelf is bound to the account it was loaded for; and a toast says «removed» only when it is, and «full» only when the book is
// (the second review: a save refused for the owner said «الدفتر ممتلئ» over a book with room). The shelf's read again asks for the
// same account the doors write under.
import 'dart:io' show File;

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/ideabooks_remote.dart';
import 'package:real_state/data/api/ideas_reads.dart';
import 'package:real_state/data/models/idea_model.dart';
import 'package:real_state/logic/ideas/ideabooks_store.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/idea_gallery_page.dart';
import 'package:real_state/ui/pages/idea_photo_page.dart';
import 'package:real_state/ui/pages/ideabook_page.dart';
import 'package:real_state/ui/pages/ideabooks_page.dart';
import 'package:real_state/ui/widgets/ideas/idea_tile.dart' show IdeaSaveButton;
import 'package:real_state/ui/widgets/ideas/save_to_ideabook_sheet.dart';
import 'package:real_state/ui/widgets/require_sign_in.dart' show ideabookOwner;
import 'package:shared_preferences/shared_preferences.dart';

import 'signed_in_saved_stores_support.dart' show kSavedTestAccount;

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _someoneElse = '+966552160054';

const IdeaPhoto _photo = IdeaPhoto(
  imageUrl: 'https://files.example.invalid/ideas/owner-1.webp',
  title: 'مجلس',
  note: '',
  contractorPhone: '',
  contractorName: 'مقاول',
  contractorImageUrl: '',
  contractorLocation: 'الخرج',
);

const String _removedToast = 'أُزيلت من دفاترك';

/// N1–N4 that take everything and hold nothing; every pull records whose shelf it asked for.
class _Books implements IdeabooksRemote {
  final List<String> pulled = <String>[];

  @override
  Future<IdeabooksPull> pull(String ownerPhone, Map<String, String> mine) async {
    pulled.add(ownerPhone);
    return const IdeabooksPull();
  }

  @override
  Future<String?> save({required String ownerPhone, required Ideabook book}) async => null;

  @override
  Future<void> delete({required String ownerPhone, required String bookId}) async {}
}

/// C7 with the one photograph.
class _OnePhoto implements IdeasReads {
  @override
  Future<IdeasPage> paginateIdeas({bool? reset, String? trade, String? city, int? limit}) async =>
      const IdeasPage(<IdeaPhoto>[_photo], exhausted: true);
}

Future<void> _host(WidgetTester tester, Widget page, UsersCubit cubit) async {
  tester.view.physicalSize = const Size(400, 1600);
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(BlocProvider<NotificationsCubit>(
    create: (_) => NotificationsCubit(),
    child: BlocProvider<UsersCubit>.value(
      value: cubit,
      child: ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          builder: (BuildContext context, Widget? child) => Directionality(textDirection: TextDirection.rtl, child: child!),
          home: page,
        ),
      ),
    ),
  ));
  for (int i = 0; i < 6; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// A route or a menu opened or closed: the frame that builds it, then its animation run out. (`pumpAndSettle` never settles under
/// these pages' entrance animations.)
Future<void> _animate(WidgetTester tester) async {
  await tester.pump();
  await tester.pump(const Duration(milliseconds: 600));
}

Future<void> _toastGone(WidgetTester tester) async {
  await tester.pump(const Duration(seconds: 5));
  await tester.pump(const Duration(seconds: 1));
}

void main() {
  late bool wasGuest;
  late String? wasPhone;
  late bool wasFatal;
  late UsersCubit cubit;
  late _Books remote;

  setUp(() async {
    wasGuest = isGuestUser;
    wasPhone = userPhone;
    wasFatal = WidgetController.hitTestWarningShouldBeFatal;
    WidgetController.hitTestWarningShouldBeFatal = true;
    // SIGNED IN, and the cubit has read nothing yet: the state between a sign-in and its read of «me». The shelf is the account's.
    isGuestUser = false;
    userPhone = kSavedTestAccount;
    SharedPreferences.setMockInitialValues(<String, Object>{});
    remote = _Books();
    Ideabooks.instance.remoteForTesting = remote;
    Ideabooks.instance.clearInMemory();
    await Ideabooks.instance.load(owner: kSavedTestAccount);
    cubit = UsersCubit()..ideasReads = _OnePhoto();
    expect(cubit.phone, '', reason: 'the state under test: the cubit names no phone');
  });
  tearDown(() async {
    isGuestUser = wasGuest;
    userPhone = wasPhone;
    WidgetController.hitTestWarningShouldBeFatal = wasFatal;
    Ideabooks.instance.remoteForTesting = null;
    Ideabooks.instance.clearInMemory();
    await cubit.close();
  });

  Future<Ideabook> seededBook() async => (await Ideabooks.instance.createBook('أفكاري', ownerPhone: kSavedTestAccount, photo: _photo))!;

  group('«+» on «دفاتر أفكاري»', () {
    testWidgets('makes the book, under the session\'s account, with the cubit naming none', (WidgetTester tester) async {
      await _host(tester, const IdeabooksPage(), cubit);
      await tester.tap(find.byTooltip('دفتر جديد'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 500));
      await tester.tap(find.text('حفظ'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 500));
      expect(Ideabooks.instance.bookCount, 1, reason: 'a book made for nobody is no book: the shelf refuses an owner of nobody');
    });
  });

  group('the book\'s page', () {
    testWidgets('«إعادة تسمية» renames it', (WidgetTester tester) async {
      final Ideabook book = await seededBook();
      await _host(tester, IdeabookPage(bookId: book.id), cubit);
      await tester.tap(find.byIcon(Icons.more_vert));
      await _animate(tester);
      await tester.tap(find.text('إعادة تسمية'));
      await _animate(tester);
      await tester.enterText(find.byType(TextField), 'اسم جديد');
      await tester.tap(find.text('حفظ'));
      await _animate(tester);
      expect(Ideabooks.instance.bookById(book.id)!.title, 'اسم جديد');
    });

    testWidgets('«حذف الدفتر» deletes it', (WidgetTester tester) async {
      final Ideabook book = await seededBook();
      await _host(tester, IdeabookPage(bookId: book.id), cubit);
      await tester.tap(find.byIcon(Icons.more_vert));
      await _animate(tester);
      await tester.tap(find.text('حذف الدفتر'));
      await _animate(tester);
      await tester.tap(find.text('حذف'));
      await _animate(tester);
      expect(Ideabooks.instance.bookById(book.id), isNull);
    });

    testWidgets('the note on a photo is written', (WidgetTester tester) async {
      final Ideabook book = await seededBook();
      await _host(tester, IdeabookPage(bookId: book.id), cubit);
      await tester.tap(find.text('أضف ملاحظة — ما الذي أعجبك هنا؟'));
      await tester.pump(const Duration(milliseconds: 500));
      await tester.enterText(find.byType(TextField), 'رخام أفتح');
      await tester.tap(find.text('حفظ'));
      await tester.pump(const Duration(milliseconds: 500));
      expect(Ideabooks.instance.bookById(book.id)!.items.single.note, 'رخام أفتح');
    });

    testWidgets('«إزالة من الدفتر» takes the photo out', (WidgetTester tester) async {
      final Ideabook book = await seededBook();
      await _host(tester, IdeabookPage(bookId: book.id), cubit);
      await tester.tap(find.byTooltip('إزالة من الدفتر'));
      await tester.pump(const Duration(milliseconds: 500));
      expect(Ideabooks.instance.bookById(book.id)!.isEmpty, isTrue);
    });
  });

  // THE SHELF'S READ AGAIN asks for the account the doors write under: with the cubit naming nobody it was `syncFromServer('')`,
  // which reads nothing (a shelf signed in on another phone never arrived), and two mutants putting it back stayed green.
  group('the read again', () {
    testWidgets('«دفاتر أفكاري» asks the server for the session\'s account, the cubit naming nobody', (WidgetTester tester) async {
      await _host(tester, const IdeabooksPage(), cubit);
      expect(remote.pulled, <String>[kSavedTestAccount], reason: 'one pull on opening, for the account — not for nobody, not none');
    });

    testWidgets('one دفتر asks the server for the session\'s account, the cubit naming nobody', (WidgetTester tester) async {
      final Ideabook book = await seededBook();
      await _host(tester, IdeabookPage(bookId: book.id), cubit);
      expect(remote.pulled, <String>[kSavedTestAccount]);
    });
  });

  // THE SAVE SHEET says «full» only over a book that is full (the second review of fixI). `save` answers `false` for a refusal as
  // well as for a full book, and the sheet said «الدفتر ممتلئ — الحد 60 صورة» for both.
  group('the save sheet\'s «full»', () {
    const String fullToast = 'الدفتر ممتلئ — الحد $kMaxIdeabookItems صورة';
    const IdeaPhoto other = IdeaPhoto(
      imageUrl: 'https://files.example.invalid/ideas/owner-2.webp',
      title: 'مطبخ',
      note: '',
      contractorPhone: '',
      contractorName: 'مقاول',
      contractorImageUrl: '',
      contractorLocation: 'الخرج',
    );

    Future<void> openSheetOn(WidgetTester tester) async {
      await _host(
        tester,
        Builder(
          builder: (BuildContext context) => Scaffold(
            body: Center(
              child: ElevatedButton(
                onPressed: () => showSaveToIdeabookSheet(context, photo: other, ownerPhone: ideabookOwner(cubit.phone)),
                child: const Text('OPEN'),
              ),
            ),
          ),
        ),
        cubit,
      );
      await tester.tap(find.text('OPEN'));
      await _animate(tester);
    }

    testWidgets('a save the shelf REFUSES (the session moved to another account) says nothing about full, over a book with room',
        (WidgetTester tester) async {
      final Ideabook book = await seededBook();
      expect(book.isFull, isFalse, reason: 'the book has room');
      userPhone = _someoneElse; // the session moved: the shelf in memory is still the first account's, and refuses this owner
      await openSheetOn(tester);
      await tester.tap(find.text('أفكاري'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 300));
      expect(Ideabooks.instance.isSaved(other.id), isFalse, reason: 'refused');
      expect(find.text(fullToast), findsNothing, reason: 'a «full» toast over a book that is not full is a false one');
      await _toastGone(tester);
    });

    testWidgets('CONTROL: the account it was loaded for saves, and says nothing about full', (WidgetTester tester) async {
      await seededBook();
      await openSheetOn(tester);
      await tester.tap(find.text('أفكاري'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 300));
      expect(Ideabooks.instance.isSaved(other.id), isTrue);
      expect(find.text(fullToast), findsNothing);
      await _toastGone(tester);
    });

    testWidgets('A BOOK THAT IS FULL still says so, and saves nothing', (WidgetTester tester) async {
      final Ideabook book = await seededBook();
      for (int i = 0; book.count < kMaxIdeabookItems; i++) {
        await Ideabooks.instance.save(
            IdeaPhoto(
              imageUrl: 'https://files.example.invalid/ideas/fill-$i.webp',
              title: 'مطبخ',
              note: '',
              contractorPhone: '',
              contractorName: 'مقاول',
              contractorImageUrl: '',
              contractorLocation: 'الخرج',
            ),
            book.id,
            ownerPhone: kSavedTestAccount);
      }
      expect(book.isFull, isTrue, reason: 'CONTROL: the book is full');
      await openSheetOn(tester);
      await tester.tap(find.text('أفكاري'));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 300));
      expect(Ideabooks.instance.isSaved(other.id), isFalse);
      expect(find.text(fullToast), findsOneWidget);
      await _toastGone(tester);
    });
  });

  group('the filled bookmark', () {
    testWidgets('on the photo\'s page takes the photo out of every book, and says so only because it did', (WidgetTester tester) async {
      await seededBook();
      expect(Ideabooks.instance.isSaved(_photo.id), isTrue);
      await _host(tester, IdeaPhotoPage(photo: _photo, loadAlbum: (_) async => const <String>[]), cubit);
      await tester.tap(find.byType(IdeaSaveButton));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 500));
      expect(Ideabooks.instance.isSaved(_photo.id), isFalse, reason: 'removed, under the session\'s account');
      expect(find.text(_removedToast), findsOneWidget);
      await _toastGone(tester);
    });

    testWidgets('on the photo\'s page, where the session names another account than the shelf was loaded for: nothing removed, and no toast that says it was',
        (WidgetTester tester) async {
      await seededBook();
      userPhone = _someoneElse; // the session moved to another account: the shelf in memory is still the first one's
      await _host(tester, IdeaPhotoPage(photo: _photo, loadAlbum: (_) async => const <String>[]), cubit);
      await tester.tap(find.byType(IdeaSaveButton));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 500));
      expect(Ideabooks.instance.isSaved(_photo.id), isTrue, reason: 'the shelf refused an owner it was not loaded for');
      expect(find.text(_removedToast), findsNothing, reason: 'a toast that says «removed» over a photo still in its book is a false one');
      await _toastGone(tester);
    });

    testWidgets('on a tile of معرض الأفكار takes the photo out of every book', (WidgetTester tester) async {
      await seededBook();
      await cubit.paginateIdeas(reset: true);
      await _host(tester, const IdeaGalleryPage(), cubit);
      expect(find.byIcon(Icons.bookmark), findsWidgets, reason: 'CONTROL: the tile is drawn filled');
      await tester.tap(find.byType(IdeaSaveButton).first);
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 500));
      expect(Ideabooks.instance.isSaved(_photo.id), isFalse);
    });
  });

  // The two doors no test here drives (a contractor's portfolio tile, the home carousel), and every one that is driven, are held to
  // the one resolution by the source: every `ownerPhone:` an ideabook call gives is `ideabookOwner(…)`, never a cubit's phone bare.
  test('EVERY IDEABOOK DOOR RESOLVES ITS OWNER THROUGH ideabookOwner: no ownerPhone in the doors\' files is a bare cubit phone', () {
    const List<String> doors = <String>[
      'lib/ui/pages/each_worker_page.dart',
      'lib/ui/pages/idea_gallery_page.dart',
      'lib/ui/pages/idea_photo_page.dart',
      'lib/ui/pages/ideabook_page.dart',
      'lib/ui/pages/ideabooks_page.dart',
      'lib/ui/widgets/home/ideas_carousel.dart',
      'lib/ui/widgets/ideas/save_to_ideabook_sheet.dart',
    ];
    int seen = 0;
    for (final String path in doors) {
      final String code = File(path).readAsStringSync();
      for (final RegExpMatch m in RegExp(r'ownerPhone: ([^,;)\n]*(?:\([^)]*\))?)').allMatches(code)) {
        final String given = m.group(1)!.trim();
        // The sheet's own field and the call that builds it name the argument they were handed; every other is the resolution.
        if (path.endsWith('save_to_ideabook_sheet.dart') && (given == 'widget.ownerPhone' || given == 'ownerPhone')) continue;
        seen++;
        expect(given, startsWith('ideabookOwner('), reason: '$path: ownerPhone: $given');
      }
      expect(code, contains('ideabookOwner('), reason: '$path asks the one resolution');
      // The shelf's read again names its owner by the same resolution (the two pages that read it).
      for (final RegExpMatch m in RegExp(r'syncFromServer\(([^,)]*(?:\([^)]*\))?)').allMatches(code)) {
        seen++;
        expect(m.group(1)!.trim(), startsWith('ideabookOwner('), reason: '$path: syncFromServer(${m.group(1)}');
      }
    }
    expect(seen, greaterThanOrEqualTo(12), reason: 'CONTROL: the scan found the doors\' arguments (a pattern that matched nothing proves nothing)');
  });
}
