// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Where the server holds the block list (an API build), the boards leave a blocked person's rows
// out on the server, for a caller who signs the request, and no row carries a phone for the device
// to match — so a list read before the server's list moved is read again: when M2 or M3 takes a
// change, when a sync brings one made elsewhere, and when another account's list is loaded (a
// sign-in, which restarts nothing). What moves the signal and what does not; and which lists each
// cubit reads again, from the first page with its filters, behind a read still out.
import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/listings/market_ranges.dart';
import 'package:real_state/data/properties/board_ranges.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/blocked_remote.dart';
import 'package:real_state/data/api/content_ref.dart';
import 'package:real_state/data/api/contractors_reads.dart';
import 'package:real_state/data/api/ideas_reads.dart';
import 'package:real_state/data/api/listings_reads.dart';
import 'package:real_state/data/api/properties_reads.dart';
import 'package:real_state/data/api/requests_reads.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/idea_model.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/properties/property_schema.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/moderation/blocked_users.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:real_state/data/api/page.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160053';
const String _other = '+966552160054';

const String _a = '01a0c1d2-0000-7000-8000-0000000000a1';
const String _b = '01a0c1d2-0000-7000-8000-0000000000a2';

/// M1–M3 as the store sees them: [list] is the server's, every call is recorded, and a call can be
/// held open ([hold], or one call by name in [holds]), failed ([down]) or refused for good ([refused]).
class _Server implements BlockedRemote {
  @override
  Future<String> blockByContent(ContentRef content) async => throw UnimplementedError('this test blocks by account only');

  final List<BlockedAccount> list = <BlockedAccount>[];
  final List<String> calls = <String>[];
  final Set<String> refused = <String>{};
  final Map<String, Completer<void>> holds = <String, Completer<void>>{};
  bool down = false;
  Completer<void>? hold;

  Future<void> _turn(String call) async {
    calls.add(call);
    if (hold != null) await hold!.future;
    if (holds[call] != null) await holds[call]!.future;
    if (down) throw const ApiException(0, 'network');
  }

  @override
  Future<List<BlockedAccount>> fetchBlocked(String ownerPhone) async {
    final List<BlockedAccount> read = List<BlockedAccount>.of(list);
    await _turn('GET');
    return read;
  }

  @override
  Future<void> block({required String ownerPhone, required String blockedId}) async {
    await _turn('PUT $blockedId');
    if (refused.contains(blockedId)) throw BlockRefused(blockedId);
    if (!list.any((BlockedAccount a) => a.id == blockedId)) list.insert(0, BlockedAccount(blockedId));
  }

  @override
  Future<void> unblock({required String ownerPhone, required String blockedId}) async {
    await _turn('DELETE $blockedId');
    list.removeWhere((BlockedAccount a) => a.id == blockedId);
  }
}

/// C1, both orders: each request recorded; one row each with the [phone] given, or none ([empty]:
/// everyone on it blocked); a read can be held open ([hold]), say there is more ([more]), or fail ([down]).
class _Contractors implements ContractorsReads {
  final List<String> asked = <String>[];
  String phone = '';
  bool empty = false;
  bool more = false;
  bool down = false;
  Completer<void>? hold;

  @override
  Future<QueryPage> paginateAllWorkers({bool? reset, String? service, String? location, bool? byRating, int? limit, bool? verifiedOnly, double? minRating}) async {
    asked.add('reset=$reset service=$service location=$location byRating=$byRating');
    if (hold != null) await hold!.future;
    if (down) throw const ApiException(0, 'network');
    return QueryPage(<PageRow>[
      if (!empty) PageRow(id: 'w', data: <String, dynamic>{'name': 'مقاول', 'phone': phone, 'apiId': _a}),
    ], exhausted: !more);
  }

  @override
  Future<UserModel?> fetchProfile(String address) async => null;

  @override
  Future<ReviewsPage> fetchReviews(String address, {PageCursor? startAfter}) async => ReviewsPage.end;

  @override
  Future<PortfolioPage> fetchPortfolio(String address, {PageCursor? startAfter}) async => PortfolioPage.end;
}

/// C7: each request recorded; a read can be held open ([hold]); a page can hold nothing ([empty]); every read
/// after the [failFrom]th fails, and a page can say there is more ([more]).
class _Ideas implements IdeasReads {
  final List<String> asked = <String>[];
  Completer<void>? hold;
  bool empty = false;
  bool more = false;
  int? failFrom;

  @override
  Future<IdeasPage> paginateIdeas({bool? reset, String? trade, String? city, int? limit}) async {
    asked.add('reset=$reset trade=$trade city=$city');
    if (hold != null) await hold!.future;
    if (failFrom != null && asked.length > failFrom!) throw const ApiException(0, 'network');
    return IdeasPage(<IdeaPhoto>[
      if (!empty)
        IdeaPhoto(
          imageUrl: 'https://files.example.invalid/ideas/p${asked.length}.webp', title: 'مطبخ', note: '',
          contractorPhone: '', contractorName: 'مقاول', contractorImageUrl: '', contractorLocation: 'الخرج',
          portfolioId: 'p${asked.length}'),
    ], exhausted: !more);
  }
}

/// D1: each request recorded; a page can hold nothing ([empty]).
class _Board implements RequestsReads {
  final List<String> asked = <String>[];
  bool empty = false;

  @override
  Future<QueryPage> fetchBoard(
      {bool reset = false, AskedServiceFilter filter = AskedServiceFilter.open, String? postedAfter, List<String> trades = const <String>[]}) async {
    asked.add('reset=$reset filter=${filter.name} trades=${trades.join(',')}');
    return QueryPage(<PageRow>[
      if (!empty)
        const PageRow(id: 'r', data: <String, dynamic>{
        'apiId': _b, 'customerName': '', 'customerImageUrl': '', 'customerPhone': '', 'serviceDetails': 'ترميم مطبخ',
        'date': '2026-09-24T10:00:00.000Z', 'location': 'الرياض', 'isOpen': true, 'status': 'open',
        'services': <String>['سباكة'],
      }),
    ], exhausted: true);
  }

  @override
  Future<AskedService?> fetchOne(String idOrSlug) async => null;

  @override
  Future<bool> recordView(AskedService project) async => true;
}

Property _row(String id) => Property.fromJson(<String, dynamic>{
      'ownerPhone': '', 'ownerName': 'معلن', 'title': 'فيلا واسعة في حي النرجس', 'description': 'أربع غرف ومجلس',
      'advertiserRole': 'owner', 'propertyType': 'villa', 'offerType': 'sale', 'city': 'الرياض', 'district': 'النرجس',
      'area': 400, 'price': 1800000, 'images': <String>['https://files.example.invalid/a.webp'],
      'date': '2026-09-24 10:00:00.000000', 'expiresAt': '', 'status': 'approved', 'isActive': true,
    }, id: id);

/// G1 and G2: each request recorded; either can be held open.
class _Properties implements PropertiesReads {
  final List<String> asked = <String>[];
  Completer<void>? holdStrip;
  Completer<void>? holdBoard;

  @override
  Future<PropertiesPage> fetchStrip({int? limit}) async {
    asked.add('strip');
    if (holdStrip != null) await holdStrip!.future;
    return PropertiesPage(properties: <Property>[_row('s')], cursor: null, exhausted: true);
  }

  @override
  Future<PropertiesPage> fetchBoard({
    required PropertyOfferGroup offerGroup,
    String place = '',
    String district = '',
    List<String> propertyTypes = const <String>[],
    String? postedAfter,
    PropertySort sort = PropertySort.newest,
    BoardRanges ranges = BoardRanges.none,
    TypeSpecFilters specs = TypeSpecFilters.none,
    PageCursor? startAfter,
    int? limit,
  }) async {
    asked.add('board ${offerGroup.name} place=$place from=${startAfter == null ? 'top' : 'cursor'}');
    if (holdBoard != null) await holdBoard!.future;
    return PropertiesPage(properties: <Property>[_row('b')], cursor: const PageCursor('next'), exhausted: false);
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

Listing _listing(String id) => Listing.fromJson(<String, dynamic>{
      'ownerPhone': '', 'ownerName': 'مورد', 'contactPhone': '', 'title': 'حديد تسليح', 'description': 'وصف',
      'category': 'cement', 'offerType': 'sale', 'condition': 'new', 'city': 'الرياض', 'images': <String>[], 'price': 100,
      'quantity': 5, 'date': '2026-09-24 10:00:00.000000', 'expiresAt': '', 'status': 'approved', 'isActive': true,
    }, id: id);

/// H1 and H2: each request recorded; either can be held open.
class _Listings implements ListingsReads {
  final List<String> asked = <String>[];
  Completer<void>? holdStrip;
  Completer<void>? holdBoard;

  @override
  Future<ListingsPage> fetchStrip({int? limit}) async {
    asked.add('strip');
    if (holdStrip != null) await holdStrip!.future;
    return ListingsPage(listings: <Listing>[_listing('s')], cursor: null, exhausted: true);
  }

  @override
  Future<ListingsPage> fetchBoard({
    required ListingOfferGroup offerGroup,
    String place = '',
    String district = '',
    List<String> categories = const <String>[],
    String? postedAfter,
    ListingSort sort = ListingSort.newest,
    ListingCondition? condition,
    MarketRanges ranges = MarketRanges.none,
    PageCursor? startAfter,
    int? limit,
  }) async {
    asked.add('board ${offerGroup.name} place=$place from=${startAfter == null ? 'top' : 'cursor'}');
    if (holdBoard != null) await holdBoard!.future;
    return ListingsPage(listings: <Listing>[_listing('b${asked.length}')], cursor: const PageCursor('next'), exhausted: false);
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// Every move of [store]'s signal, by its value.
List<int> _moves(BlockedUsers store) {
  final List<int> moves = <int>[];
  store.serverListChanged.addListener(() => moves.add(store.serverListChanged.value));
  return moves;
}

void main() {
  setUp(() => SharedPreferences.setMockInitialValues(<String, Object>{}));

  group('THE SIGNAL: serverListChanged moves when the list the server answers by does', () {
    late _Server server;
    late BlockedUsers store;
    setUp(() async {
      server = _Server();
      store = BlockedUsers(remote: server);
      await store.load(owner: _me);
    });

    test('A CHANGE THE SERVER TOOK moves it — once per queue, after the last send queued has answered', () async {
      final List<int> moves = _moves(store);
      await store.block(_a, ownerPhone: _me);
      expect(moves, hasLength(1), reason: 'M2 took the block');

      // An unblock out, and its «تراجع» queued behind it: one move, not one between the two.
      server.hold = Completer<void>();
      final Future<void> unblocked = store.unblock(_a, ownerPhone: _me);
      await pumpEventQueue();
      expect(server.calls.last, 'DELETE $_a', reason: 'the unblock is out');
      final Future<void> again = store.block(_a, ownerPhone: _me);
      await pumpEventQueue();
      expect(moves, hasLength(1), reason: 'nothing has answered yet');
      server.hold!.complete();
      await Future.wait(<Future<void>>[unblocked, again]);
      expect(server.calls, <String>['PUT $_a', 'DELETE $_a', 'PUT $_a']);
      expect(moves, hasLength(2));
    });

    test('A CHANGE NOT TAKEN does not move it — the server down, or the change refused for good', () async {
      final List<int> moves = _moves(store);
      server.down = true;
      await store.block(_a, ownerPhone: _me);
      server
        ..down = false
        ..refused.add(_b);
      await store.block(_b, ownerPhone: _me);
      expect(server.calls, <String>['PUT $_a', 'PUT $_b']);
      expect(moves, isEmpty);
    });

    test('A SYNC that brings a block made elsewhere moves it; one that brings a name alone, or nothing new, does not', () async {
      final List<int> moves = _moves(store);
      server.list.add(const BlockedAccount(_a));
      await store.syncFromServer(_me, force: true);
      expect(moves, hasLength(1));
      await store.syncFromServer(_me, force: true);
      expect(moves, hasLength(1), reason: 'the same list');
      server.list
        ..clear()
        ..add(const BlockedAccount(_a, name: 'مؤسسة الاختبار'));
      await store.syncFromServer(_me, force: true);
      expect(store.nameOf(_a), 'مؤسسة الاختبار', reason: 'the sync was taken, or this proves nothing');
      expect(moves, hasLength(1), reason: 'a name moves no row');
      server.list.clear();
      await store.syncFromServer(_me, force: true);
      expect(moves, hasLength(2), reason: 'a block lifted elsewhere');
    });

    test("ANOTHER ACCOUNT'S LIST moves it — a sign-in, which restarts nothing; the same list loaded again does not, nor the guest's, whose every switch restarts the app", () async {
      final List<int> moves = _moves(store);
      await store.load(owner: _me);
      expect(moves, isEmpty);
      await store.load(owner: _other);
      expect(moves, hasLength(1));
      await store.load();
      expect(moves, hasLength(1), reason: "a sign-out: the cubits a re-read would answer into are closed a moment later");
      await store.load(owner: _me);
      expect(moves, hasLength(2), reason: 'from the guest, a sign-in');
    });

    test("A SEND THAT ANSWERS ON ANOTHER ACCOUNT'S LIST does not move it again", () async {
      final List<int> moves = _moves(store);
      server.hold = Completer<void>();
      final Future<void> blocked = store.block(_a, ownerPhone: _me);
      await pumpEventQueue();
      await store.load(owner: _other);
      expect(moves, hasLength(1), reason: 'the switch');
      server.hold!.complete();
      await blocked;
      expect(server.calls, <String>['PUT $_a']);
      expect(moves, hasLength(1));

      // Nor is it carried over to this account's next send, which the server does not take.
      server
        ..hold = null
        ..down = true;
      await store.block(_b, ownerPhone: _other);
      expect(server.calls, <String>['PUT $_a', 'PUT $_b']);
      expect(moves, hasLength(1));
    });

    test("A CHANGE TAKEN BEFORE A SWITCH, its queue not yet answered, is not told on the next account's", () async {
      final List<int> moves = _moves(store);
      server.holds['PUT $_b'] = Completer<void>();
      final Future<void> first = store.block(_a, ownerPhone: _me);
      final Future<void> second = store.block(_b, ownerPhone: _me);
      await pumpEventQueue();
      expect(server.calls, <String>['PUT $_a', 'PUT $_b'], reason: 'the first taken, the second out');
      expect(moves, isEmpty, reason: 'the queue has not answered');

      await store.load(owner: _other);
      expect(moves, hasLength(1), reason: 'the switch');
      server.holds['PUT $_b']!.complete();
      await Future.wait(<Future<void>>[first, second]);

      server.down = true;
      await store.block(_a, ownerPhone: _other);
      expect(server.calls.last, 'PUT $_a', reason: "the next account's send went, and was not taken");
      expect(moves, hasLength(1));
    });
  });

  group('THE LISTS, read again when it moves', () {
    late _Server server;
    setUp(() async {
      server = _Server();
      BlockedUsers.instance.remoteForTesting = server;
      await BlockedUsers.instance.load(owner: _me);
    });

    UsersCubit users(_Contractors c, _Ideas i, _Board b) => UsersCubit()
      ..contractorsReads = c
      ..ideasReads = i
      ..requestsReads = b;

    Future<void> loadAll(UsersCubit cubit) async {
      await cubit.paginateAllWorkersByServiceAndLocation(location: 'الخرج', service: 'سباكة', reset: true);
      await cubit.paginateAllWorkersByRatings(true);
      await cubit.paginateAllAskedServices(filter: AskedServiceFilter.open, trades: <String>['سباكة'], reset: true);
      await cubit.paginateIdeas(trade: 'دهانات', city: 'الخرج', reset: true);
    }

    test('THE DIRECTORY, THE TOP-RATED ROW, THE PROJECTS BOARD AND THE GALLERY, loaded, are each read again from the first page with their filters when the server takes a block', () async {
      final _Contractors c = _Contractors();
      final _Ideas i = _Ideas();
      final _Board b = _Board();
      final UsersCubit cubit = users(c, i, b);
      await loadAll(cubit);
      expect(<int>[c.asked.length, b.asked.length, i.asked.length], <int>[2, 1, 1]);
      c.asked.clear();
      b.asked.clear();
      i.asked.clear();

      await BlockedUsers.instance.block(_a, ownerPhone: _me);
      await pumpEventQueue();
      expect(server.calls, <String>['PUT $_a']);
      expect(c.asked, unorderedEquals(<String>[
        'reset=true service=سباكة location=الخرج byRating=null',
        'reset=true service=null location=null byRating=true',
      ]));
      expect(b.asked, <String>['reset=true filter=open trades=سباكة']);
      expect(i.asked, <String>['reset=true trade=دهانات city=الخرج']);
      await cubit.close();
    });

    test('NOTHING LOADED, nothing read; a block not taken reads nothing; a closed cubit hears nothing', () async {
      final _Contractors c = _Contractors();
      final _Ideas i = _Ideas();
      final _Board b = _Board();
      final UsersCubit idle = users(c, i, b);
      await BlockedUsers.instance.block(_a, ownerPhone: _me);
      await pumpEventQueue();
      expect(<int>[c.asked.length, b.asked.length, i.asked.length], <int>[0, 0, 0]);

      await loadAll(idle);
      c.asked.clear();
      b.asked.clear();
      i.asked.clear();
      server.down = true;
      await BlockedUsers.instance.block(_b, ownerPhone: _me);
      await pumpEventQueue();
      expect(<int>[c.asked.length, b.asked.length, i.asked.length], <int>[0, 0, 0], reason: 'the server has not taken it');

      server.down = false;
      await idle.close();
      await BlockedUsers.instance.unblock(_a, ownerPhone: _me);
      await pumpEventQueue();
      expect(server.calls.last, 'DELETE $_a', reason: 'M3 took the unblock, or this proves nothing');
      expect(<int>[c.asked.length, b.asked.length, i.asked.length], <int>[0, 0, 0]);
    });

    test('A READ STILL OUT when the server takes the block — which may have been answered before it — is followed by another', () async {
      final _Ideas i = _Ideas()..hold = Completer<void>();
      final UsersCubit cubit = users(_Contractors(), i, _Board());
      final Future<void> first = cubit.paginateIdeas(reset: true);
      await pumpEventQueue();
      await BlockedUsers.instance.block(_a, ownerPhone: _me);
      i.hold!.complete();
      await first;
      await pumpEventQueue();
      expect(i.asked, <String>['reset=true trade=null city=null', 'reset=true trade=null city=null']);
      await cubit.close();
    });

    test('A SIGN-IN reads again what was read as a guest: the boards now answer the account by its blocks', () async {
      await BlockedUsers.instance.load();
      final _Contractors c = _Contractors();
      final _Ideas i = _Ideas();
      final _Board b = _Board();
      final UsersCubit cubit = users(c, i, b);
      await loadAll(cubit);
      c.asked.clear();
      b.asked.clear();
      i.asked.clear();
      await BlockedUsers.instance.load(owner: _me);
      await pumpEventQueue();
      expect(<int>[c.asked.length, b.asked.length, i.asked.length], <int>[2, 1, 1]);
      await cubit.close();
    });

    test('A LIST READ EMPTY — every row of it somebody the caller blocked — is read again when the list moves', () async {
      final _Contractors c = _Contractors()..empty = true;
      final _Ideas i = _Ideas()..empty = true;
      final _Board b = _Board()..empty = true;
      final UsersCubit cubit = users(c, i, b);
      await BlockedUsers.instance.block(_a, ownerPhone: _me);
      await loadAll(cubit);
      expect(<int>[cubit.workers.length, cubit.workersByRating.length, cubit.askedServices.length, cubit.ideas.length],
          <int>[0, 0, 0, 0], reason: 'each list read, and empty: the one person on it blocked');
      c.asked.clear();
      b.asked.clear();
      i.asked.clear();

      await BlockedUsers.instance.unblock(_a, ownerPhone: _me);
      await pumpEventQueue();
      expect(server.calls.last, 'DELETE $_a', reason: 'M3 took the unblock, or this proves nothing');
      expect(<int>[c.asked.length, b.asked.length, i.asked.length], <int>[2, 1, 1]);
      await cubit.close();
    });

    test('A DIRECTORY LEFT is not read again when the list moves; opened again, it is read afresh', () async {
      final _Contractors c = _Contractors();
      final UsersCubit cubit = users(c, _Ideas(), _Board());
      await cubit.paginateAllWorkersByServiceAndLocation(location: 'الخرج', service: 'سباكة', reset: true);
      cubit.resetWorkersWhenDisposeWorkersPage();
      c.asked.clear();
      await BlockedUsers.instance.block(_a, ownerPhone: _me);
      await pumpEventQueue();
      expect(server.calls, <String>['PUT $_a']);
      expect(c.asked, isEmpty);
      await cubit.close();
    });

    test('A FILTER CHOSEN WHILE A PAGE IS OUT runs first, and the read again follows it with that filter', () async {
      final _Contractors c = _Contractors()..more = true;
      final UsersCubit cubit = users(c, _Ideas(), _Board());
      await cubit.paginateAllWorkersByServiceAndLocation(location: 'الخرج', service: 'سباكة', reset: true);
      c
        ..asked.clear()
        ..hold = Completer<void>();
      final Completer<void> hold = c.hold!;
      final Future<void> nextPage = cubit.paginateAllWorkersByServiceAndLocation(location: 'الخرج', service: 'سباكة');
      await pumpEventQueue();
      final Future<void> chosen =
          cubit.paginateAllWorkersByServiceAndLocation(location: 'الخرج', service: 'كهرباء', reset: true);
      await pumpEventQueue();
      await BlockedUsers.instance.block(_a, ownerPhone: _me);
      c.hold = null;
      hold.complete();
      await Future.wait(<Future<void>>[nextPage, chosen]);
      await pumpEventQueue();
      expect(c.asked, <String>[
        'reset=false service=سباكة location=الخرج byRating=null',
        'reset=true service=كهرباء location=الخرج byRating=null',
        'reset=true service=كهرباء location=الخرج byRating=null',
      ]);
      await cubit.close();
    });

    test('A LIST STILL SHOWING ROWS WHOSE LAST READ FAILED is read again when the list moves — the failure drops its read mark, not its rows', () async {
      final _Contractors c = _Contractors()..more = true;
      final _Ideas i = _Ideas()
        ..more = true
        ..failFrom = 1;
      final UsersCubit cubit = users(c, i, _Board());
      await cubit.paginateAllWorkersByServiceAndLocation(location: 'الخرج', service: 'سباكة', reset: true);
      c.down = true;
      await cubit.paginateAllWorkersByServiceAndLocation(location: 'الخرج', service: 'سباكة');
      // The gallery's first load: a photograph from round one, round two failing.
      await cubit.paginateIdeas(reset: true, minPhotos: 3);
      expect(<int>[cubit.workers.length, cubit.ideas.length], <int>[1, 1], reason: 'rows on screen, the last read failed');
      expect(i.asked, hasLength(2), reason: 'the second round was asked and failed');
      c
        ..down = false
        ..asked.clear();
      i
        ..failFrom = null
        ..more = false
        ..asked.clear();

      await BlockedUsers.instance.block(_a, ownerPhone: _me);
      await pumpEventQueue();
      expect(c.asked, <String>['reset=true service=سباكة location=الخرج byRating=null']);
      expect(i.asked, <String>['reset=true trade=null city=null']);
      await cubit.close();
    });

    test('A DIRECTORY LEFT WHILE ITS READ AGAIN WAITS for a read out is not read again', () async {
      final _Contractors c = _Contractors()..more = true;
      final UsersCubit cubit = users(c, _Ideas(), _Board());
      await cubit.paginateAllWorkersByServiceAndLocation(location: 'الخرج', service: 'سباكة', reset: true);
      c
        ..asked.clear()
        ..hold = Completer<void>();
      final Completer<void> hold = c.hold!;
      final Future<void> nextPage = cubit.paginateAllWorkersByServiceAndLocation(location: 'الخرج', service: 'سباكة');
      await pumpEventQueue();
      await BlockedUsers.instance.block(_a, ownerPhone: _me);
      cubit.resetWorkersWhenDisposeWorkersPage();
      c.hold = null;
      hold.complete();
      await nextPage;
      await pumpEventQueue();
      expect(c.asked, <String>['reset=false service=سباكة location=الخرج byRating=null'], reason: 'the page out, and nothing after');
      await cubit.close();
    });

    PropertiesCubit properties(_Properties r) =>
        PropertiesCubit(propertiesReads: r)..bind('');

    test('THE STRIP AND THE BOARD, loaded, are read again — the board from its first page with its filters; neither when nothing is loaded', () async {
      final _Properties idle = _Properties();
      final PropertiesCubit unloaded = properties(idle);
      final _Properties r = _Properties();
      final PropertiesCubit cubit = properties(r);
      await cubit.loadStrip();
      await cubit.loadBoard(offerGroup: PropertyOfferGroup.rent, city: 'الخرج');
      await cubit.loadBoard(more: true);
      expect(r.asked.last, 'board rent place=الخرج from=cursor', reason: 'a second page in hand, or "from the top" proves nothing');
      r.asked.clear();

      await BlockedUsers.instance.block(_a, ownerPhone: _me);
      await pumpEventQueue();
      expect(r.asked, unorderedEquals(<String>['strip', 'board rent place=الخرج from=top']));
      expect(idle.asked, isEmpty);
      await cubit.close();
      await unloaded.close();
    });

    test('A STRIP OR A BOARD READ STILL OUT when the server takes the block is followed by another', () async {
      final _Properties r = _Properties()
        ..holdStrip = Completer<void>()
        ..holdBoard = Completer<void>();
      final PropertiesCubit cubit = properties(r);
      final Future<void> strip = cubit.loadStrip();
      final Future<void> board = cubit.loadBoard(offerGroup: PropertyOfferGroup.sale);
      await pumpEventQueue();
      await BlockedUsers.instance.block(_a, ownerPhone: _me);
      r.holdStrip!.complete();
      r.holdBoard!.complete();
      await Future.wait(<Future<void>>[strip, board]);
      await pumpEventQueue();
      expect(r.asked.where((String a) => a == 'strip'), hasLength(2));
      expect(r.asked.where((String a) => a == 'board sale place= from=top'), hasLength(2));
      await cubit.close();
    });

    // rev22's F-1 on REPORT-BY-CONTENT-app: a block from a listing's own page left the seller on the market board and
    // its home strip, which nothing read again. A guest's bind ('') is the one home_page makes before any sign-in.
    ListingsCubit listings(_Listings r) => ListingsCubit(listingsReads: r)..bind('');

    test('THE MARKET STRIP AND BOARD, loaded, are read again — the board from its first page with its filters; neither when '
        'nothing is loaded; nothing once the cubit is closed', () async {
      final _Listings idle = _Listings();
      final ListingsCubit unloaded = listings(idle);
      final _Listings r = _Listings();
      final ListingsCubit cubit = listings(r);
      await cubit.loadStrip();
      await cubit.loadBoard(offerGroup: ListingOfferGroup.rent, city: 'الخرج');
      await cubit.loadBoard(more: true);
      expect(r.asked.last, 'board rent place=الخرج from=cursor', reason: 'a second page in hand, or "from the top" proves nothing');
      r.asked.clear();

      await BlockedUsers.instance.block(_a, ownerPhone: _me);
      await pumpEventQueue();
      expect(r.asked, unorderedEquals(<String>['strip', 'board rent place=الخرج from=top']));
      expect(idle.asked, isEmpty);

      await cubit.close();
      r.asked.clear();
      await BlockedUsers.instance.block(_b, ownerPhone: _me);
      await pumpEventQueue();
      expect(r.asked, isEmpty, reason: 'a closed cubit hears nothing');
      await unloaded.close();
    });

    test('A MARKET STRIP OR BOARD READ STILL OUT when the server takes the block is followed by another', () async {
      final _Listings r = _Listings()
        ..holdStrip = Completer<void>()
        ..holdBoard = Completer<void>();
      final ListingsCubit cubit = listings(r);
      final Future<void> strip = cubit.loadStrip();
      final Future<void> board = cubit.loadBoard(offerGroup: ListingOfferGroup.sale);
      await pumpEventQueue();
      await BlockedUsers.instance.block(_a, ownerPhone: _me);
      r.holdStrip!.complete();
      r.holdBoard!.complete();
      await Future.wait(<Future<void>>[strip, board]);
      await pumpEventQueue();
      expect(r.asked.where((String a) => a == 'strip'), hasLength(2));
      expect(r.asked.where((String a) => a == 'board sale place= from=top'), hasLength(2));
      await cubit.close();
    });
  });
}
