// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A SAVED ADVERT THAT CLOSED, in «المفضلة» (pwJ review B1, 25 Nov 2026). Since the batch that lets the person who took a property open it
// (pathwalk F34), the advert's address answers THEM a CLOSED advert, so the saved properties tab, which draws whatever the address answers,
// drew a sold advert as if it were for sale, on a page with no heart to take it off with. The tab leaves it out, as it did before and as the
// site does, and keeps its heart (the device's and the server's), as it keeps every advert it cannot draw. Through the real loader.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/listings_owner.dart';
import 'package:real_state/data/api/listings_reads.dart';
import 'package:real_state/data/api/listings_writes.dart';
import 'package:real_state/data/api/properties_reads.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/logic/favourites/saved_contractors.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/saved_page.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'signed_in_saved_stores_support.dart';

const String _sold = '01a0c1d2-0000-7000-8000-0000000000d1';
const String _open = '01a0c1d2-0000-7000-8000-0000000000d2';
const String _soldTitle = 'شقة اشتراها المستخدم بعد حفظها';
const String _openTitle = 'شقة ما زالت للبيع';

Property _advert(String id, String title, String deal) => Property.fromJson(<String, dynamic>{
      'ownerPhone': '', 'ownerName': 'معلن', 'title': title, 'description': 'وصف', 'advertiserRole': 'owner',
      'propertyType': 'apartment', 'offerType': 'sale', 'city': 'الرياض', 'district': 'الملقا', 'area': 180, 'price': 900000,
      'images': <String>[], 'date': '2026-11-01 10:00:00.000000', 'expiresAt': '', 'status': 'approved', 'isActive': true,
      'dealStatus': deal, 'takenByYou': deal == 'closed', 'adLicenseExpiry': '2999-01-01', 'adLicenseNumber': '7200123456',
      'adLicenceChecked': true,
    }, id: id);

/// The detail as the server answers it since F34: the taker is answered a closed advert, everybody an open one.
class _Reads implements PropertiesReads {
  @override
  Future<Property?> fetchById(String id) async =>
      id == _sold ? _advert(id, _soldTitle, 'closed') : id == _open ? _advert(id, _openTitle, 'available') : null;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Goods implements ListingsReads, ListingsWrites, ListingsOwnerReads {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

final List<SavedIdStore> _stores = <SavedIdStore>[SavedContractors.instance, SavedProperties.instance, SavedListings.instance];

void main() {
  setUp(() async {
    isGuestUser = false;
    userPhone = kSavedTestAccount;
    SharedPreferences.setMockInitialValues(<String, Object>{});
    await signInSavedStores(_stores);
  });
  tearDown(() => forgetSavedTestRemotes(_stores));

  testWidgets('a saved advert that has CLOSED is not drawn as one for sale, its heart is kept, and an open one beside it is drawn',
      (WidgetTester tester) async {
    await SavedProperties.instance.save(_sold, ownerPhone: kSavedTestAccount);
    await SavedProperties.instance.save(_open, ownerPhone: kSavedTestAccount);
    tester.view.physicalSize = const Size(400, 1600);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    final PropertiesCubit properties = PropertiesCubit(propertiesReads: _Reads());
    final _Goods goods = _Goods();
    final ListingsCubit listings = ListingsCubit(listingsReads: goods, listingsWrites: goods, listingsOwner: goods);
    final UsersCubit users = UsersCubit();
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
    await tester.tap(find.text(kSavedPropertiesTab));
    await tester.pumpAndSettle();
    expect(find.text(_openTitle), findsOneWidget, reason: 'CONTROL: the open advert is drawn, so the tab is read');
    expect(find.text(_soldTitle), findsNothing, reason: 'a sold advert drawn as one for sale, with no heart on its page to take it off');
    expect(SavedProperties.instance.contains(_sold), isTrue, reason: 'left out, not unsaved: the heart is kept');
    expect(tester.takeException(), isNull);
  });
}
