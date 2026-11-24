// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «المفضلة» lists saved property adverts and market listings beside the contractors (walk, 8 Nov: the
// heart saved them and told the owner, and no page listed them). Each saved advert is read by its
// address (G5, H3). One that answers nothing, or whose read fails, is left off the tab and its heart
// KEPT, as the contractors' tab keeps one. A heart taken off drops the row with nothing read again.
// Fixtures: backend/etl/fixtures/known-numbers.txt (none phone-shaped here).
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/listings_owner.dart';
import 'package:real_state/data/api/listings_reads.dart';
import 'package:real_state/data/api/listings_writes.dart';
import 'package:real_state/data/api/properties_reads.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/logic/favourites/saved_contractors.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/saved_page.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'signed_in_saved_stores_support.dart';

const String _flat = '01a0c1d2-0000-7000-8000-0000000000a1';
const String _flatGone = '01a0c1d2-0000-7000-8000-0000000000a2';
const String _flatUnreachable = '01a0c1d2-0000-7000-8000-0000000000a3';
const String _mixer = '01a0c1d2-0000-7000-8000-0000000000b1';
const String _mixerGone = '01a0c1d2-0000-7000-8000-0000000000b2';
const String _contractor = '01a0c1d2-0000-7000-8000-0000000000c1';

const String _flatTitle = 'شقة محفوظة في حي الملقا';
const String _mixerTitle = 'خلاطة خرسانة محفوظة';

Property _property(String id) => Property.fromJson(<String, dynamic>{
      'ownerPhone': '', 'ownerName': 'معلن', 'title': _flatTitle, 'description': 'وصف',
      'advertiserRole': 'owner', 'propertyType': 'apartment', 'offerType': 'sale', 'city': 'الرياض',
      'district': 'الملقا', 'area': 180, 'price': 900000, 'images': <String>[],
      'date': '2026-11-01 10:00:00.000000', 'expiresAt': '', 'status': 'approved', 'isActive': true,
      'adLicenseExpiry': '2999-01-01', 'adLicenseNumber': '7200123456',
      'specs': <String, dynamic>{'rooms': 3},
    }, id: id);

Listing _listing(String id) => Listing.fromJson(<String, dynamic>{
      'ownerPhone': '', 'ownerName': 'مورد', 'title': _mixerTitle, 'description': 'وصف كافٍ للاختبار',
      'category': kListingTypes.keys.first, 'offerType': ListingOfferType.sale.name, 'condition': 'used',
      'city': 'الرياض', 'placeTags': <String>['الرياض'], 'images': <String>[], 'price': 12000, 'quantity': 1,
      'date': '2026-11-01 10:00:00.000000', 'expiresAt': '', 'status': 'approved', 'isActive': true,
    }, id: id);

/// G5 by address: the flat answers, the gone one is a 404 (null), the unreachable one fails.
class _PropertyReads implements PropertiesReads {
  final List<String> asked = <String>[];

  @override
  Future<Property?> fetchById(String id) async {
    asked.add(id);
    if (id == _flatUnreachable) throw Exception('offline');
    return id == _flat ? _property(id) : null;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// H3 by address: the mixer answers, the gone one is a 404 (null).
class _ListingReads implements ListingsReads, ListingsWrites, ListingsOwnerReads {
  final List<String> asked = <String>[];

  @override
  Future<Listing?> fetchOne(String id) async {
    asked.add(id);
    return id == _mixer ? _listing(id) : null;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// C2 by address, counted: the contractors' tab reads through it.
class _Users extends UsersCubit {
  final List<String> asked = <String>[];

  @override
  Future<UserModel?> loadProfile(String address) async {
    asked.add(address);
    return UserModel.fromJson(<String, dynamic>{'apiId': address, 'phone': '', 'name': 'مقاول محفوظ', 'location': 'الرياض'});
  }
}

final List<SavedIdStore> _stores = <SavedIdStore>[SavedContractors.instance, SavedProperties.instance, SavedListings.instance];

void main() {
  late bool wasGuest;
  late String? wasPhone;
  setUp(() async {
    wasGuest = isGuestUser;
    wasPhone = userPhone;
    // Signed in: a guest saves nothing (the owner, 24 Nov 2026), so these are an account's lists; no remote is reached.
    isGuestUser = false;
    userPhone = kSavedTestAccount;
    SharedPreferences.setMockInitialValues(<String, Object>{});
    await signInSavedStores(_stores);
  });
  tearDown(() {
    isGuestUser = wasGuest;
    userPhone = wasPhone;
    forgetSavedTestRemotes(_stores);
  });

  Future<(_PropertyReads, _ListingReads)> pumpSaved(WidgetTester tester, {UsersCubit? usersCubit}) async {
    tester.view.physicalSize = const Size(400, 1600);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    final _PropertyReads props = _PropertyReads();
    final _ListingReads goods = _ListingReads();
    final PropertiesCubit properties = PropertiesCubit(propertiesReads: props);
    final ListingsCubit listings = ListingsCubit(listingsReads: goods, listingsWrites: goods, listingsOwner: goods);
    final UsersCubit users = usersCubit ?? UsersCubit();
    addTearDown(properties.close);
    addTearDown(listings.close);
    addTearDown(users.close);
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MultiBlocProvider(
        providers: <BlocProvider<dynamic>>[
          BlocProvider<PropertiesCubit>.value(value: properties),
          BlocProvider<ListingsCubit>.value(value: listings),
          BlocProvider<UsersCubit>.value(value: users),
        ],
        child: const MaterialApp(home: SavedPage()),
      ),
    ));
    await tester.pumpAndSettle();
    return (props, goods);
  }

  testWidgets('three tabs; the contractors\' first, drawn under the one bar', (WidgetTester tester) async {
    final (_PropertyReads props, _ListingReads goods) = await pumpSaved(tester);
    expect(find.text(kSavedContractorsTab), findsOneWidget);
    expect(find.text(kSavedPropertiesTab), findsOneWidget);
    expect(find.text(kSavedListingsTab), findsOneWidget);
    expect(find.text('المفضلة'), findsOneWidget, reason: 'the contractors\' tab drew a second bar');
    expect(find.text('لا يوجد مقاولون في المفضلة'), findsOneWidget);
    expect(props.asked, isEmpty, reason: 'a tab not shown reads nothing');
    expect(goods.asked, isEmpty);
  });

  testWidgets('«العقارات» reads each saved advert by its address, draws the one that answered, and KEEPS the '
      'heart of one gone or not read', (WidgetTester tester) async {
    for (final String id in <String>[_flat, _flatGone, _flatUnreachable]) {
      await SavedProperties.instance.save(id, ownerPhone: kSavedTestAccount);
    }
    await SavedListings.instance.save(_mixer, ownerPhone: kSavedTestAccount);
    final (_PropertyReads props, _ListingReads goods) = await pumpSaved(tester);
    await tester.tap(find.text(kSavedPropertiesTab));
    await tester.pumpAndSettle();

    expect(props.asked.toSet(), <String>{_flat, _flatGone, _flatUnreachable});
    expect(find.text(_flatTitle), findsOneWidget);
    expect(find.text(_mixerTitle), findsNothing, reason: 'a listing drawn under «العقارات»');
    expect(SavedProperties.instance.all.toSet(), <String>{_flat, _flatGone, _flatUnreachable},
        reason: 'nothing back is not gone: a suspension answers the same 404 and ends on its own');
    expect(goods.asked, isEmpty);
  });

  testWidgets('«إعلانات السوق» the same, by H3', (WidgetTester tester) async {
    await SavedListings.instance.save(_mixer, ownerPhone: kSavedTestAccount);
    await SavedListings.instance.save(_mixerGone, ownerPhone: kSavedTestAccount);
    await SavedProperties.instance.save(_flat, ownerPhone: kSavedTestAccount);
    final (_PropertyReads props, _ListingReads goods) = await pumpSaved(tester);
    await tester.tap(find.text(kSavedListingsTab));
    await tester.pumpAndSettle();

    expect(goods.asked.toSet(), <String>{_mixer, _mixerGone});
    expect(find.text(_mixerTitle), findsOneWidget);
    expect(find.text(_flatTitle), findsNothing, reason: 'a property drawn under «إعلانات السوق»');
    expect(SavedListings.instance.all.toSet(), <String>{_mixer, _mixerGone});
    expect(props.asked, isEmpty);
  });

  testWidgets('a tab is read once: swiping away and back reads nothing again, on every tab', (WidgetTester tester) async {
    await SavedContractors.instance.save(_contractor, ownerPhone: kSavedTestAccount);
    await SavedProperties.instance.save(_flat, ownerPhone: kSavedTestAccount);
    await SavedListings.instance.save(_mixer, ownerPhone: kSavedTestAccount);
    final _Users users = _Users();
    final (_PropertyReads props, _ListingReads goods) = await pumpSaved(tester, usersCubit: users);
    for (final String tab in <String>[kSavedPropertiesTab, kSavedListingsTab, kSavedContractorsTab, kSavedPropertiesTab,
        kSavedListingsTab, kSavedContractorsTab]) {
      await tester.tap(find.text(tab));
      await tester.pumpAndSettle();
    }
    expect(find.text('مقاول محفوظ'), findsOneWidget, reason: 'the contractors\' tab drew, or this proves nothing');
    expect(users.asked, <String>[_contractor]);
    expect(props.asked, <String>[_flat]);
    expect(goods.asked, <String>[_mixer]);
  });

  testWidgets('a heart taken off drops the row with nothing read again; an empty tab says so',
      (WidgetTester tester) async {
    await SavedProperties.instance.save(_flat, ownerPhone: kSavedTestAccount);
    final (_PropertyReads props, _) = await pumpSaved(tester);
    await tester.tap(find.text(kSavedPropertiesTab));
    await tester.pumpAndSettle();
    expect(find.text(_flatTitle), findsOneWidget, reason: 'drawn before the heart is taken off, or this proves nothing');
    final int reads = props.asked.length;

    await SavedProperties.instance.unsave(_flat, ownerPhone: kSavedTestAccount);
    await tester.pumpAndSettle();
    expect(find.text(_flatTitle), findsNothing);
    expect(props.asked.length, reads);

    await tester.tap(find.text(kSavedListingsTab));
    await tester.pumpAndSettle();
    expect(find.text(kNoSavedListings), findsOneWidget);
  });
}
