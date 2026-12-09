// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A PAGE READS AGAIN WHEN IT IS SHOWN AGAIN (the owner, 12 Nov 2026, first-hand: «update any page you navigate to
// it», «even if the user popped a page then the next page should update»). The signal is TickerMode: the navigator
// turns it off for a page an opaque page has covered and back on when that page leaves, and the home shell turns it
// off for every tab but the current one. So a pop reads the page under it again, a dialog or a sheet does not, a tab
// chosen again reads again, and a hidden tab stays quiet.
//
// THE SIGNAL is held on a probe page; THE PAGES on the real ones, each with a fake that counts its first-page reads.
// Every page's case has two controls: the opening read happened (the fake is the one the page reads), and covering
// the page read nothing. The shell's half is in reads_again_shell_test.dart.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/blocked_remote.dart';
import 'package:real_state/data/api/listings_owner.dart';
import 'package:real_state/data/api/listings_reads.dart' show ListingsPage;
import 'package:real_state/data/api/listings_writes.dart';
import 'package:real_state/data/api/sponsored_ads_owner.dart';
import 'package:real_state/data/api/sponsored_ads_reads.dart' show SponsoredAdsPage;
import 'package:real_state/data/api/sponsored_ads_writes.dart';
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/api/content_ref.dart';
import 'package:real_state/data/api/notifications_inbox.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/properties_owner.dart';
import 'package:real_state/data/api/properties_reads.dart' show PropertiesPage;
import 'package:real_state/data/api/properties_writes.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/data/models/my_offer.dart' show OfferFilter, OfferSort;
import 'package:real_state/data/models/notification_model.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/models/sponsored_ad_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/moderation/blocked_users.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show userPhone, isGuestUser;
import 'package:real_state/ui/pages/full_asked_service_page.dart';
import 'package:real_state/ui/pages/listing_page.dart';
import 'package:real_state/ui/pages/my_listings_page.dart';
import 'package:real_state/ui/pages/my_offers_page.dart';
import 'package:real_state/ui/pages/my_properties_page.dart';
import 'package:real_state/ui/pages/notifications_page.dart';
import 'package:real_state/ui/pages/my_sponsored_ads_page.dart';
import 'package:real_state/ui/pages/property_page.dart';
import 'package:real_state/ui/widgets/reads_again_when_shown.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160053';

final GlobalKey<NavigatorState> _nav = GlobalKey<NavigatorState>();

/// The fakes answer at once; some pages' spinners never stop, so no pumpAndSettle. A second covers a page's
/// transition (300 ms) with room to spare.
Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 10; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Future<void> _app(WidgetTester tester, Widget home) async {
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      navigatorKey: _nav,
      home: Directionality(textDirection: TextDirection.rtl, child: home),
    ),
  ));
  await _settle(tester);
}

/// An opaque page over whatever is on top, the way every page of the app is opened.
Future<void> _cover(WidgetTester tester) async {
  unawaited(_nav.currentState!.push(MaterialPageRoute<void>(builder: (_) => const Scaffold(body: Text('صفحة فوقها')))));
  await _settle(tester);
  expect(find.text('صفحة فوقها'), findsOneWidget, reason: 'the page above is drawn, or nothing was covered');
}

Future<void> _uncover(WidgetTester tester) async {
  _nav.currentState!.pop();
  await _settle(tester);
}

// ---------------------------------------------------------------------------------------------- the signal

class _Counter {
  int reads = 0;
  Completer<void>? hold;
}

class _Probe extends StatefulWidget {
  const _Probe(this.counter, {this.label = 'الصفحة'});
  final _Counter counter;
  final String label;

  @override
  State<_Probe> createState() => _ProbeState();
}

class _ProbeState extends State<_Probe> with ReadsAgainWhenShown<_Probe> {
  @override
  Future<void> readAgain() async {
    widget.counter.reads++;
    await widget.counter.hold?.future;
  }

  @override
  Widget build(BuildContext context) => Center(child: Text(widget.label));
}

/// Two tabs the way the home shell holds them: an IndexedStack, each tab under a TickerMode on only while current.
class _Tabs extends StatelessWidget {
  const _Tabs(this.current, this.a, this.b);
  final ValueNotifier<int> current;
  final _Counter a, b;

  @override
  Widget build(BuildContext context) => Scaffold(
        body: ValueListenableBuilder<int>(
          valueListenable: current,
          builder: (BuildContext context, int index, Widget? _) => IndexedStack(
            index: index,
            children: <Widget>[
              TickerMode(enabled: index == 0, child: _Probe(a, label: 'الأول')),
              TickerMode(enabled: index == 1, child: _Probe(b, label: 'الثاني')),
            ],
          ),
        ),
      );
}

// ---------------------------------------------------------------------------------------------- the pages' fakes

UserModel _user() => UserModel(
      name: 'مالك', location: 'الرياض', date: '', serial: '', services: <dynamic>[], comments: <dynamic>[],
      phone: _me, stars: '', wasCustomer: true, jobsDone: <dynamic>[], assessments: <dynamic>[], imageUrl: '',
      hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[], aboutMe: '',
    );

final String _future = DateTime.now().add(const Duration(days: 30)).toString();

/// One of the viewer's own adverts, or with [card], a board's card of somebody else's (no owner, not whole).
Property _property(String title, {bool card = false, String id = 'p1'}) => Property(
      isCard: card,
      id: id, title: title, description: 'شقة جديدة بدور أول مع مصعد وموقف خاص.', ownerPhone: card ? '' : _me,
      ownerName: 'مالك', date: '2026-08-31 10:00:00.000000', propertyType: 'apartment', city: 'الرياض',
      district: 'النرجس', area: 180, price: 850000, adLicenseNumber: '7200012345', adLicenseExpiry: '2999-01-01',
      expiresAt: _future, status: PropertyStatus.approved, dealStatus: PropertyDealStatus.available, isActive: true,
    );

/// «عقاراتي»'s server: each first page is one advert named by the read that answered it.
class _PropertyOwner implements PropertiesOwnerReads {
  int firstPages = 0;

  /// The chip each first page was asked for (null = «الكل»).
  final List<String?> deals = <String?>[];

  @override
  Future<PropertiesPage> fetchByOwner(String phone, {PageCursor? startAfter, int? limit, String? deal}) async {
    if (startAfter == null) {
      firstPages++;
      deals.add(deal);
    }
    return PropertiesPage(properties: <Property>[_property('عقار القراءة $firstPages')], cursor: null, exhausted: true);
  }

  @override
  Future<Property?> fetchMineDetail(String id, {required String phone}) async => null;
}

class _PropertyWrites implements PropertiesWrites {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

Listing _listing(String title, {bool card = false, String id = 'M1'}) => Listing.fromJson(<String, dynamic>{
      'ownerPhone': card ? '' : _me, 'ownerName': 'مورد', 'title': title, 'description': 'وصف كافٍ للاختبار',
      'category': 'cement', 'offerType': 'sell', 'city': 'الرياض', 'placeTags': <String>['الرياض'],
      'images': <String>[], 'date': '2026-11-01 10:00:00.000000', 'expiresAt': _future,
      'status': 'approved', 'dealStatus': 'available', 'isActive': true,
    }, id: id, isCard: card);

/// The viewer's goods: each first page is one listing named by the read that answered it.
class _ListingOwner implements ListingsOwnerReads {
  int firstPages = 0;

  @override
  Future<ListingsPage> fetchMine(String phone, {PageCursor? startAfter, int? limit}) async {
    if (startAfter == null) firstPages++;
    return ListingsPage(listings: <Listing>[_listing('سلعة القراءة $firstPages')], cursor: null, exhausted: true);
  }

  @override
  Future<Listing?> fetchMineDetail(String id, {required String phone}) async => null;
}

class _ListingWrites implements ListingsWrites {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

SponsoredAd _ad(String title) => SponsoredAd.fromJson(<String, dynamic>{
      'publisherPhone': _me, 'publisherName': 'مؤسسة', 'title': title, 'details': 'خدمات',
      'kind': 'offering', 'contactPhone': '0552160053', 'location': 'الرياض', 'services': <String>['سباكة'],
      'price': '١٢٥٠ ريال', 'images': <String>[], 'date': '2026-09-24 10:00:00.000000',
      'expiresAt': _future, 'status': 'approved', 'isActive': true,
    }, id: 'a1');

/// The viewer's adverts: each first page is one advert named by the read that answered it.
class _AdOwner implements SponsoredAdsOwnerReads {
  int firstPages = 0;

  @override
  Future<SponsoredAdsPage> fetchByPublisher(String phone, {PageCursor? startAfter, int? limit}) async {
    if (startAfter == null) firstPages++;
    return SponsoredAdsPage(ads: <SponsoredAd>[_ad('إعلان القراءة $firstPages')], cursor: null, exhausted: true);
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _AdWrites implements SponsoredAdsWrites {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// «عروضي»: each first page asked for (a reset) is counted; the list answers nothing.
class _Offers extends UsersCubit {
  int firstPages = 0;

  @override
  Future<void> paginateMyOffers({OfferFilter? filter, OfferSort? sort, bool reset = false}) async {
    if (reset) firstPages++;
  }
}

/// A property's page opened from a board's card: each whole read is named by its count.
class _CardProperties extends PropertiesCubit {
  _CardProperties() : super(propertiesWrites: _PropertyWrites(), propertiesOwner: _PropertyOwner());
  int wholeReads = 0;

  @override
  Future<Property?> loadById(String id) async {
    wholeReads++;
    return _property('العقار كاملا $wholeReads');
  }

  @override
  Future<List<Property>> loadSimilar(Property property) async => const <Property>[];
  @override
  Future<bool> ownsOnServer(String id) async => false;
  @override
  Future<void> registerPropertyView(Property property) async {}
}

/// A listing's page opened from a board's card: each whole read is named by its count.
class _CardListings extends ListingsCubit {
  _CardListings() : super(listingsWrites: _ListingWrites(), listingsOwner: _ListingOwner());
  int wholeReads = 0;

  @override
  Future<Listing?> loadByIdOrThrow(String id) async {
    wholeReads++;
    return _listing('السلعة كاملة $wholeReads');
  }

  @override
  Future<bool> ownsOnServer(String id) async => false;
  @override
  Future<void> registerListingView(Listing listing) async {}
}

/// An advert handed in WHOLE (a notice's, the viewer's own; e2e D4, 16 Nov): the reader's own read is counted apart from
/// the public one, and answers while [stillMine] holds, else nothing (gone from the reader's own, so the public read).
const String _apiAdvert = '01a0c1d2-0000-7000-8000-0000000000a1';

class _WholeProperties extends _CardProperties {
  int mineReads = 0;
  bool stillMine = true;

  @override
  Future<Property?> mineDetail(String id) async {
    mineReads++;
    return stillMine ? _property('عقاري كما قرئ $mineReads', id: id) : null;
  }
}

class _WholeListings extends _CardListings {
  int mineReads = 0;
  bool stillMine = true;

  @override
  Future<Listing?> mineDetailOrThrow(String id) async {
    mineReads++;
    return stillMine ? _listing('سلعتي كما قرئت $mineReads', id: id) : null;
  }
}

/// A board project as the API's board row carries it: no customer, the API's address.
AskedService _row(String details) => AskedService.fromJson(<String, dynamic>{
      'apiId': '01a0c1d2-0000-7000-8000-00000000dd01', 'customerName': '', 'customerImageUrl': '', 'customerPhone': '',
      'posterFirstName': 'سارة', 'serviceDetails': details, 'date': '2026-09-24T10:00:00.000Z', 'location': 'الرياض',
      'isOpen': true, 'status': 'open', 'services': <String>['سباكة'], 'photoCount': 0, 'budgetMin': 5000,
      'budgetMax': 15000,
    });

/// A project's page opened from the board: each whole read (D2) is named by its count.
class _Board extends UsersCubit {
  int wholeReads = 0;

  @override
  Future<AskedService?> loadBoardProject(String apiId) async {
    wholeReads++;
    return _row('وصف القراءة $wholeReads');
  }

  @override
  Future<void> registerAskedServiceView(AskedService askedService) async {}
  @override
  Future<bool> ownsRequestOnServer(String apiId) async => false;
  @override
  Future<UserModel?> loadProfile(String address) async => null;
}

/// The inbox: each first page is one notice named by the read that answered it.
class _Inbox implements NotificationsInbox {
  int firstPages = 0;

  @override
  Future<NotificationsPageResult> fetchPage({required String phone, PageCursor? startAfter}) async {
    if (startAfter == null) firstPages++;
    return NotificationsPageResult(notifications: <NotificationModel>[
      NotificationModel(
          id: 'n1', type: NotificationType.system, title: 'تنبيه القراءة $firstPages', body: 'نص التنبيه', read: true,
          createdAt: DateTime.utc(2026, 11, 12, 12), targetType: '', targetId: ''),
    ], cursor: null, completed: true);
  }

  @override
  Stream<UnreadSnapshot> watchUnreadCount(String phone) => const Stream<UnreadSnapshot>.empty();
  @override
  void recount() {}
  @override
  Set<NotificationType> muted = <NotificationType>{};
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// The chat store behind a page's contact bar, which asks only whether a conversation can be opened at all.
class _Store implements ChatStore {
  @override
  bool canOpen(ChatParty other) => true;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _PhoneBlocks implements BlockedRemote {
  @override
  Future<String> blockByContent(ContentRef content) async => throw UnimplementedError('not blocked here');
  @override
  Future<List<BlockedAccount>> fetchBlocked(String ownerPhone) async => const <BlockedAccount>[];
  @override
  Future<void> block({required String ownerPhone, required String blockedId}) async {}
  @override
  Future<void> unblock({required String ownerPhone, required String blockedId}) async {}
}

/// Open → cover → uncover, with [reads] counting the page's first-page reads and [drawn] naming what a read put on
/// screen: the opening read is the first, covering reads nothing, and the pop reads once more, which the page draws.
Future<void> _coverAndUncover(WidgetTester tester, int Function() reads, String Function(int read)? drawn) async {
  expect(reads(), 1, reason: 'CONTROL: the page\'s opening read went to this fake');
  if (drawn != null) expect(find.text(drawn(1)), findsWidgets, reason: 'and the page drew it');
  await _cover(tester);
  expect(reads(), 1, reason: 'CONTROL: covered, the page reads nothing');
  await _uncover(tester);
  expect(reads(), 2, reason: 'the page above popped: the page under it read again, once');
  if (drawn == null) return;
  expect(find.text(drawn(2)), findsWidgets, reason: 'and drew what the new read answered');
  expect(find.text(drawn(1)), findsNothing);
}

void main() {
  late bool wasGuest;
  late String? wasPhone;

  setUp(() async {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    wasGuest = isGuestUser;
    wasPhone = userPhone;
    isGuestUser = false;
    userPhone = _me;
    BlockedUsers.instance.remoteForTesting = _PhoneBlocks();
    BlockedUsers.instance.clearInMemory();
    await BlockedUsers.instance.load(owner: _me);
  });

  tearDown(() {
    isGuestUser = wasGuest;
    userPhone = wasPhone;
    BlockedUsers.instance.remoteForTesting = null;
    BlockedUsers.instance.clearInMemory();
  });

  group('THE SIGNAL', () {
    testWidgets('a page above it popped: the page reads again, once per return, and never on opening or while covered',
        (WidgetTester tester) async {
      final _Counter page = _Counter();
      await _app(tester, Scaffold(body: _Probe(page)));
      expect(page.reads, 0, reason: 'the opening read is the page\'s own (initState), not this one');
      await _cover(tester);
      expect(page.reads, 0, reason: 'covered, nothing is read');
      await _uncover(tester);
      expect(page.reads, 1);
      await _cover(tester);
      await _uncover(tester);
      expect(page.reads, 2, reason: 'each return reads once');
    });

    testWidgets('a dialog or a bottom sheet closing reads nothing: neither covers the page', (WidgetTester tester) async {
      final _Counter page = _Counter();
      await _app(tester, Scaffold(body: _Probe(page)));
      final BuildContext context = tester.element(find.text('الصفحة'));
      unawaited(showDialog<void>(context: context, builder: (_) => const AlertDialog(content: Text('حوار'))));
      await _settle(tester);
      expect(find.text('حوار'), findsOneWidget);
      _nav.currentState!.pop();
      await _settle(tester);
      unawaited(showModalBottomSheet<void>(context: context, builder: (_) => const Text('ورقة')));
      await _settle(tester);
      expect(find.text('ورقة'), findsOneWidget);
      _nav.currentState!.pop();
      await _settle(tester);
      expect(page.reads, 0, reason: 'the page was never hidden');
      await _cover(tester);
      await _uncover(tester);
      expect(page.reads, 1, reason: 'CONTROL: the same page does read when a page above it pops');
    });

    testWidgets('tabs: a tab chosen again reads again; a hidden tab stays quiet when a page above pops',
        (WidgetTester tester) async {
      final _Counter a = _Counter(), b = _Counter();
      final ValueNotifier<int> current = ValueNotifier<int>(0);
      addTearDown(current.dispose);
      await _app(tester, _Tabs(current, a, b));
      expect(<int>[a.reads, b.reads], <int>[0, 0]);
      current.value = 1;
      await _settle(tester);
      expect(<int>[a.reads, b.reads], <int>[0, 1], reason: 'the second tab chosen: it reads; the first, now hidden, not');
      current.value = 0;
      await _settle(tester);
      expect(<int>[a.reads, b.reads], <int>[1, 1], reason: 'the first tab chosen again');
      await _cover(tester);
      await _uncover(tester);
      expect(<int>[a.reads, b.reads], <int>[2, 1], reason: 'a pop over the shell reads the tab shown, and not the hidden one');
    });

    testWidgets('a read still out when the page comes back again is not asked for twice', (WidgetTester tester) async {
      final _Counter page = _Counter()..hold = Completer<void>();
      await _app(tester, Scaffold(body: _Probe(page)));
      await _cover(tester);
      await _uncover(tester);
      expect(page.reads, 1);
      await _cover(tester);
      await _uncover(tester);
      expect(page.reads, 1, reason: 'the first read has not answered: no second one beside it');
      page.hold!.complete();
      page.hold = null;
      await _settle(tester);
      await _cover(tester);
      await _uncover(tester);
      expect(page.reads, 2, reason: 'CONTROL: once it answered, a return reads again');
    });
  });

  group('THE PAGES', () {
    testWidgets('«عقاراتي» reads its first page again when a page above it pops (a status changed there shows)',
        (WidgetTester tester) async {
      final _PropertyOwner owner = _PropertyOwner();
      final PropertiesCubit properties = PropertiesCubit(propertiesWrites: _PropertyWrites(), propertiesOwner: owner)..bind(_me);
      final UsersCubit users = UsersCubit();
      addTearDown(properties.close);
      addTearDown(users.close);
      await _app(
        tester,
        MultiBlocProvider(
          providers: <BlocProvider<dynamic>>[
            BlocProvider<PropertiesCubit>.value(value: properties),
            BlocProvider<UsersCubit>.value(value: users),
          ],
          child: MyPropertiesPage(user: _user()),
        ),
      );
      await _coverAndUncover(tester, () => owner.firstPages, (int n) => 'عقار القراءة $n');
    });

    testWidgets('«عقاراتي» reads again under the chip chosen: «المغلقة» stays «المغلقة» after a pop',
        (WidgetTester tester) async {
      final _PropertyOwner owner = _PropertyOwner();
      final PropertiesCubit properties = PropertiesCubit(propertiesWrites: _PropertyWrites(), propertiesOwner: owner)..bind(_me);
      final UsersCubit users = UsersCubit();
      addTearDown(properties.close);
      addTearDown(users.close);
      await _app(
        tester,
        MultiBlocProvider(
          providers: <BlocProvider<dynamic>>[
            BlocProvider<PropertiesCubit>.value(value: properties),
            BlocProvider<UsersCubit>.value(value: users),
          ],
          child: MyPropertiesPage(user: _user()),
        ),
      );
      await tester.tap(find.text('المغلقة'));
      await _settle(tester);
      expect(owner.deals, <String?>[null, kMineDealClosed], reason: 'CONTROL: opened on «الكل», then «المغلقة» was read');
      await _cover(tester);
      await _uncover(tester);
      expect(owner.deals, <String?>[null, kMineDealClosed, kMineDealClosed],
          reason: 'the pop read the first page again, under the chip still chosen');
      expect(tester.widget<ChoiceChip>(find.byKey(const ValueKey<String>('mine-deal-$kMineDealClosed'))).selected, isTrue,
          reason: 'and the chip shown is still «المغلقة»');
    });

    testWidgets('«الإشعارات» reads its first page again when a page above it pops', (WidgetTester tester) async {
      final _Inbox inbox = _Inbox();
      final NotificationsCubit notifications = NotificationsCubit(inbox: inbox)..phone = _me;
      addTearDown(notifications.close);
      await _app(tester, BlocProvider<NotificationsCubit>.value(value: notifications, child: const NotificationsPage()));
      await _coverAndUncover(tester, () => inbox.firstPages, (int n) => 'تنبيه القراءة $n');
    });


    testWidgets('the viewer\'s goods read their first page again when a page above pops', (WidgetTester tester) async {
      final _ListingOwner owner = _ListingOwner();
      final ListingsCubit listings = ListingsCubit(listingsWrites: _ListingWrites(), listingsOwner: owner)..bind(_me);
      addTearDown(listings.close);
      await _app(tester, BlocProvider<ListingsCubit>.value(value: listings, child: MyListingsPage(user: _user())));
      await _coverAndUncover(tester, () => owner.firstPages, (int n) => 'سلعة القراءة $n');
    });

    testWidgets('the viewer\'s adverts read their first page again when a page above pops', (WidgetTester tester) async {
      final _AdOwner owner = _AdOwner();
      final SponsoredCubit sponsored = SponsoredCubit(adsWrites: _AdWrites(), adsOwner: owner)..bind(_me);
      final UsersCubit users = UsersCubit();
      addTearDown(sponsored.close);
      addTearDown(users.close);
      await _app(
        tester,
        MultiBlocProvider(
          providers: <BlocProvider<dynamic>>[
            BlocProvider<SponsoredCubit>.value(value: sponsored),
            BlocProvider<UsersCubit>.value(value: users),
          ],
          child: MySponsoredAdsPage(user: _user()),
        ),
      );
      await _coverAndUncover(tester, () => owner.firstPages, (int n) => 'إعلان القراءة $n');
    });

    testWidgets('«عروضي» asks for its first page again when a page above pops', (WidgetTester tester) async {
      final _Offers users = _Offers();
      addTearDown(users.close);
      await _app(tester, BlocProvider<UsersCubit>.value(value: users, child: const MyOffersPage()));
      await _coverAndUncover(tester, () => users.firstPages, null);
    });

    testWidgets('a property opened from a board\'s card is read whole again when a page above pops',
        (WidgetTester tester) async {
      final _CardProperties properties = _CardProperties()..bind(_me);
      final UsersCubit users = UsersCubit();
      final ChatCubit chat = ChatCubit(store: _Store());
      addTearDown(properties.close);
      addTearDown(users.close);
      addTearDown(chat.close);
      await _app(
        tester,
        MultiBlocProvider(
          providers: <BlocProvider<dynamic>>[
            BlocProvider<PropertiesCubit>.value(value: properties),
            BlocProvider<UsersCubit>.value(value: users),
            BlocProvider<ChatCubit>.value(value: chat),
          ],
          child: PropertyPage(property: _property('بطاقة العقار', card: true)),
        ),
      );
      await _coverAndUncover(tester, () => properties.wholeReads, (int n) => 'العقار كاملا $n');
    });

    testWidgets('a listing opened from a board\'s card is read whole again when a page above pops',
        (WidgetTester tester) async {
      final _CardListings listings = _CardListings()..bind(_me);
      final UsersCubit users = UsersCubit();
      final ChatCubit chat = ChatCubit(store: _Store());
      addTearDown(listings.close);
      addTearDown(users.close);
      addTearDown(chat.close);
      await _app(
        tester,
        MultiBlocProvider(
          providers: <BlocProvider<dynamic>>[
            BlocProvider<ListingsCubit>.value(value: listings),
            BlocProvider<UsersCubit>.value(value: users),
            BlocProvider<ChatCubit>.value(value: chat),
          ],
          child: ListingPage(listing: _listing('بطاقة السلعة', card: true)),
        ),
      );
      await _coverAndUncover(tester, () => listings.wholeReads, (int n) => 'السلعة كاملة $n');
    });

    // e2e D4 (16 Nov): a notice opens the advert WHOLE (the reader's own read first), and it never read again — a second
    // decision or a deal answer landing while it was open stayed unseen.
    testWidgets('a property a notice opened (handed in whole) reads again when a page above pops: the reader\'s own first',
        (WidgetTester tester) async {
      final _WholeProperties properties = _WholeProperties()..bind(_me);
      final UsersCubit users = UsersCubit();
      final ChatCubit chat = ChatCubit(store: _Store());
      addTearDown(properties.close);
      addTearDown(users.close);
      addTearDown(chat.close);
      await _app(
        tester,
        MultiBlocProvider(
          providers: <BlocProvider<dynamic>>[
            BlocProvider<PropertiesCubit>.value(value: properties),
            BlocProvider<UsersCubit>.value(value: users),
            BlocProvider<ChatCubit>.value(value: chat),
          ],
          child: PropertyPage(property: _property('عقاري كما فتحه الإشعار', id: _apiAdvert)),
        ),
      );
      expect(properties.mineReads + properties.wholeReads, 0, reason: 'CONTROL: handed in whole, no opening read');
      expect(find.text('عقاري كما فتحه الإشعار'), findsWidgets);
      await _cover(tester);
      await _uncover(tester);
      expect(properties.mineReads, 1, reason: 'the page above popped: the reader\'s own read, once');
      expect(properties.wholeReads, 0, reason: 'the reader\'s own answered: no public read');
      expect(find.text('عقاري كما قرئ 1'), findsWidgets, reason: 'and the page drew what it answered');
      expect(find.text('عقاري كما فتحه الإشعار'), findsNothing);
      properties.stillMine = false;
      await _cover(tester);
      await _uncover(tester);
      expect(properties.mineReads, 2);
      expect(properties.wholeReads, 1, reason: 'not the reader\'s own any more: the public read');
      expect(find.text('العقار كاملا 1'), findsWidgets);
    });

    testWidgets('a listing a notice opened (handed in whole) reads again when a page above pops: the reader\'s own first',
        (WidgetTester tester) async {
      final _WholeListings listings = _WholeListings()..bind(_me);
      final UsersCubit users = UsersCubit();
      final ChatCubit chat = ChatCubit(store: _Store());
      addTearDown(listings.close);
      addTearDown(users.close);
      addTearDown(chat.close);
      await _app(
        tester,
        MultiBlocProvider(
          providers: <BlocProvider<dynamic>>[
            BlocProvider<ListingsCubit>.value(value: listings),
            BlocProvider<UsersCubit>.value(value: users),
            BlocProvider<ChatCubit>.value(value: chat),
          ],
          child: ListingPage(listing: _listing('سلعتي كما فتحها الإشعار', id: _apiAdvert)),
        ),
      );
      expect(listings.mineReads + listings.wholeReads, 0, reason: 'CONTROL: handed in whole, no opening read');
      await _cover(tester);
      await _uncover(tester);
      expect(listings.mineReads, 1);
      expect(listings.wholeReads, 0);
      expect(find.text('سلعتي كما قرئت 1'), findsWidgets);
      listings.stillMine = false;
      await _cover(tester);
      await _uncover(tester);
      expect(listings.wholeReads, 1);
      expect(find.text('السلعة كاملة 1'), findsWidgets);
    });

    testWidgets('a project opened from the board is read whole again when a page above pops (a guest\'s view)',
        (WidgetTester tester) async {
      isGuestUser = true;
      final _Board users = _Board();
      addTearDown(users.close);
      await _app(tester, BlocProvider<UsersCubit>.value(value: users, child: FullAskedServcePoge(askedService: _row('وصف البطاقة'))));
      await _coverAndUncover(tester, () => users.wholeReads, (int n) => 'وصف القراءة $n');
    });
  });
}
