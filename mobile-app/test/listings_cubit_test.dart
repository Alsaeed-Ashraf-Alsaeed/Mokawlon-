// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/data/posted_since.dart';
import 'package:real_state/data/web_services/users_firestore/listings_firestore.dart';
import 'package:real_state/data/web_services/users_firestore/notifications_firestore.dart';
import 'package:real_state/data.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/listings_cubit/listings_states.dart';

/// `ListingsCubit` without Firebase.
///
/// Everything here is about the ORDER things happen in, which is where this
/// cubit's real bugs live: a filter tapped mid-fetch, a page that arrives after
/// the user has moved on, a cursor advanced past rows that were dropped. None
/// of that is visible in the data layer, and all of it is visible to the user.
void main() {

  // A moderator now needs two factors: the phone number, and a live `modUntil`
  // claim written by `elevateModerator` after a TOTP check. `Moderators
  // .canModerate` — which every admin control reads — requires both, so a test
  // exercising an admin control has to stand the second one up. See
  // `ModeratorSession` in `lib/data.dart`.
  setUp(() {
    ModeratorSession.instance.elevatedUntilForTest =
        DateTime.now().add(const Duration(hours: 1));
  });
  tearDown(() => ModeratorSession.instance.elevatedUntilForTest = null);
  Listing make({
    required String id,
    String title = 'حديد تسليح',
    ListingStatus status = ListingStatus.approved,
    ListingCondition condition = ListingCondition.isNew,
    num price = 100,
    bool isActive = true,
    String expiresAt = '',
    String ownerPhone = '+966500000001',
  }) {
    return Listing.fromJson(<String, dynamic>{
      'ownerPhone': ownerPhone,
      'ownerName': 'مورد',
      'title': title,
      'description': 'وصف كافٍ للاختبار',
      'category': kListingTypes.keys.first,
      'offerType': ListingOfferType.sale.name,
      'condition': condition.name,
      'city': 'الرياض',
      'placeTags': <String>['الرياض'],
      'images': <String>['https://example.test/a.jpg'],
      'price': price,
      'quantity': 5,
      'date': '2026-09-01 10:00:00.000000',
      'expiresAt': expiresAt,
      'status': status.name,
      'isActive': isActive,
    }, id: id);
  }

  group('the board', () {
    test('drops what is not live, and keeps the server page to re-derive from',
        () {
      final _FakeListings data = _FakeListings()
        ..boardPages.add(<Listing>[
          make(id: 'live'),
          make(id: 'paused', isActive: false),
          make(id: 'expired', expiresAt: '2020-01-01 00:00:00.000000'),
        ]);
      final ListingsCubit cubit = ListingsCubit(
        listingsFirestore: data,
        notificationsFirestore: _SilentNotifications(),
      );

      return cubit.loadBoard().then((_) {
        final ListingsBoardState state = cubit.state as ListingsBoardState;
        expect(state.listings.map((Listing l) => l.id), <String>['live']);
        // All three are still held, so a later expiry sweep does not need
        // another billed read to re-derive the visible list.
        expect(cubit.board.length, 3);
      });
    });

    test('a condition filter narrows the fetched page, not the query', () async {
      // It is the third optional server-side filter, and a third one doubles
      // this collection's index family from twelve to twenty-four for one
      // chip. `fetchBoard` has no `condition` parameter at all — the type
      // signature is what enforces that — so the whole page is fetched and
      // narrowed here.
      final _FakeListings data = _FakeListings()
        ..boardPages.add(<Listing>[
          make(id: 'a', condition: ListingCondition.isNew),
          make(id: 'b', condition: ListingCondition.used),
          make(id: 'c', condition: ListingCondition.isNew),
        ]);
      final ListingsCubit cubit = ListingsCubit(
        listingsFirestore: data,
        notificationsFirestore: _SilentNotifications(),
      );

      await cubit.loadBoard(condition: ListingCondition.used);
      final ListingsBoardState state = cubit.state as ListingsBoardState;
      expect(state.listings.map((Listing l) => l.id), <String>['b']);
      expect(cubit.board.length, 3,
          reason: 'the server page is kept whole so the chip can be re-applied '
              'without a second billed read');
      expect(state.condition, ListingCondition.used,
          reason: 'the chip must be carried on the state it produced, so a '
              'page arriving late is recognised as stale');
    });

    test('the price window is a server range under a price sort only', () async {
      // Firestore allows one range field, and it must be the first ordering.
      // Under the date sort `date` owns it, so the window is applied to the
      // fetched page instead — the same split `listings.ts` makes.
      final _FakeListings data = _FakeListings()
        ..boardPages.add(<Listing>[make(id: 'cheap', price: 50), make(id: 'dear', price: 5000)])
        ..boardPages.add(<Listing>[make(id: 'cheap', price: 50)]);
      final ListingsCubit cubit = ListingsCubit(
        listingsFirestore: data,
        notificationsFirestore: _SilentNotifications(),
      );

      await cubit.loadBoard(priceMin: 100);
      expect(data.priceMinAsked.last, isNull,
          reason: 'a range on price cannot ride the date ordering');
      expect((cubit.state as ListingsBoardState).listings.map((Listing l) => l.id),
          <String>['dear']);

      await cubit.loadBoard(sort: ListingSort.cheapest);
      expect(data.priceMinAsked.last, 100);
    });

    test('a listing with no price is excluded by a window, not led by it',
        () async {
      // «السعر عند الطلب» is stored as 0. Treated as cheap it would head every
      // ascending list and pass every «من ١٠٠» window.
      final _FakeListings data = _FakeListings()
        ..boardPages.add(<Listing>[
          make(id: 'onRequest', price: 0),
          make(id: 'priced', price: 500),
        ]);
      final ListingsCubit cubit = ListingsCubit(
        listingsFirestore: data,
        notificationsFirestore: _SilentNotifications(),
      );

      await cubit.loadBoard(priceMin: 1, priceMax: 100000);
      expect((cubit.state as ListingsBoardState).listings.map((Listing l) => l.id),
          <String>['priced']);
    });

    test('a filter tapped mid-fetch takes effect rather than being swallowed',
        () async {
      // The bug this pins: with the in-flight guard written first, the method
      // returned before the field was assigned, so the chip did not take, the
      // list did not change, and nothing said why.
      final _FakeListings data = _FakeListings()
        ..boardPages.add(<Listing>[make(id: 'sale')])
        ..boardPages.add(<Listing>[make(id: 'rent')])
        ..hold = true;
      final ListingsCubit cubit = ListingsCubit(
        listingsFirestore: data,
        notificationsFirestore: _SilentNotifications(),
      );

      final Future<void> first = cubit.loadBoard();
      // Tapped while the first page is still in flight.
      await cubit.loadBoard(offerGroup: ListingOfferGroup.rent);
      expect(cubit.boardOfferGroup, ListingOfferGroup.rent,
          reason: 'the chip must take immediately, before any await');

      data.release();
      await first;
      await Future<void>.delayed(Duration.zero);

      expect(data.offerGroupsAsked.last, ListingOfferGroup.rent,
          reason: 'the abandoned page must be refetched under the new filter');
    });

    test('the date window is dropped under a price sort', () async {
      // `date` is no longer the first ordering there, so Firestore refuses a
      // range on it. Sending it anyway is a query that always errors.
      final _FakeListings data = _FakeListings()
        ..boardPages.add(<Listing>[make(id: 'a')])
        ..boardPages.add(<Listing>[make(id: 'a')]);
      final ListingsCubit cubit = ListingsCubit(
        listingsFirestore: data,
        notificationsFirestore: _SilentNotifications(),
      );

      await cubit.loadBoard(since: const PostedSince(7, 'آخر أسبوع'));
      expect(data.postedAfterAsked.last, isNotNull);

      await cubit.loadBoard(sort: ListingSort.cheapest);
      expect(data.postedAfterAsked.last, isNull);
    });

    test('a group filter expands to its leaf keys, capped at ten', () async {
      final ListingGroup group = ListingGroup.values.firstWhere(
          (ListingGroup g) => typesInGroup(g).length > 1);
      final _FakeListings data = _FakeListings()
        ..boardPages.add(<Listing>[make(id: 'a')]);
      final ListingsCubit cubit = ListingsCubit(
        listingsFirestore: data,
        notificationsFirestore: _SilentNotifications(),
      );

      await cubit.loadBoard(category: group.name);
      final List<String> asked = data.categoriesAsked.last;
      expect(asked.length, greaterThan(1));
      expect(asked.length, lessThanOrEqualTo(10),
          reason: 'an `in` beside an `array-contains` runs one query per value');
      expect(asked, everyElement(isIn(kListingTypes.keys)));
    });

    test('a failure is never cached, so a retry actually retries', () async {
      final _FakeListings data = _FakeListings()..throwNext = true;
      final ListingsCubit cubit = ListingsCubit(
        listingsFirestore: data,
        notificationsFirestore: _SilentNotifications(),
      );

      await cubit.loadBoard();
      expect((cubit.state as ListingsBoardState).error, isNotNull);

      data.boardPages.add(<Listing>[make(id: 'a')]);
      await cubit.loadBoard();
      expect((cubit.state as ListingsBoardState).listings.length, 1);
    });
  });

  group('«عروضي»', () {
    test('a guest is told there is nothing rather than asked for a query',
        () async {
      final _FakeListings data = _FakeListings();
      final ListingsCubit cubit = ListingsCubit(
        listingsFirestore: data,
        notificationsFirestore: _SilentNotifications(),
      );

      await cubit.loadMine();
      expect((cubit.state as MyListingsState).isEmpty, isTrue);
      expect(data.mineCalls, 0, reason: 'a guest must cost no read at all');
    });

    test('signing in as somebody else clears the previous list', () async {
      final _FakeListings data = _FakeListings()
        ..minePages.add(<Listing>[make(id: 'a')]);
      final ListingsCubit cubit = ListingsCubit(
        listingsFirestore: data,
        notificationsFirestore: _SilentNotifications(),
      );

      cubit.bind('+966500000001');
      await cubit.loadMine();
      expect(cubit.mine.length, 1);

      cubit.bind('+966500000002');
      expect(cubit.mine, isEmpty,
          reason: 'one account must never see another account\'s listings');
    });

    test('a publish shows immediately and is capped per seller', () async {
      final _FakeListings data = _FakeListings();
      final ListingsCubit cubit = ListingsCubit(
        listingsFirestore: data,
        notificationsFirestore: _SilentNotifications(),
      );
      cubit.bind('+966500000001');

      for (int i = 0; i < ListingsCubit.maxPendingPerUser; i++) {
        final String? id = await cubit.publish(make(id: '', status: ListingStatus.pending));
        expect(id, isNotNull);
      }
      expect(cubit.myPendingCount, ListingsCubit.maxPendingPerUser);

      final String? refused =
          await cubit.publish(make(id: '', status: ListingStatus.pending));
      expect(refused, isNull);
      expect((cubit.state as ListingsActionFailureState).error,
          'too-many-pending');
    });

    test('a publish always goes in pending, whatever it was handed', () async {
      final _FakeListings data = _FakeListings();
      final ListingsCubit cubit = ListingsCubit(
        listingsFirestore: data,
        notificationsFirestore: _SilentNotifications(),
      );
      cubit.bind('+966500000001');

      await cubit.publish(make(id: '', status: ListingStatus.approved));
      expect(data.published.single['status'], ListingStatus.pending.name,
          reason: 'the review gate is the whole feature');
    });
  });

  group('the review queue', () {
    test('a non-admin cannot decide, and does not even try', () async {
      final _FakeListings data = _FakeListings();
      final ListingsCubit cubit = ListingsCubit(
        listingsFirestore: data,
        notificationsFirestore: _SilentNotifications(),
      );
      cubit.bind('+966500000009');

      final bool ok = await cubit.decide(
        listing: make(id: 'a'),
        status: ListingStatus.approved,
      );
      expect(ok, isFalse);
      expect(data.decisions, isEmpty);
      expect((cubit.state as ListingsActionFailureState).error, 'not-admin');
    });

    test('an approval stamps a run counted from the decision, a refusal none',
        () async {
      final _FakeListings data = _FakeListings();
      final ListingsCubit cubit = ListingsCubit(
        listingsFirestore: data,
        notificationsFirestore: _SilentNotifications(),
      );
      cubit.bind('+966559020008'); // a real moderator

      await cubit.decide(listing: make(id: 'a'), status: ListingStatus.approved);
      expect(data.decisions.single['expiresAt'], isNotNull);
      expect(data.decisions.single['reviewedBy'], '+966559020008',
          reason: 'onListingDecided trusts this field to name the decider');

      data.decisions.clear();
      await cubit.decide(
        listing: make(id: 'b'),
        status: ListingStatus.rejected,
        note: 'الصور غير واضحة',
      );
      expect(data.decisions.single['expiresAt'], isNull);
    });

    test('a decided listing leaves the queue it no longer belongs to',
        () async {
      final _FakeListings data = _FakeListings()
        ..statusPages.add(<Listing>[
          make(id: 'a', status: ListingStatus.pending),
          make(id: 'b', status: ListingStatus.pending),
        ]);
      final ListingsCubit cubit = ListingsCubit(
        listingsFirestore: data,
        notificationsFirestore: _SilentNotifications(),
      );
      cubit.bind('+966559020008');

      await cubit.loadAdmin();
      expect(cubit.adminListings.length, 2);

      await cubit.decide(
        listing: cubit.adminListings.first,
        status: ListingStatus.approved,
      );
      expect(cubit.adminListings.map((Listing l) => l.id), <String>['b']);
    });

    test('marking sold does not send the listing back for review', () async {
      final _FakeListings data = _FakeListings();
      final ListingsCubit cubit = ListingsCubit(
        listingsFirestore: data,
        notificationsFirestore: _SilentNotifications(),
      );
      cubit.bind('+966500000001');

      await cubit.setAvailability(make(id: 'a'),
          dealStatus: ListingDealStatus.sold);
      expect(data.availability.single['dealStatus'],
          ListingDealStatus.sold.name);
      expect(data.contentUpdates, isEmpty,
          reason: 'an admin must not be needed to mark a load of cement sold');
    });
  });
}

/// A `ListingsFirestore` that records what it was asked and answers from a
/// queue of prepared pages.
class _FakeListings implements ListingsFirestore {
  final List<List<Listing>> boardPages = <List<Listing>>[];
  final List<List<Listing>> minePages = <List<Listing>>[];
  final List<List<Listing>> statusPages = <List<Listing>>[];

  final List<ListingOfferGroup> offerGroupsAsked = <ListingOfferGroup>[];
  final List<List<String>> categoriesAsked = <List<String>>[];
  final List<String?> postedAfterAsked = <String?>[];
  final List<num?> priceMinAsked = <num?>[];

  final List<Map<String, dynamic>> published = <Map<String, dynamic>>[];
  final List<Map<String, dynamic>> decisions = <Map<String, dynamic>>[];
  final List<Map<String, dynamic>> availability = <Map<String, dynamic>>[];
  final List<String> contentUpdates = <String>[];

  int mineCalls = 0;
  bool throwNext = false;

  /// Holds the next board fetch open, so a filter can be tapped mid-flight.
  bool hold = false;
  final List<void Function()> _held = <void Function()>[];

  void release() {
    hold = false;
    for (final void Function() r in _held) {
      r();
    }
    _held.clear();
  }

  int _boardIndex = 0;
  int _mineIndex = 0;
  int _statusIndex = 0;

  ListingsPage _page(List<Listing> rows) => ListingsPage(
        listings: rows,
        cursor: null,
        exhausted: true,
      );

  @override
  Future<ListingsPage> fetchBoard({
    required ListingOfferGroup offerGroup,
    String place = '',
    String district = '',
    List<String> categories = const <String>[],
    String? postedAfter,
    ListingSort sort = ListingSort.newest,
    num? priceMin,
    num? priceMax,
    DocumentSnapshot<Map<String, dynamic>>? startAfter,
    int? limit,
  }) async {
    offerGroupsAsked.add(offerGroup);
    categoriesAsked.add(categories);
    postedAfterAsked.add(postedAfter);
    priceMinAsked.add(priceMin);

    if (hold) {
      await Future<void>(() {});
      await _wait();
    }
    if (throwNext) {
      throwNext = false;
      throw StateError('unavailable');
    }
    if (_boardIndex >= boardPages.length) return _page(<Listing>[]);
    return _page(boardPages[_boardIndex++]);
  }

  Future<void> _wait() {
    if (!hold) return Future<void>.value();
    final Completer<void> gate = Completer<void>();
    _held.add(() {
      if (!gate.isCompleted) gate.complete();
    });
    return gate.future;
  }

  @override
  Future<ListingsPage> fetchStrip({int? limit}) async => _page(<Listing>[]);

  @override
  Future<ListingsPage> fetchMine(
    String phone, {
    DocumentSnapshot<Map<String, dynamic>>? startAfter,
    int? limit,
  }) async {
    mineCalls++;
    if (_mineIndex >= minePages.length) return _page(<Listing>[]);
    return _page(minePages[_mineIndex++]);
  }

  @override
  Future<ListingsPage> fetchByStatus(
    ListingStatus status, {
    DocumentSnapshot<Map<String, dynamic>>? startAfter,
    int? limit,
  }) async {
    if (_statusIndex >= statusPages.length) return _page(<Listing>[]);
    return _page(statusPages[_statusIndex++]);
  }

  @override
  Future<Listing?> fetchOne(String id) async => null;

  @override
  Future<Listing?> fetchByLegacySlug(String slug) async => null;

  @override
  Future<String> publish(Listing listing) async {
    final Map<String, dynamic> data = listing.toJson();
    data['status'] = ListingStatus.pending.name;
    published.add(data);
    return 'id${published.length}';
  }

  @override
  Future<void> updateContent(Listing listing) async {
    contentUpdates.add(listing.id);
  }

  @override
  Future<void> setAvailability(
    String id, {
    bool? isActive,
    ListingDealStatus? dealStatus,
  }) async {
    availability.add(<String, dynamic>{
      'id': id,
      'isActive': isActive,
      'dealStatus': dealStatus?.name,
    });
  }

  @override
  Future<void> decide({
    required String id,
    required ListingStatus status,
    required String reviewedBy,
    required String reviewedAt,
    String reviewNote = '',
    String? expiresAt,
  }) async {
    decisions.add(<String, dynamic>{
      'id': id,
      'status': status.name,
      'reviewedBy': reviewedBy,
      'reviewedAt': reviewedAt,
      'reviewNote': reviewNote,
      'expiresAt': expiresAt,
    });
  }

  @override
  Future<void> remove(String id) async {}

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// Swallows the admin doorbell — its failure must never fail a publish, and
/// that is tested by the publish tests passing without a Firebase app.
class _SilentNotifications implements NotificationsFirestore {
  @override
  Future<int> createEventForMany({
    required Iterable<String> recipients,
    required dynamic event,
    String? excludePhone,
  }) async =>
      0;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}
