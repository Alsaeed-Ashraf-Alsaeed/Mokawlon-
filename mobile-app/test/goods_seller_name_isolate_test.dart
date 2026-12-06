// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// GOODS E16: THE SELLER'S NAME IN «المعلن: …» IS ONE ISOLATE, on the goods page and on the moderator's goods queue (offrw N2's rule, `isolatedPersonName` in
// step_comment.dart). Bare, a Latin name such as «Al Waha Contracting & Maintenance Est.» sat in the Arabic line's right-to-left run and its closing full stop
// was drawn at the wrong end of it; isolated, its letters read in their own order. The name is trimmed first; a page with no name draws no seller line, as before.
// The queue's line is held where it was already pinned (listing_queue_api_test.dart, queue_person_test.dart); this file holds the page's, through the REAL
// ListingPage. The expectations are SPELLED with the escapes U+2068 and U+2069, never built with `isolatedPersonName`, so a page that dropped the isolate is red.
// Fixtures: backend/etl/fixtures/known-numbers.txt (+966552160053, the viewer).
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/api/listings_owner.dart';
import 'package:real_state/data/api/listings_reads.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/listing_page.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _viewer = '+966552160053';
const String _id = '01a0c1d2-0000-7000-8000-00000000e016';

class _Chat implements ChatStore {
  @override
  bool canOpen(ChatParty other) => true;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// The good's doors, answering nothing: the page draws the listing it was opened with.
class _Doors implements ListingsOwnerReads, ListingsReads {
  @override
  Future<Listing?> fetchMineDetail(String id, {required String phone}) async => null;
  @override
  Future<Listing?> fetchOne(String id) async => null;
  @override
  Future<ListingsPage> fetchMine(String phone, {PageCursor? startAfter, int? limit}) async => const ListingsPage(listings: <Listing>[], cursor: null, exhausted: true);
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Listings extends ListingsCubit {
  _Listings(_Doors doors) : super(listingsReads: doors, listingsOwner: doors);
  @override
  Future<bool> ownsOnServer(String id) async => false;
}

Listing _good(String ownerName) => Listing.fromJson(<String, dynamic>{
      'ownerPhone': '', 'ownerName': ownerName, 'contactPhone': _viewer, 'title': 'حفار للعمل', 'description': 'وصف كافٍ للاختبار', 'category': 'excavator',
      'offerType': 'sale', 'condition': 'new', 'brand': '', 'model': '', 'city': 'الرياض', 'images': <String>[], 'price': 0, 'priceUnit': '', 'unit': '',
      'quantity': 0, 'minOrder': 0, 'specs': <String, dynamic>{}, 'deliveryAvailable': false, 'deliveryScope': 'unstated', 'dealStatus': 'available',
      'date': '2026-09-01 10:00:00.000000', 'expiresAt': '2099-01-01 00:00:00.000000', 'status': 'approved', 'isActive': true,
    }, id: _id);

Future<void> _page(WidgetTester tester, Listing listing) async {
  const Size screen = Size(900, 2600);
  tester.view.physicalSize = screen * 2;
  tester.view.devicePixelRatio = 2;
  addTearDown(tester.view.reset);
  isGuestUser = false;
  userPhone = _viewer;
  SharedPreferences.setMockInitialValues(<String, Object>{});
  final _Doors doors = _Doors();
  final ChatCubit chat = ChatCubit(store: _Chat());
  final UsersCubit users = UsersCubit();
  final _Listings listings = _Listings(doors)..phone = _viewer;
  addTearDown(chat.close);
  addTearDown(users.close);
  addTearDown(listings.close);
  await tester.pumpWidget(const SizedBox.shrink());
  await tester.pumpWidget(ScreenUtilInit(
    designSize: screen,
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: MultiBlocProvider(
          providers: <BlocProvider<dynamic>>[
            BlocProvider<NotificationsCubit>(create: (_) => NotificationsCubit()),
            BlocProvider<UsersCubit>.value(value: users),
            BlocProvider<PropertiesCubit>(create: (_) => PropertiesCubit()..phone = _viewer),
            BlocProvider<ListingsCubit>.value(value: listings),
            BlocProvider<SponsoredCubit>(create: (_) => SponsoredCubit()..phone = _viewer),
            BlocProvider<ChatCubit>.value(value: chat),
          ],
          child: ListingPage(listing: listing),
        ),
      ),
    ),
  ));
  for (int i = 0; i < 8; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// The page's «المعلن: …» line, as drawn.
String _sellerLine(WidgetTester tester) {
  final Iterable<String> lines = tester.widgetList<Text>(find.byType(Text)).map((Text t) => t.data ?? '').where((String d) => d.startsWith('المعلن:'));
  expect(lines, hasLength(1), reason: 'the page draws one «المعلن» line');
  return lines.single;
}

int _count(String s, int rune) => s.runes.where((int r) => r == rune).length;

void main() {
  final String? wasPhone = userPhone;
  final bool wasGuest = isGuestUser;
  tearDown(() {
    userPhone = wasPhone;
    isGuestUser = wasGuest;
  });

  testWidgets('A LATIN NAME is one isolate: its letters and its full stop stay inside one pair of marks, one U+2068 and one U+2069', (WidgetTester tester) async {
    await _page(tester, _good('Al Waha Contracting & Maintenance Est.'));
    final String line = _sellerLine(tester);
    expect(line, 'المعلن: \u2068Al Waha Contracting & Maintenance Est.\u2069');
    expect(<int>[_count(line, 0x2068), _count(line, 0x2069)], <int>[1, 1], reason: 'exactly one pair: a name isolated twice would draw two nested pairs');
  });

  testWidgets('AN ARABIC NAME WITH SPACES ROUND IT is trimmed and isolated', (WidgetTester tester) async {
    await _page(tester, _good('  مؤسسة البائع  '));
    expect(_sellerLine(tester), 'المعلن: \u2068مؤسسة البائع\u2069');
  });

  testWidgets('AN EMPTY OR BLANK NAME draws no seller line at all, as before (the page keeps its own rule): no word, no marks', (WidgetTester tester) async {
    for (final String name in <String>['', '   ']) {
      await _page(tester, _good(name));
      expect(find.textContaining('المعلن:'), findsNothing, reason: 'name «$name»');
      expect(find.textContaining('\u2068'), findsNothing, reason: 'no pair of marks round nothing');
    }
  });
}
