// The listing form's refusal sentences (P-45): the eleventh listing waiting reads as the cap's sentence on the form
// as it does in «عروضي» — the server's refusal arrives as the cubit's token ('too-many-pending'), which the form read
// through `kApiMessages` alone and fell to the general sentence. Through the form as a seller fills it: a draft
// restored, the five steps walked, «إرسال للمراجعة» tapped.
import 'dart:convert';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/listings_owner.dart';
import 'package:real_state/data/api/listings_writes.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/data/web_services/users_firestore/listings_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/notifications_firestore.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/session/signed_in.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show userPhone, isGuestUser;
import 'package:real_state/ui/pages/listing_form_page.dart';
import 'package:real_state/ui/pages/my_listings_page.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _seller = '+966552170078';

// The sentences, written out: an expectation read from the code would agree with whatever the code says.
const String _cap = 'لديك 10 عروض قيد المراجعة — انتظر اعتمادها قبل إضافة المزيد';
const String _formGeneral = 'تعذر إرسال العرض، برجاء المحاولة مرة أخرى';
const String _myListingsGeneral = 'تعذر تنفيذ العملية، حاول مرة أخرى';
const String _apiUnavailable = 'الخدمة غير متاحة حالياً، برجاء المحاولة لاحقا';
const String _noConnection = 'لا يوجد اتصال بالإنترنت، حاول مرة أخرى';

/// A «مطلوب» post's required specification, each field given its first allowed answer — a «مطلوب» post asks for no
/// photo and no stock, so the walk needs nothing a widget test cannot type.
Map<String, dynamic> _filled(ListingTypeSpec spec) => <String, dynamic>{
      for (final SpecField f in fieldsFor(spec, ListingOfferType.wantedBuy))
        if (f.required)
          f.key: switch (f.kind) {
            SpecKind.choice => f.options.first,
            SpecKind.multiChoice => <String>[f.options.first],
            SpecKind.boolean => true,
            SpecKind.integer || SpecKind.decimal => f.min ?? 1,
            SpecKind.text => 'مطلوب',
          },
    };

/// The first type a «مطلوب» post can be made in whose filled specification passes the form's own check.
final String _wantedType = kListingTypes.entries
    .firstWhere((MapEntry<String, ListingTypeSpec> e) =>
        e.value.offerTypes.contains(ListingOfferType.wantedBuy) &&
        validateListingSpecs(e.value, ListingOfferType.wantedBuy, _filled(e.value)) == null)
    .key;

/// The API's writes: publish refused with [refuse], a seller's action with [refuseAction], or answered.
class _ApiWrites implements ListingsWrites {
  _ApiWrites({this.refuse, this.refuseAction});
  final Object? refuse;
  final Object? refuseAction;
  final List<Listing> published = <Listing>[];
  @override
  bool get moderatorsAreTold => true;
  @override
  Future<String> publish(Listing listing) async {
    if (refuse != null) throw refuse!;
    published.add(listing);
    return 'L${published.length}';
  }

  @override
  Future<void> setAvailability(String id, {bool? isActive, ListingDealStatus? dealStatus}) async {
    if (refuseAction != null) throw refuseAction!;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// «عروضي»'s read: one listing of the seller's, live.
class _Owner implements ListingsOwnerReads {
  @override
  Future<ListingsPage> fetchMine(String phone, {PageCursor? startAfter, int? limit}) async =>
      ListingsPage(listings: <Listing>[_live()], cursor: null, exhausted: true);
  @override
  Future<Listing?> fetchMineDetail(String id, {required String phone}) async => null;
}

/// Firestore's writes, publish refused with [refuse].
class _FirestoreWrites implements ListingsFirestore {
  _FirestoreWrites({this.refuse});
  final Object? refuse;
  int published = 0;
  @override
  bool get moderatorsAreTold => false;
  @override
  Future<String> publish(Listing listing) async {
    if (refuse != null) throw refuse!;
    return 'F${++published}';
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Bell implements NotificationsFirestore {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

UserModel _user() => UserModel(
      name: 'مورد',
      location: 'الرياض',
      date: '',
      serial: '',
      services: <dynamic>[],
      comments: <dynamic>[],
      phone: _seller,
      stars: '',
      wasCustomer: true,
      jobsDone: <dynamic>[],
      assessments: <dynamic>[],
      imageUrl: '',
      hourlyRate: '',
      goods: <dynamic>[],
      projects: <dynamic>[],
      aboutMe: '',
    );

Listing _live() => Listing.fromJson(<String, dynamic>{
      'ownerPhone': _seller, 'ownerName': 'مورد', 'title': 'عرض منشور', 'description': 'وصف كافٍ للاختبار',
      'category': _wantedType, 'offerType': ListingOfferType.wantedBuy.name, 'city': 'الرياض',
      'placeTags': <String>['الرياض'], 'images': <String>[], 'date': DateTime.now().toString(), 'expiresAt': '',
      'status': 'approved', 'isActive': true,
    }, id: 'M1');

Listing _pending(int n) => Listing.fromJson(<String, dynamic>{
      'ownerPhone': _seller, 'ownerName': 'مورد', 'title': 'عرض منتظر $n', 'description': 'وصف كافٍ للاختبار',
      'category': _wantedType, 'offerType': ListingOfferType.wantedBuy.name, 'city': 'الرياض',
      'placeTags': <String>['الرياض'], 'images': <String>[], 'date': '2026-09-01 10:00:00.000000', 'expiresAt': '',
      'status': 'pending', 'isActive': true,
    }, id: 'W$n');

/// The form with a «مطلوب» draft restored, walked to its last step and sent; the cubit it sent through.
Future<ListingsCubit> _send(WidgetTester tester, {ListingsWrites? api, ListingsFirestore? firestore, int waiting = 0}) async {
  userPhone = _seller;
  isGuestUser = false;
  SignedIn.firebasePhone = () => _seller;
  SharedPreferences.setMockInitialValues(<String, Object>{
    'listingDraft|$_seller': jsonEncode(<String, dynamic>{
      'savedAt': DateTime.now().toString(),
      'typeKey': _wantedType,
      'offer': ListingOfferType.wantedBuy.name,
      'specs': _filled(kListingTypes[_wantedType]!),
      'city': 'الرياض',
      'contact': _seller,
      'title': 'مطلوب للشراء بالرياض',
    }),
  });
  final ListingsCubit cubit = ListingsCubit(
      listingsFirestore: firestore ?? _FirestoreWrites(), listingsWrites: api, notificationsFirestore: _Bell());
  cubit.bind(_seller);
  cubit.mine.addAll(<Listing>[for (int n = 0; n < waiting; n++) _pending(n)]);
  final UsersCubit users = UsersCubit();
  addTearDown(cubit.close);
  addTearDown(users.close);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      locale: const Locale('ar'),
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: MultiBlocProvider(
          providers: <BlocProvider<dynamic>>[
            BlocProvider<ListingsCubit>.value(value: cubit),
            BlocProvider<UsersCubit>.value(value: users),
          ],
          child: ListingFormPage(user: _user()),
        ),
      ),
    ),
  ));
  await tester.pumpAndSettle();
  for (int step = 0; step < 4; step++) {
    await tester.tap(find.text('التالي'));
    await tester.pumpAndSettle();
  }
  await tester.tap(find.text('إرسال للمراجعة'));
  await tester.pumpAndSettle();
  return cubit;
}

void main() {
  final String? savedPhone = userPhone;
  final bool savedGuest = isGuestUser;
  final String? Function() savedSession = SignedIn.firebasePhone;
  tearDown(() {
    userPhone = savedPhone;
    isGuestUser = savedGuest;
    SignedIn.firebasePhone = savedSession;
  });

  testWidgets("THE SERVER'S CAP: the eleventh listing waiting, refused by the API, reads as the cap's sentence on the "
      'form — not the general one', (WidgetTester tester) async {
    final _ApiWrites api =
        _ApiWrites(refuse: const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'too_many_pending'}));
    await _send(tester, api: api);
    expect(<int>[find.text(_cap).evaluate().length, find.text(_formGeneral).evaluate().length], <int>[1, 0]);
    expect(find.text('التالي'), findsNothing, reason: 'the form is on its last step, the send refused');
  });

  testWidgets("THE FORM'S OWN COUNT: ten waiting in «عروضي», the eleventh is not sent, and the sentence is the same",
      (WidgetTester tester) async {
    final _ApiWrites api = _ApiWrites();
    await _send(tester, api: api, waiting: 10);
    expect(find.text(_cap), findsOneWidget);
    expect(api.published, isEmpty);
  });

  testWidgets('A REFUSAL NOTHING NAMES: the general sentence (control)', (WidgetTester tester) async {
    await _send(tester, api: _ApiWrites(refuse: const ApiException(500, 'zz_not_a_code')));
    expect(<int>[find.text(_formGeneral).evaluate().length, find.text(_cap).evaluate().length], <int>[1, 0]);
  });

  testWidgets("A FIREBASE BUILD'S REFUSAL: the rules' «permission-denied» reads as «عروضي» reads it",
      (WidgetTester tester) async {
    await _send(tester,
        firestore: _FirestoreWrites(refuse: FirebaseException(plugin: 'cloud_firestore', code: 'permission-denied')));
    expect(find.text('رُفض الحفظ — تأكد من اكتمال الحقول المطلوبة'), findsOneWidget);
    expect(find.text(_formGeneral), findsNothing);
  });

  testWidgets("THE API'S 503: H4's guard answers `unavailable` when the API runs without its auth or database — the "
      "API's sentence, as the site says it, not Firestore's no connection", (WidgetTester tester) async {
    await _send(tester, api: _ApiWrites(refuse: const ApiException(503, 'unavailable')));
    expect(<int>[find.text(_apiUnavailable).evaluate().length, find.text(_noConnection).evaluate().length], <int>[1, 0]);
  });

  testWidgets("A FIREBASE BUILD'S NO CONNECTION: Firestore's own `unavailable` reads as no connection, as «عروضي» "
      'reads it', (WidgetTester tester) async {
    await _send(tester,
        firestore: _FirestoreWrites(refuse: FirebaseException(plugin: 'cloud_firestore', code: 'unavailable')));
    expect(<int>[find.text(_noConnection).evaluate().length, find.text(_apiUnavailable).evaluate().length], <int>[1, 0]);
  });

  testWidgets('A SENT LISTING: sent once, no refusal said (control)', (WidgetTester tester) async {
    final _ApiWrites api = _ApiWrites();
    await _send(tester, api: api);
    expect(api.published.single.title, 'مطلوب للشراء بالرياض');
    expect(<int>[find.text(_cap).evaluate().length, find.text(_formGeneral).evaluate().length], <int>[0, 0]);
    await tester.pump(const Duration(seconds: 5)); // «تم إرسال عرضك للمراجعة»'s toast, gone
  });

  testWidgets('«عروضي» WORDS A REFUSAL AS THE FORM DOES: its listener says the same sentence for the same token — '
      'here a pause the server refused with the cap', (WidgetTester tester) async {
    await _pauseRefused(tester, const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'too_many_pending'}));
    expect(<int>[find.text(_cap).evaluate().length, find.text(_myListingsGeneral).evaluate().length], <int>[1, 0]);
    await tester.pump(const Duration(seconds: 5)); // the toast, gone
  });

  testWidgets("«عروضي» AND THE API'S 503: a pause refused by the guard's `unavailable` says the API's sentence, as the "
      'form does — where «عروضي» said no connection before P-45', (WidgetTester tester) async {
    await _pauseRefused(tester, const ApiException(503, 'unavailable'));
    expect(<int>[find.text(_apiUnavailable).evaluate().length, find.text(_noConnection).evaluate().length], <int>[1, 0]);
    await tester.pump(const Duration(seconds: 5)); // the toast, gone
  });
}

/// «عروضي» with one live listing of the seller's, paused through its ⋮, the API refusing the pause with [refusal].
Future<void> _pauseRefused(WidgetTester tester, ApiException refusal) async {
  userPhone = _seller;
  isGuestUser = false;
  final ListingsCubit cubit = ListingsCubit(
      listingsFirestore: _FirestoreWrites(),
      listingsWrites: _ApiWrites(refuseAction: refusal),
      listingsOwner: _Owner(),
      notificationsFirestore: _Bell());
  cubit.bind(_seller);
  addTearDown(cubit.close);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      locale: const Locale('ar'),
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: BlocProvider<ListingsCubit>.value(value: cubit, child: MyListingsPage(user: _user())),
      ),
    ),
  ));
  await tester.pumpAndSettle();
  expect(find.text('عرض منشور'), findsOneWidget);
  await tester.tap(find.byTooltip('إجراءات'));
  await tester.pumpAndSettle();
  await tester.tap(find.text('إيقاف مؤقت'));
  await tester.pump();
  await tester.pump(const Duration(milliseconds: 500));
}
