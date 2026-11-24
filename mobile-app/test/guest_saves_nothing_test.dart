// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A GUEST SAVES NOTHING (the owner, 24 Nov 2026, first-hand: «the user can't save anything unless they are signed in»).
// Every save door, with nobody signed in, saves nothing and says «سجل الدخول لاستخدام حسابك» (`kSignInToUseAccount`, the words of
// «حسابي»): the heart on a contractor, a property and a market listing, the bookmark on a project, the save into a دفتر أفكار
// (the sheet every gallery tile, the photo's page, a contractor's portfolio and the home carousel open) and «+» on «دفاتر أفكاري».
// The heart stays on screen for a guest, drawn as NOT saved, even where this device holds a list a guest saved before the rule.
// Each door has its CONTROL: the same tap, signed in, still saves.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/ideabooks_remote.dart';
import 'package:real_state/data/api/ideas_reads.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/idea_model.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/logic/favourites/saved_contractors.dart';
import 'package:real_state/logic/ideas/ideabooks_store.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/idea_gallery_page.dart';
import 'package:real_state/ui/pages/idea_photo_page.dart';
import 'package:real_state/ui/pages/ideabooks_page.dart';
import 'package:real_state/ui/widgets/ideas/idea_tile.dart' show IdeaSaveButton;
import 'package:real_state/ui/widgets/ideas/save_to_ideabook_sheet.dart';
import 'package:real_state/ui/widgets/marketplace/save_listing_button.dart';
import 'package:real_state/ui/widgets/properties/save_property_button.dart';
import 'package:real_state/ui/widgets/request/save_contractor_button.dart';
import 'package:real_state/ui/widgets/request/save_request_button.dart';
import 'package:real_state/ui/widgets/require_sign_in.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'signed_in_saved_stores_support.dart';

const String _id = '01a0c1d2-0000-7000-8000-0000000000e1';
const String _sheetMarker = 'أنشئ واحفظ';
const String _newBookDialog = 'دفتر جديد';

UserModel _contractor() => UserModel.fromJson(<String, dynamic>{
      'apiId': _id, 'name': 'مؤسسة البناء', 'location': 'الرياض', 'phone': '', 'commulativeRating': 4.5, 'isAvailable': true,
      'image': '', 'personalImage': '',
    });

Property _property() => Property.fromJson(<String, dynamic>{
      'ownerPhone': '', 'ownerName': 'معلن', 'title': 'شقة', 'description': 'وصف',
      'advertiserRole': 'owner', 'propertyType': 'apartment', 'offerType': 'sale', 'city': 'الرياض',
      'district': 'الملقا', 'area': 180, 'price': 900000, 'images': <String>[],
      'date': '2026-11-01 10:00:00.000000', 'expiresAt': '', 'status': 'approved', 'isActive': true,
      'adLicenseExpiry': '2999-01-01', 'adLicenseNumber': '7200123456',
      'specs': <String, dynamic>{'rooms': 3},
    }, id: _id);

Listing _listing() => Listing.fromJson(<String, dynamic>{
      'ownerPhone': '', 'ownerName': 'مورد', 'title': 'خلاطة', 'description': 'وصف كافٍ للاختبار',
      'category': kListingTypes.keys.first, 'offerType': ListingOfferType.sale.name, 'condition': 'used',
      'city': 'الرياض', 'placeTags': <String>['الرياض'], 'images': <String>[], 'price': 12000, 'quantity': 1,
      'date': '2026-11-01 10:00:00.000000', 'expiresAt': '', 'status': 'approved', 'isActive': true,
    }, id: _id);

AskedService _request() => AskedService.fromJson(<String, dynamic>{
      'apiId': _id, 'customerName': '', 'customerImageUrl': '', 'customerPhone': '',
      'serviceDetails': 'ترميم حمامين في شقة مسكونة', 'location': 'الرياض', 'isOpen': true, 'status': 'open',
      'date': DateTime.now().toUtc().subtract(const Duration(hours: 3)).toIso8601String(),
      'services': <String>['سباك'], 'posterFirstName': 'سلطان',
    });

const IdeaPhoto _photo = IdeaPhoto(
  imageUrl: 'https://files.example.invalid/ideas/1.webp',
  title: 'مجلس',
  note: '',
  contractorPhone: '',
  contractorName: 'مقاول',
  contractorImageUrl: '',
  contractorLocation: 'الخرج',
);

/// N1–N4 that take everything and hold nothing.
class _Books implements IdeabooksRemote {
  @override
  Future<IdeabooksPull> pull(String ownerPhone, Map<String, String> mine) async => const IdeabooksPull();

  @override
  Future<String?> save({required String ownerPhone, required Ideabook book}) async => null;

  @override
  Future<void> delete({required String ownerPhone, required String bookId}) async {}
}

/// C7 with one photograph.
class _OnePhoto implements IdeasReads {
  @override
  Future<IdeasPage> paginateIdeas({bool? reset, String? trade, String? city, int? limit}) async =>
      const IdeasPage(<IdeaPhoto>[_photo], exhausted: true);
}

/// One heart or bookmark: where its list lives on a device, what it draws unsaved and saved, and the line it says when it saved.
class _Door {
  const _Door(this.name, this.store, this.prefsKey, this.button, this.unsaved, this.saved, this.said);

  final String name;
  final SavedIdStore Function() store;

  /// The key an OLD build kept a guest's list under on this device.
  final String prefsKey;
  final Widget Function() button;
  final IconData unsaved, saved;
  final String said;
}

final List<_Door> _doors = <_Door>[
  _Door('the heart on a contractor', () => SavedContractors.instance, 'savedContractors.api',
      () => SaveContractorButton(contractor: _contractor()), Icons.favorite_border, Icons.favorite, 'تمت الإضافة إلى المفضلة'),
  _Door('the heart on a property', () => SavedProperties.instance, 'savedProperties.api',
      () => SavePropertyButton(property: _property()), Icons.favorite_border, Icons.favorite, 'تمت الإضافة إلى المفضلة'),
  _Door('the heart on a market listing', () => SavedListings.instance, 'savedGoods.api',
      () => SaveListingButton(listing: _listing()), Icons.favorite_border, Icons.favorite, 'تمت الإضافة إلى المفضلة'),
  _Door('the bookmark on a project', () => SavedRequests.instance, 'savedRequests.api',
      () => SaveRequestButton(askedService: _request()), Icons.bookmark_border, Icons.bookmark, 'حُفظ الطلب — تجده في «الطلبات المحفوظة»'),
];

Future<void> _host(WidgetTester tester, Widget child, {UsersCubit? cubit}) async {
  tester.view.physicalSize = const Size(360 * 3, 2400);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  final Widget body = Directionality(textDirection: TextDirection.rtl, child: Scaffold(body: Center(child: child)));
  await tester.pumpWidget(BlocProvider<NotificationsCubit>(
    create: (_) => NotificationsCubit(),
    child: ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: cubit == null ? body : BlocProvider<UsersCubit>.value(value: cubit, child: body),
      ),
    ),
  ));
  await tester.pump(const Duration(milliseconds: 100));
}

/// The toast lives four seconds; let it go before the test ends.
Future<void> _toastGone(WidgetTester tester) async {
  await tester.pump(const Duration(seconds: 5));
  await tester.pump(const Duration(seconds: 1));
}

void main() {
  late bool wasGuest;
  late String? wasPhone;
  late bool wasFatal;

  setUp(() async {
    wasGuest = isGuestUser;
    wasPhone = userPhone;
    wasFatal = WidgetController.hitTestWarningShouldBeFatal;
    // A tap that misses its target only WARNS by default: here it fails, or a guard's test could pass on a tap that never landed.
    WidgetController.hitTestWarningShouldBeFatal = true;
    SharedPreferences.setMockInitialValues(<String, Object>{});
    Ideabooks.instance.remoteForTesting = _Books();
    Ideabooks.instance.clearInMemory();
  });
  tearDown(() {
    isGuestUser = wasGuest;
    userPhone = wasPhone;
    WidgetController.hitTestWarningShouldBeFatal = wasFatal;
    Ideabooks.instance.remoteForTesting = null;
    Ideabooks.instance.clearInMemory();
    forgetSavedTestRemotes(<SavedIdStore>[for (final _Door d in _doors) d.store()]);
  });

  /// Nobody signed in: the guest the welcome screen makes, and the stores as a launch loads them for him.
  Future<void> asGuest(_Door door, {List<String> oldList = const <String>[]}) async {
    isGuestUser = true;
    userPhone = null;
    SharedPreferences.setMockInitialValues(<String, Object>{if (oldList.isNotEmpty) door.prefsKey: oldList});
    door.store().remoteForTesting = TakesEverything();
    door.store().clearInMemory();
    await door.store().load();
  }

  for (final _Door door in _doors) {
    group(door.name, () {
      testWidgets('A GUEST: drawn as not saved, the tap saves nothing and says «سجل الدخول لاستخدام حسابك», on a device holding an old guest list too',
          (WidgetTester tester) async {
        await asGuest(door, oldList: <String>[_id]);
        await _host(tester, door.button());
        expect(find.byIcon(door.unsaved), findsOneWidget, reason: 'the heart stays on screen for a guest, as not saved — not the old local list');
        expect(find.byIcon(door.saved), findsNothing);

        await tester.tap(find.byType(IconButton));
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 500));

        expect(find.text(kSignInToUseAccount), findsOneWidget, reason: 'the words of «حسابي», said at the door');
        expect(door.store().isEmpty, isTrue, reason: 'nothing saved');
        expect(door.store().contains(_id), isFalse);
        expect(find.byIcon(door.saved), findsNothing, reason: 'still drawn as not saved');
        expect(find.text(door.said), findsNothing, reason: 'no «saved» line either');
        expect(find.byType(SnackBar), findsNothing);
        final SharedPreferences prefs = await SharedPreferences.getInstance();
        expect(prefs.getStringList(door.prefsKey), <String>[_id], reason: 'the old list is left as it was: nothing written, nothing erased');
        expect(prefs.getKeys(), <String>{door.prefsKey}, reason: 'and nothing else written');
        await _toastGone(tester);
      });

      testWidgets('THE GUEST FLAG decides, as «حسابي» reads it: a phone left over from an earlier session does not make a guest an account',
          (WidgetTester tester) async {
        await asGuest(door);
        userPhone = kSavedTestAccount;
        await _host(tester, door.button());
        await tester.tap(find.byType(IconButton));
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 500));
        expect(find.text(kSignInToUseAccount), findsOneWidget);
        expect(door.store().isEmpty, isTrue);
        await _toastGone(tester);
      });

      testWidgets('NOBODY AT ALL (not a guest, no phone: the instant before a sign-in) is asked to sign in too', (WidgetTester tester) async {
        await asGuest(door);
        isGuestUser = false;
        userPhone = null;
        await _host(tester, door.button());
        await tester.tap(find.byType(IconButton));
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 500));
        expect(find.text(kSignInToUseAccount), findsOneWidget);
        expect(door.store().isEmpty, isTrue);
        await _toastGone(tester);
      });

      testWidgets('CONTROL: the same tap, signed in, saves under the account and says so, and no one is told to sign in', (WidgetTester tester) async {
        isGuestUser = false;
        userPhone = kSavedTestAccount;
        await signInSavedStores(<SavedIdStore>[door.store()]);
        await _host(tester, door.button());
        expect(find.byIcon(door.unsaved), findsOneWidget);

        await tester.tap(find.byType(IconButton));
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 500));

        expect(door.store().all, <String>[_id], reason: 'saved');
        expect(find.byIcon(door.saved), findsOneWidget);
        expect(find.text(door.said), findsOneWidget);
        expect(find.text(kSignInToUseAccount), findsNothing);
        await tester.pump(const Duration(seconds: 3));
      });
    });
  }

  group('the save into a دفتر أفكار (showSaveToIdeabookSheet: the one door of the gallery\'s tiles, the photo\'s page, a contractor\'s portfolio and the home carousel)',
      () {
    Future<void> openSheet(WidgetTester tester, {required String owner}) async {
      await _host(
        tester,
        Builder(
          builder: (BuildContext context) => TextButton(
            onPressed: () => showSaveToIdeabookSheet(context, photo: _photo, ownerPhone: owner),
            child: const Text('افتح'),
          ),
        ),
      );
      await tester.tap(find.text('افتح'));
      await tester.pump();
      await tester.pump(const Duration(seconds: 1));
    }

    testWidgets('A GUEST: no sheet, «سجل الدخول لاستخدام حسابك», and the shelf stays empty and unwritten', (WidgetTester tester) async {
      isGuestUser = true;
      userPhone = null;
      await Ideabooks.instance.load();
      await openSheet(tester, owner: '');
      expect(find.text(kSignInToUseAccount), findsOneWidget);
      expect(find.text(_sheetMarker), findsNothing, reason: 'the sheet that makes a book is not opened');
      expect(Ideabooks.instance.isEmpty, isTrue);
      expect((await SharedPreferences.getInstance()).getKeys(), isEmpty);
      await _toastGone(tester);
    });

    testWidgets('A GUEST with a stale session (the cubit still names a phone) is asked to sign in all the same', (WidgetTester tester) async {
      isGuestUser = true;
      userPhone = null;
      await Ideabooks.instance.load();
      await openSheet(tester, owner: kSavedTestAccount);
      expect(find.text(kSignInToUseAccount), findsOneWidget);
      expect(find.text(_sheetMarker), findsNothing);
      expect(Ideabooks.instance.isEmpty, isTrue);
      await _toastGone(tester);
    });

    testWidgets('CONTROL: signed in, the sheet opens and «أنشئ واحفظ» makes the book', (WidgetTester tester) async {
      isGuestUser = false;
      userPhone = kSavedTestAccount;
      await Ideabooks.instance.load(owner: kSavedTestAccount);
      await openSheet(tester, owner: kSavedTestAccount);
      expect(find.text(_sheetMarker), findsOneWidget);
      expect(find.text(kSignInToUseAccount), findsNothing);
      await tester.tap(find.text(_sheetMarker));
      await tester.pump();
      await tester.pump(const Duration(seconds: 1));
      expect(Ideabooks.instance.books.single.items.single.photo.id, _photo.id);
      await _toastGone(tester);
    });
  });

  group('the bookmark in the photo\'s own page (IdeaPhotoPage, opened from the gallery, a book and a contractor\'s profile)', () {
    Future<UsersCubit> openPage(WidgetTester tester) async {
      final UsersCubit cubit = UsersCubit();
      addTearDown(cubit.close);
      await _host(tester, IdeaPhotoPage(photo: _photo, loadAlbum: (_) async => const <String>[]), cubit: cubit);
      await tester.pump(const Duration(milliseconds: 300));
      return cubit;
    }

    final Finder bookmark = find.byType(IdeaSaveButton);

    testWidgets('A GUEST: the tap says «سجل الدخول لاستخدام حسابك», opens no sheet and saves nothing', (WidgetTester tester) async {
      isGuestUser = true;
      userPhone = null;
      await Ideabooks.instance.load();
      await openPage(tester);
      expect(find.byIcon(Icons.bookmark_border), findsWidgets, reason: 'the bookmark is on screen, as not saved');
      await tester.tap(bookmark);
      await tester.pump();
      await tester.pump(const Duration(seconds: 1));
      expect(find.text(kSignInToUseAccount), findsOneWidget);
      expect(find.text(_sheetMarker), findsNothing);
      expect(Ideabooks.instance.isEmpty, isTrue);
      expect((await SharedPreferences.getInstance()).getKeys(), isEmpty);
      await _toastGone(tester);
    });

    testWidgets('CONTROL: signed in, the same tap opens the sheet', (WidgetTester tester) async {
      isGuestUser = false;
      userPhone = kSavedTestAccount;
      await Ideabooks.instance.load(owner: kSavedTestAccount);
      final UsersCubit cubit = await openPage(tester);
      cubit.phone = kSavedTestAccount;
      await tester.tap(bookmark);
      await tester.pump();
      await tester.pump(const Duration(seconds: 1));
      expect(find.text(_sheetMarker), findsOneWidget);
      expect(find.text(kSignInToUseAccount), findsNothing);
      await tester.pump(const Duration(seconds: 5));
    });
  });

  group('the bookmark on a tile of معرض الأفكار (IdeaGalleryPage)', () {
    Future<void> openGallery(WidgetTester tester) async {
      tester.view.physicalSize = const Size(400, 1600);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.reset);
      final UsersCubit users = UsersCubit()..ideasReads = _OnePhoto();
      addTearDown(users.close);
      await users.paginateIdeas(reset: true);
      await tester.pumpWidget(BlocProvider<UsersCubit>.value(
        value: users,
        child: ScreenUtilInit(
          designSize: const Size(400, 800),
          builder: (BuildContext context, Widget? _) => MaterialApp(
            builder: (BuildContext context, Widget? child) => Directionality(textDirection: TextDirection.rtl, child: child!),
            home: const IdeaGalleryPage(),
          ),
        ),
      ));
      for (int i = 0; i < 8; i++) {
        await tester.pump(const Duration(milliseconds: 100));
      }
    }

    testWidgets('A GUEST: the tile\'s bookmark is drawn as not saved, the tap says «سجل الدخول لاستخدام حسابك» and opens no sheet',
        (WidgetTester tester) async {
      isGuestUser = true;
      userPhone = null;
      await Ideabooks.instance.load();
      await openGallery(tester);
      expect(find.byType(IdeaSaveButton), findsWidgets);
      await tester.tap(find.byType(IdeaSaveButton).first);
      await tester.pump();
      await tester.pump(const Duration(seconds: 1));
      expect(find.text(kSignInToUseAccount), findsOneWidget);
      expect(find.text(_sheetMarker), findsNothing);
      expect(Ideabooks.instance.isEmpty, isTrue);
      await _toastGone(tester);
    });

    testWidgets('CONTROL: signed in, the tile\'s bookmark opens the sheet', (WidgetTester tester) async {
      isGuestUser = false;
      userPhone = kSavedTestAccount;
      await Ideabooks.instance.load(owner: kSavedTestAccount);
      await openGallery(tester);
      // The cubit has named no phone yet (a launch's read of «me» is still out): the session's own is the account it saves under.
      await tester.tap(find.byType(IdeaSaveButton).first);
      await tester.pump();
      await tester.pump(const Duration(seconds: 1));
      expect(find.text(_sheetMarker), findsOneWidget);
      expect(find.text(kSignInToUseAccount), findsNothing);
      await tester.tap(find.text(_sheetMarker));
      await tester.pump();
      await tester.pump(const Duration(seconds: 1));
      expect(Ideabooks.instance.isSaved(_photo.id), isTrue, reason: 'saved under the session\'s account, though the cubit named none');
      await _toastGone(tester);
    });
  });

  group('«+» on «دفاتر أفكاري»', () {
    Future<void> openShelf(WidgetTester tester) async {
      final UsersCubit cubit = UsersCubit();
      addTearDown(cubit.close);
      await _host(tester, const SizedBox.shrink(), cubit: cubit);
      await tester.pumpWidget(BlocProvider<UsersCubit>.value(
        value: cubit,
        child: ScreenUtilInit(
          designSize: const Size(400, 800),
          builder: (BuildContext context, Widget? _) => MaterialApp(
            builder: (BuildContext context, Widget? child) => Directionality(textDirection: TextDirection.rtl, child: child!),
            home: const IdeabooksPage(),
          ),
        ),
      ));
      await tester.pump(const Duration(milliseconds: 300));
    }

    testWidgets('A GUEST: the page asks him to sign in (no «no books yet»), «+» says the same and opens no dialog', (WidgetTester tester) async {
      isGuestUser = true;
      userPhone = null;
      await Ideabooks.instance.load();
      await openShelf(tester);
      expect(find.text(kSignInToUseAccount), findsOneWidget, reason: 'the page itself');
      expect(find.text('لا توجد دفاتر بعد'), findsNothing);
      await tester.tap(find.byTooltip(_newBookDialog));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 500));
      expect(find.text(kSignInToUseAccount), findsNWidgets(2), reason: 'and the toast, over the page');
      expect(find.byType(AlertDialog), findsNothing, reason: 'no dialog to name a book');
      expect(Ideabooks.instance.isEmpty, isTrue);
      await _toastGone(tester);
    });

    testWidgets('CONTROL: signed in, «+» opens the dialog that names the book, and the page says «لا توجد دفاتر بعد»', (WidgetTester tester) async {
      isGuestUser = false;
      userPhone = kSavedTestAccount;
      await Ideabooks.instance.load(owner: kSavedTestAccount);
      await openShelf(tester);
      expect(find.text('لا توجد دفاتر بعد'), findsOneWidget);
      expect(find.text(kSignInToUseAccount), findsNothing);
      await tester.tap(find.byTooltip(_newBookDialog));
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 500));
      expect(find.byType(AlertDialog), findsOneWidget);
      expect(find.text(kSignInToUseAccount), findsNothing);
    });
  });
}
