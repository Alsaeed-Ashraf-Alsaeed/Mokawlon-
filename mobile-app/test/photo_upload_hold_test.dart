// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A photo still uploading is never dropped, and nothing is posted without it (the owner's project of 18 Nov 2026 went
// out with none of its photos: posted while the photo uploaded). The project form waits since 931ad3dd; these are the
// four other forms with the same photo picker — goods, property, sponsored ad, and the portfolio's «إضافة مشروع سابق».
// Each through a real pick (the gallery's channel stood in for) and an upload held open until the test lets it land:
// the send says «جارٍ رفع الصور…», a tap sends nothing and says to wait, and once the photo lands the send carries
// it. And a form closed while a photo uploads says nothing after it is gone. On the test's own screen, as these forms'
// own suites are: the test font draws every letter as a full square, so a long label overflows at a phone's width in a
// widget test and nowhere else (a fit is a claim for the phone-face render, not for this file).
// Fixtures: backend/etl/fixtures/known-numbers.txt (+966500000001).
import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/listings_owner.dart';
import 'package:real_state/data/api/listings_reads.dart';
import 'package:real_state/data/api/listings_writes.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/photo_uploads.dart';
import 'package:real_state/data/api/properties_writes.dart';
import 'package:real_state/data/api/sponsored_ads_writes.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/models/sponsored_ad_model.dart';
import 'package:real_state/data/properties/property_schema.dart' show PropertyOfferType;
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show userPhone, isGuestUser;
import 'package:real_state/ui/pages/listing_form_page.dart';
import 'package:real_state/ui/pages/property_form_page.dart';
import 'package:real_state/ui/pages/sponsored_ad_form_page.dart';
import 'package:real_state/ui/widgets/profile/profile_sheets.dart';
import 'package:shared_preferences/shared_preferences.dart';

const String _phone = '+966500000001';

// The words, written out: an expectation read from the code would agree with whatever the code says.
const String _uploading = 'جارٍ رفع الصور…';
const String _waitGoods = 'انتظر حتى يكتمل رفع الصور ثم أرسل إعلانك للمراجعة';
const String _waitAd = 'انتظر حتى يكتمل رفع الصور ثم أرسل إعلانك للمراجعة';
const String _waitPortfolio = 'انتظر حتى يكتمل رفع الصور ثم أضف المشروع';

/// The account: every picked photo's upload held open until [land] lets it through, and the portfolio's adds kept.
class _Users extends UsersCubit {
  final List<Completer<PickedPhoto>> held = <Completer<PickedPhoto>>[];
  final List<List<PickedPhoto>> projects = <List<PickedPhoto>>[];

  @override
  Future<PickedPhoto> uploadPublicPhoto(File file) {
    final Completer<PickedPhoto> upload = Completer<PickedPhoto>();
    held.add(upload);
    return upload.future;
  }

  void land(int i) =>
      held[i].complete(PickedPhoto(url: 'https://files.mokawlon.com/public/images/t2_new$i.webp', uploadId: 'u-new-$i'));

  @override
  Future<void> addProject({required List<PickedPhoto> photos, required String title, required String note}) async {
    projects.add(photos);
  }
}

class _ListingWrites implements ListingsWrites {
  final List<Listing> published = <Listing>[];

  @override
  Future<String> publish(Listing listing) async {
    published.add(listing);
    return 'L${published.length}';
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _NoListings implements ListingsOwnerReads {
  @override
  Future<ListingsPage> fetchMine(String phone, {PageCursor? startAfter, int? limit}) async =>
      const ListingsPage(listings: <Listing>[], cursor: null, exhausted: true);

  @override
  Future<Listing?> fetchMineDetail(String id, {required String phone}) async => null;
}

class _PropertyWrites implements PropertiesWrites {
  final List<Property> sent = <Property>[];

  @override
  Future<PropertyStatus> updateContent(Property property) async {
    sent.add(property);
    return PropertyStatus.pending;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _AdWrites implements SponsoredAdsWrites {
  final List<SponsoredAd> published = <SponsoredAd>[];

  @override
  Future<String> publish(SponsoredAd ad) async {
    published.add(ad);
    return 'S${published.length}';
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

UserModel _user() => UserModel.fromJson(<String, dynamic>{'phone': _phone, 'name': 'السعيد', 'location': 'الرياض'});

/// A «للبيع» post's required specification, each field given its first allowed answer.
Map<String, dynamic> _filled(ListingTypeSpec spec) => <String, dynamic>{
      for (final SpecField f in fieldsFor(spec, ListingOfferType.sale))
        if (f.required)
          f.key: switch (f.kind) {
            SpecKind.choice => f.options.first,
            SpecKind.multiChoice => <String>[f.options.first],
            SpecKind.boolean => true,
            SpecKind.integer || SpecKind.decimal => f.min ?? 1,
            SpecKind.text => 'للبيع',
          },
    };

/// The first type a «للبيع» post can be made in whose filled specification passes the form's own check.
final String _saleType = kListingTypes.entries
    .firstWhere((MapEntry<String, ListingTypeSpec> e) =>
        e.value.offerTypes.contains(ListingOfferType.sale) &&
        validateListingSpecs(e.value, ListingOfferType.sale, _filled(e.value)) == null)
    .key;

/// The goods draft the form restores: a «للبيع» post with one photo already uploaded.
Map<String, dynamic> get _goodsDraft => <String, dynamic>{
      'savedAt': DateTime.now().toString(),
      'typeKey': _saleType,
      'offer': ListingOfferType.sale.name,
      'specs': _filled(kListingTypes[_saleType]!),
      'quantity': '5',
      // A unit the type is sold in: one it is not sold in is cleared when a draft is restored (goods plan §10.2).
      'unit': kListingTypes[_saleType]!.units.first,
      'city': 'الرياض',
      'title': 'عرض للبيع بالرياض',
      'images': <Object>[
        <String, String>{'url': 'https://files.mokawlon.com/public/images/t2_had.webp', 'uploadId': 'u-had'},
      ],
    };

/// A flat for sale with the three photos the form asks for at least.
Property _flat() => Property(
      contactPhone: '',
      id: 'p1',
      title: 'شقة 3 غرف حي النرجس',
      description: 'شقة جديدة بدور أول مع مصعد وموقف خاص.',
      ownerPhone: _phone,
      ownerName: 'السعيد',
      date: '2026-08-31 10:00:00.000000',
      propertyType: 'apartment',
      offerType: PropertyOfferType.sale,
      lat: 24.83,
      lng: 46.65,
      city: 'الرياض',
      district: 'النرجس',
      area: 180,
      price: 850000,
      specs: <String, dynamic>{'rooms': 3, 'bathrooms': 2, 'condition': 'جديد', 'floorNumber': 1},
      adLicenseNumber: '7200012345',
      adLicenseExpiry: '2999-01-01 00:00:00.000000',
      // Checked at REGA (0484): its edit keeps the check while the number, type and city are its own.
      adLicenceChecked: true,
      expiresAt: '2999-01-01 00:00:00.000000',
      status: PropertyStatus.pending,
      reviewNote: '',
      isActive: true,
      images: <String>[for (int i = 1; i <= 3; i++) 'https://files.mokawlon.com/public/images/t2_had$i.webp'],
      uploadIds: <String?>['u-had-1', 'u-had-2', 'u-had-3'],
    );

Widget _app(Widget child) => ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        locale: const Locale('ar'),
        home: Directionality(textDirection: TextDirection.rtl, child: child),
      ),
    );

/// Frames, not settling: a thumbnail's photo loads from an address no test can reach, and an upload's spinner turns.
Future<void> _frames(WidgetTester tester) async {
  for (int i = 0; i < 12; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

void main() {
  late String? wasPhone;
  late bool wasGuest;
  setUp(() {
    wasPhone = userPhone;
    wasGuest = isGuestUser;
  });
  tearDown(() {
    userPhone = wasPhone;
    isGuestUser = wasGuest;
  });

  /// The session, and the gallery stood in for: every pick answers one real file.
  void phone(WidgetTester tester) {
    userPhone = _phone;
    isGuestUser = false;
    final Directory dir = Directory.systemTemp.createTempSync('photo_upload_hold');
    addTearDown(() => dir.deleteSync(recursive: true));
    final File photo = File('${dir.path}/p.jpg')..writeAsBytesSync(<int>[0xFF, 0xD8, 0xFF, 0xD9]);
    const MethodChannel channel = MethodChannel('plugins.flutter.io/image_picker');
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(
        channel, (MethodCall call) async => call.method == 'pickMultiImage' ? <String>[photo.path] : photo.path);
    addTearDown(() => TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(channel, null));
  }

  /// One photo picked; its upload held open.
  Future<void> pick(WidgetTester tester, _Users users) async {
    final Finder add = find.text('أضف صورة');
    if (add.evaluate().isEmpty) {
      // Below the fold of a list is not built yet. The form's own list is scrolled by its position, not by a drag: a drag lands
      // at the list's middle, where a many-line box (the details) can take it and scroll itself instead.
      final ScrollableState list = tester.state<ScrollableState>(
          find.byWidgetPredicate((Widget w) => w is Scrollable && w.axisDirection == AxisDirection.down).first);
      while (add.evaluate().isEmpty && list.position.pixels < list.position.maxScrollExtent) {
        list.position.jumpTo((list.position.pixels + 200).clamp(0, list.position.maxScrollExtent));
        await tester.pump();
      }
    }
    // The add tile's own handler: a form's bottom bar can sit over the tile, where a tap lands on the bar. What is under
    // test here is the upload and the send, not where the tile is drawn.
    tester.widget<InkWell>(find.ancestor(of: add, matching: find.byType(InkWell)).first).onTap!();
    await _frames(tester);
    expect(users.held.length, 1, reason: 'the pick went to the upload, or nothing below proves anything');
  }

  /// The form gone while the photo is still on its way, then the upload landing: neither finds anything to say to.
  Future<void> closeMidUpload(WidgetTester tester, _Users users) async {
    await tester.pumpWidget(const SizedBox());
    await tester.pump();
    users.land(0);
    await tester.pump();
    expect(tester.takeException(), isNull);
  }

  // ------------------------------------------------------------------------------------------------- goods

  Future<_ListingWrites> openGoods(WidgetTester tester, _Users users) async {
    phone(tester);
    SharedPreferences.setMockInitialValues(<String, Object>{'listingDraft|$_phone': jsonEncode(_goodsDraft)});
    final _ListingWrites writes = _ListingWrites();
    final ListingsCubit listings = ListingsCubit(listingsWrites: writes, listingsOwner: _NoListings());
    listings.bind(_phone);
    addTearDown(listings.close);
    addTearDown(users.close);
    await tester.pumpWidget(_app(MultiBlocProvider(
      providers: <BlocProvider<dynamic>>[
        BlocProvider<ListingsCubit>.value(value: listings),
        BlocProvider<UsersCubit>.value(value: users),
      ],
      child: ListingFormPage(user: _user()),
    )));
    await tester.pumpAndSettle();
    for (int step = 0; step < 4; step++) {
      await tester.tap(find.text('التالي'));
      await _frames(tester);
    }
    expect(find.text('إرسال للمراجعة'), findsOneWidget, reason: 'the last step, or nothing below proves anything');
    return writes;
  }

  testWidgets('THE GOODS FORM: «إرسال للمراجعة» waits for a photo still uploading — «جارٍ رفع الصور…», a tap sends '
      'nothing and says to wait — and once the photo lands the wait line goes and the post carries it',
      (WidgetTester tester) async {
    final _Users users = _Users();
    final _ListingWrites writes = await openGoods(tester, users);
    await pick(tester, users);
    expect(find.text('إرسال للمراجعة'), findsNothing);
    await tester.tap(find.text(_uploading));
    await _frames(tester);
    expect(writes.published, isEmpty, reason: 'sent while a photo was still uploading');
    expect(find.text(_waitGoods), findsOneWidget);

    users.land(0);
    await _frames(tester);
    expect(find.text(_waitGoods), findsNothing, reason: 'the wait line outlived the upload');
    await tester.tap(find.text('إرسال للمراجعة'));
    await _frames(tester);
    expect(writes.published.single.uploadIds, <String?>['u-had', 'u-new-0'], reason: 'the draft\'s photo and the new one');
    await tester.pump(const Duration(seconds: 5));
  });

  testWidgets('THE GOODS FORM closed while a photo uploads says nothing after it is gone', (WidgetTester tester) async {
    final _Users users = _Users();
    await openGoods(tester, users);
    await pick(tester, users);
    await closeMidUpload(tester, users);
  });

  // ---------------------------------------------------------------------------------------------- property

  Future<_PropertyWrites> openProperty(WidgetTester tester, _Users users) async {
    phone(tester);
    SharedPreferences.setMockInitialValues(<String, Object>{});
    final _PropertyWrites writes = _PropertyWrites();
    final PropertiesCubit properties = PropertiesCubit(propertiesWrites: writes);
    properties.bind(_phone);
    addTearDown(properties.close);
    addTearDown(users.close);
    await tester.pumpWidget(_app(MultiBlocProvider(
      providers: <BlocProvider<dynamic>>[
        BlocProvider<PropertiesCubit>.value(value: properties),
        BlocProvider<UsersCubit>.value(value: users),
      ],
      child: PropertyFormPage(user: _user(), cubit: users, existing: _flat()),
    )));
    await _frames(tester);
    for (int step = 0; step < 3; step++) {
      await tester.tap(find.text('التالي'));
      await _frames(tester);
    }
    expect(find.text('صور العقار'), findsOneWidget, reason: 'step 4, the photos, or nothing below proves anything');
    return writes;
  }

  testWidgets('THE PROPERTY FORM, photos on step 4 and the send on step 5: «التالي» while a photo uploads keeps the '
      'photo, «إعادة الإرسال للمراجعة» says «جارٍ رفع الصور…» and waits, then the edit carries all four',
      (WidgetTester tester) async {
    final _Users users = _Users();
    final _PropertyWrites writes = await openProperty(tester, users);
    await pick(tester, users);
    await tester.tap(find.text('التالي'));
    await _frames(tester);
    expect(find.text(_uploading), findsOneWidget, reason: 'step 5\'s send, while the photo is on its way');
    await tester.tap(find.text(_uploading));
    await _frames(tester);
    expect(writes.sent, isEmpty, reason: 'sent while a photo was still uploading');
    expect(find.text(_waitAd), findsOneWidget);

    users.land(0);
    await _frames(tester);
    expect(find.text(_waitAd), findsNothing, reason: 'the wait line outlived the upload');
    await tester.tap(find.text('إعادة الإرسال للمراجعة'));
    await _frames(tester);
    expect(writes.sent.single.uploadIds, <String?>['u-had-1', 'u-had-2', 'u-had-3', 'u-new-0'],
        reason: 'the photo that landed while the customer was on step 5');
    await tester.pump(const Duration(seconds: 5));
  });

  testWidgets('THE PROPERTY FORM closed while a photo uploads says nothing after it is gone', (WidgetTester tester) async {
    final _Users users = _Users();
    await openProperty(tester, users);
    await pick(tester, users);
    await closeMidUpload(tester, users);
  });

  // ----------------------------------------------------------------------------------------- sponsored ad

  Future<_AdWrites> openAd(WidgetTester tester, _Users users) async {
    phone(tester);
    SharedPreferences.setMockInitialValues(<String, Object>{});
    final _AdWrites writes = _AdWrites();
    final SponsoredCubit sponsored = SponsoredCubit(adsWrites: writes);
    addTearDown(sponsored.close);
    addTearDown(users.close);
    await tester.pumpWidget(_app(MultiBlocProvider(
      providers: <BlocProvider<dynamic>>[
        BlocProvider<SponsoredCubit>.value(value: sponsored),
        BlocProvider<UsersCubit>.value(value: users),
      ],
      child: SponsoredAdFormPage(user: _user(), cubit: users),
    )));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField).at(0), 'عرض الدهانات');
    await tester.enterText(find.byType(TextField).at(1), 'دهانات داخلية وخارجية لكل الأحياء بأسعار واضحة');
    await tester.pump();
    return writes;
  }

  testWidgets('THE SPONSORED-AD FORM: «إرسال للمراجعة» waits for a photo still uploading, then the ad carries it',
      (WidgetTester tester) async {
    final _Users users = _Users();
    final _AdWrites writes = await openAd(tester, users);
    await pick(tester, users);
    expect(find.text('إرسال للمراجعة'), findsNothing);
    final ScrollableState list =
        tester.state<ScrollableState>(find.descendant(of: find.byType(ListView), matching: find.byType(Scrollable)).first);
    // The send is at the foot, below what the list has built since the form opens on legal issue 10's notice.
    list.position.jumpTo(list.position.maxScrollExtent);
    await _frames(tester);
    await tester.ensureVisible(find.text(_uploading));
    expect(list.position.pixels, greaterThan(0), reason: 'the send is at the foot of the form, or nothing below proves anything');
    await tester.tap(find.text(_uploading));
    await _frames(tester);
    expect(writes.published, isEmpty, reason: 'sent while a photo was still uploading');
    expect(list.position.pixels, 0, reason: 'the refusal was said in the banner off screen, at the top');
    expect(find.text(_waitAd), findsOneWidget);

    users.land(0);
    await _frames(tester);
    expect(find.text(_waitAd), findsNothing, reason: 'the wait line outlived the upload');
    list.position.jumpTo(list.position.maxScrollExtent);
    await _frames(tester);
    await tester.tap(find.text('إرسال للمراجعة'));
    await _frames(tester);
    expect(writes.published.single.uploadIds, <String?>['u-new-0']);
    await tester.pump(const Duration(seconds: 5));
  });

  testWidgets('THE SPONSORED-AD FORM closed while a photo uploads says nothing after it is gone', (WidgetTester tester) async {
    final _Users users = _Users();
    await openAd(tester, users);
    await pick(tester, users);
    await closeMidUpload(tester, users);
  });

  // ------------------------------------------------------------------------------------------- portfolio

  Future<void> openPortfolio(WidgetTester tester, _Users users) async {
    phone(tester);
    addTearDown(users.close);
    await tester.pumpWidget(_app(Builder(
      builder: (BuildContext context) => Scaffold(
        body: Center(
          child: TextButton(onPressed: () => showAddProjectSheet(context, cubit: users), child: const Text('افتح')),
        ),
      ),
    )));
    await tester.tap(find.text('افتح'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField).at(0), 'فيلا الملقا');
    await tester.enterText(find.byType(TextField).at(1), 'تشطيب كامل لفيلا من دورين');
    await tester.pump();
  }

  testWidgets('THE PORTFOLIO SHEET «إضافة مشروع سابق»: «تأكيد» waits for a picture still uploading — never «attach a '
      'picture» while it is on its way — then adds the project with it', (WidgetTester tester) async {
    final _Users users = _Users();
    await openPortfolio(tester, users);
    await pick(tester, users);
    expect(find.text('تأكيد'), findsNothing);
    await tester.ensureVisible(find.text(_uploading));
    await tester.tap(find.text(_uploading));
    await _frames(tester);
    expect(users.projects, isEmpty, reason: 'added while a picture was still uploading');
    expect(find.text(_waitPortfolio), findsOneWidget);
    expect(find.text('يجب وضع أسم و وصف للمشروع مع إرفاق صوره له'), findsNothing,
        reason: 'told to attach a picture that is on its way');

    users.land(0);
    await _frames(tester);
    expect(find.text(_waitPortfolio), findsNothing, reason: 'the wait line outlived the upload');
    await tester.ensureVisible(find.text('تأكيد'));
    await tester.tap(find.text('تأكيد'));
    await _frames(tester);
    expect(users.projects.single.map((PickedPhoto p) => p.uploadId), <String?>['u-new-0']);
    await tester.pump(const Duration(seconds: 5));
  });

  testWidgets('THE PORTFOLIO SHEET closed while a picture uploads says nothing after it is gone', (WidgetTester tester) async {
    final _Users users = _Users();
    await openPortfolio(tester, users);
    await pick(tester, users);
    await closeMidUpload(tester, users);
  });
}
