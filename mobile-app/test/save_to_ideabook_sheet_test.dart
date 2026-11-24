// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «أنشئ واحفظ» on the save sheet makes the book holding the photo in one change of the shelf — one
// write to the mirror — as the site's sheet does, not a book and then a save into it.
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/ideabooks_remote.dart';
import 'package:real_state/data/models/idea_model.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/logic/ideas/ideabooks_store.dart';
import 'package:real_state/ui/widgets/ideas/save_to_ideabook_sheet.dart';
import 'package:shared_preferences/shared_preferences.dart';

const IdeaPhoto _photo = IdeaPhoto(
  imageUrl: 'https://files.example.invalid/ideas/1.webp',
  title: 'مجلس',
  note: '',
  contractorPhone: '',
  contractorName: 'مقاول',
  contractorImageUrl: '',
  contractorLocation: 'الخرج',
);

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _owner = '+966552160052';

/// N1–N4 that take everything and hold nothing: the one write is counted by the shelf's own listener.
class _Books implements IdeabooksRemote {
  @override
  Future<IdeabooksPull> pull(String ownerPhone, Map<String, String> mine) async => const IdeabooksPull();

  @override
  Future<String?> save({required String ownerPhone, required Ideabook book}) async => null;

  @override
  Future<void> delete({required String ownerPhone, required String bookId}) async {}
}

void main() {
  late bool wasGuest;
  late String? wasPhone;
  setUp(() async {
    wasGuest = isGuestUser;
    wasPhone = userPhone;
    // Signed in: a guest is not shown this sheet and saves nothing (the owner, 24 Nov 2026; test/guest_saves_nothing_test.dart).
    isGuestUser = false;
    userPhone = _owner;
    SharedPreferences.setMockInitialValues(<String, Object>{});
    Ideabooks.instance.remoteForTesting = _Books();
    Ideabooks.instance.clearInMemory();
    await Ideabooks.instance.load(owner: _owner);
  });
  tearDown(() {
    isGuestUser = wasGuest;
    userPhone = wasPhone;
    Ideabooks.instance.remoteForTesting = null;
  });

  testWidgets('«أنشئ واحفظ» changes the shelf once: the new book, already holding the photo', (WidgetTester tester) async {
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Scaffold(
          body: Builder(
            builder: (BuildContext context) => TextButton(
              onPressed: () => showSaveToIdeabookSheet(context, photo: _photo, ownerPhone: _owner),
              child: const Text('افتح'),
            ),
          ),
        ),
      ),
    ));
    await tester.tap(find.text('افتح'));
    // The name field takes the focus, and its cursor never settles.
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));

    int changes = 0;
    void count() => changes++;
    Ideabooks.instance.addListener(count);
    await tester.tap(find.text('أنشئ واحفظ'));
    await tester.pump();
    await tester.pump(const Duration(seconds: 1));
    Ideabooks.instance.removeListener(count);

    expect(Ideabooks.instance.books.single.items.single.photo.id, _photo.id);
    expect(changes, 1, reason: 'made, then saved into, is two changes and two writes');
    // Let the sheet's toast run out.
    await tester.pump(const Duration(seconds: 5));
  });
}
