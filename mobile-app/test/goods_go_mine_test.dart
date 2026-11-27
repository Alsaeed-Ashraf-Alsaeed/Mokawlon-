// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «عروضي في السوق» IS READ FROM THE SERVER WHEN IT IS OPENED (the owner's path walk, 25 Nov 2026, first-hand: «5-fix it»; goods batch GO, F46).
// After a deal closed, the list opened still showing the offer «منشور», and only a pull showed «تم البيع»: the page's own first read was the cubit's five-minute
// copy, and the deal is answered in a chat, where this cubit hears nothing. TESTED THE WAY IT HAPPENED: a list already read, the page left, a deal confirmed
// on the server, the same cubit opened again. Fixtures: none phone-shaped (backend/etl/fixtures/known-numbers.txt).
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/listings_owner.dart';
import 'package:real_state/data/api/listings_reads.dart' show ListingsPage;
import 'package:real_state/data/api/listings_writes.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/listings_cubit/listings_states.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/my_listings_page.dart';
import 'package:real_state/ui/widgets/reads_again_when_shown.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _seller = '+966552170078', _viewer = '+966552160053';
const String _id = '01a0c1d2-0000-7000-8000-00000000cc01';

Listing _good({String id = _id, String dealStatus = 'available', String title = 'سلعة للاختبار'}) => Listing.fromJson(<String, dynamic>{
      'ownerPhone': '', 'ownerName': 'مورد', 'contactPhone': _viewer, 'title': title, 'description': 'وصف كافٍ للاختبار', 'category': 'cement',
      'offerType': 'sale', 'condition': 'new', 'city': 'الرياض', 'images': <String>[], 'price': 900, 'priceUnit': 'perUnit', 'unit': '', 'quantity': 0,
      'minOrder': 0, 'specs': <String, dynamic>{}, 'dealStatus': dealStatus, 'date': '2026-09-01 10:00:00.000000', 'expiresAt': '2099-01-01 00:00:00.000000',
      'status': 'approved', 'isActive': true,
    }, id: id);

Future<void> _pumpApp(WidgetTester tester, Widget home) async {
  tester.view.physicalSize = const Size(1080, 5200);
  tester.view.devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(const SizedBox.shrink());
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(home: Directionality(textDirection: TextDirection.rtl, child: home)),
  ));
  for (int i = 0; i < 6; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 6; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

UserModel _user() => UserModel(
      name: 'مورد', location: 'الرياض', date: '', serial: '', services: <dynamic>[], comments: <dynamic>[], phone: _seller, stars: '',
      wasCustomer: true, jobsDone: <dynamic>[], assessments: <dynamic>[], imageUrl: '', hourlyRate: '', goods: <dynamic>[],
      projects: <dynamic>[], aboutMe: '',
    );

bool _drawn(Finder f) => f.evaluate().isNotEmpty;

/// The server's «عروضي» as it stands: one listing whose deal state the test moves ([deal]), counting each first-page read, optionally held.
class _Owner implements ListingsOwnerReads {
  String deal = 'available';
  String title = 'سلعة للاختبار';

  /// Ids the owner deleted on the server: a read asked after that does not carry them.
  final Set<String> gone = <String>{};
  int firstPages = 0;
  int requests = 0;
  bool fail = false;
  Completer<void>? hold;

  /// Rows served after the first, for the paging cases: ids `m0`, `m1`, ... in pages of 50.
  int total = 1;

  @override
  Future<ListingsPage> fetchMine(String phone, {PageCursor? startAfter, int? limit}) async {
    requests++;
    if (startAfter == null) firstPages++;
    // THE SERVER READS THE ROW WHEN IT IS ASKED: an answer held back is the list as it stood then, whatever is written meanwhile.
    final String askedDeal = deal, askedTitle = title;
    final int askedTotal = total;
    final Set<String> askedGone = Set<String>.of(gone);
    if (hold != null) await hold!.future;
    if (fail) throw StateError('the network went away');
    final int from = startAfter == null ? 0 : int.parse((startAfter.token as String).substring(1)) + 1;
    final int end = from + 50 < askedTotal ? from + 50 : askedTotal;
    return ListingsPage(
      listings: <Listing>[
        for (int i = from; i < end; i++)
          if (!askedGone.contains(i == 0 ? _id : 'm$i')) _good(id: i == 0 ? _id : 'm$i', dealStatus: askedDeal, title: askedTitle),
      ],
      cursor: end < askedTotal ? PageCursor('m${end - 1}') : null,
      exhausted: end >= askedTotal,
    );
  }

  @override
  Future<Listing?> fetchMineDetail(String id, {required String phone}) async => null;
}

class _Writes implements ListingsWrites {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// The owner's own writes, each moving what the server holds (the fake [_Owner]) the way the real one does.
class _OwnWrites implements ListingsWrites {
  _OwnWrites(this.owner);
  final _Owner owner;
  @override
  Future<void> remove(String id) async => owner.gone.add(id);
  @override
  Future<void> setAvailability(String id, {bool? isActive, ListingDealStatus? dealStatus}) async {
    if (dealStatus == ListingDealStatus.sold) owner.deal = 'sold';
  }

  @override
  Future<ListingStatus> updateContent(Listing listing) async {
    owner.title = listing.title;
    return ListingStatus.pending;
  }

  @override
  Future<String> publish(Listing listing) async {
    owner.total++;
    return 'm${owner.total - 1}';
  }
}

/// Lets what a cubit started without awaiting (the second read) run to its end, and says how many requests the server heard by then.
Future<int> _drained(_Owner owner) async {
  for (int i = 0; i < 10; i++) {
    await Future<void>.delayed(Duration.zero);
  }
  return owner.requests;
}

ListingsCubit _mineCubit(_Owner owner, {String phone = _viewer}) => ListingsCubit(listingsWrites: _Writes(), listingsOwner: owner)..bind(phone);

/// «عروضي» over [cubit], the way the app opens it: a page of its own, under the providers the app gives it.
Future<void> _openMine(WidgetTester tester, ListingsCubit cubit) async {
  isGuestUser = false;
  userPhone = _viewer;
  SharedPreferences.setMockInitialValues(<String, Object>{});
  await _pumpApp(tester, BlocProvider<ListingsCubit>.value(value: cubit, child: MyListingsPage(user: _user())));
  await _settle(tester);
}

/// What the seller's card says of where the good stands: the pill's word.
bool _pill(String word) => _drawn(find.text(word));

void main() {
  late bool wasGuest;
  late String? wasPhone;
  setUp(() {
    wasGuest = isGuestUser;
    wasPhone = userPhone;
  });
  tearDown(() {
    isGuestUser = wasGuest;
    userPhone = wasPhone;
  });

  group('F46: «عروضي في السوق» shows the server\'s state when it is opened', () {
    testWidgets('THE BUG AS IT HAPPENED: a list already read, a deal confirmed where this cubit cannot hear it, the page opened again within the cache\'s five minutes',
        (WidgetTester tester) async {
      final _Owner owner = _Owner();
      final ListingsCubit cubit = _mineCubit(owner);
      addTearDown(cubit.close);
      await _openMine(tester, cubit);
      expect(_pill('منشور'), isTrue, reason: 'CONTROL: the first opening reads the list as it stood');
      expect(owner.firstPages, 1);

      // The page is left (the seller goes to the chat); the deal is confirmed there, and the cubit is told nothing.
      await tester.pumpWidget(const SizedBox.shrink());
      owner.deal = 'sold';

      await _openMine(tester, cubit);
      expect(owner.firstPages, 2, reason: 'the server was asked again, though the cubit held a read a moment old');
      expect(_pill('تم البيع'), isTrue);
      expect(_pill('منشور'), isFalse, reason: 'never the list as it stood');
    });

    testWidgets('THE HELD LIST IS DRAWN AT ONCE and replaced when the server answers, with no skeleton between: nothing blinks', (WidgetTester tester) async {
      final _Owner owner = _Owner();
      final ListingsCubit cubit = _mineCubit(owner);
      addTearDown(cubit.close);
      await _openMine(tester, cubit);
      await tester.pumpWidget(const SizedBox.shrink());
      owner.deal = 'sold';
      owner.hold = Completer<void>();

      await _openMine(tester, cubit);
      expect(owner.firstPages, 2);
      expect(_pill('منشور'), isTrue, reason: 'what the cubit holds is drawn while the read is out');
      expect(find.byType(CircularProgressIndicator), findsNothing, reason: 'no skeleton over rows that are already there');

      owner.hold!.complete();
      await _settle(tester);
      expect(_pill('تم البيع'), isTrue);
      expect(_pill('منشور'), isFalse);
    });

    testWidgets('A PUSH HEARD WHILE THE LIST IS ON SCREEN reads it again quietly: the deal\'s push turns «منشور» into «تم البيع» with no skeleton', (WidgetTester tester) async {
      final _Owner owner = _Owner();
      final ListingsCubit cubit = _mineCubit(owner);
      addTearDown(cubit.close);
      await _openMine(tester, cubit);
      expect(_pill('منشور'), isTrue);

      owner.deal = 'sold';
      owner.hold = Completer<void>();
      ShownPageNudge.pushHeard();
      await tester.pump();
      await _settle(tester);
      expect(owner.firstPages, 2, reason: 'the push made the page read again');
      expect(find.byType(CircularProgressIndicator), findsNothing);
      expect(_pill('منشور'), isTrue, reason: 'still the rows it had, while the read is out');

      owner.hold!.complete();
      await _settle(tester);
      expect(_pill('تم البيع'), isTrue);
    });

    testWidgets('A PAGE OPENED OVER A LIST NEVER READ shows its skeleton, then the list (the first reading is the one it always was)', (WidgetTester tester) async {
      final _Owner owner = _Owner()..hold = Completer<void>();
      final ListingsCubit cubit = _mineCubit(owner);
      addTearDown(cubit.close);
      await _openMine(tester, cubit);
      expect(find.byType(CircularProgressIndicator), findsOneWidget);
      expect(owner.firstPages, 1);
      owner.hold!.complete();
      await _settle(tester);
      expect(find.byType(CircularProgressIndicator), findsNothing);
      expect(_pill('منشور'), isTrue);
    });

    testWidgets('NOBODY SIGNED IN is told there is nothing, at no read', (WidgetTester tester) async {
      final _Owner owner = _Owner();
      final ListingsCubit cubit = _mineCubit(owner, phone: '');
      addTearDown(cubit.close);
      await _openMine(tester, cubit);
      expect(owner.requests, 0);
      expect(find.textContaining('لم تنشر أي عرض بعد'), findsOneWidget);
    });
  });

  group('the cubit\'s quiet read', () {
    test('A FAILED READ KEEPS WHAT WAS SHOWN and says nothing: no error state, no emptied list', () async {
      final _Owner owner = _Owner();
      final ListingsCubit cubit = _mineCubit(owner);
      addTearDown(cubit.close);
      await cubit.loadMine();
      expect(cubit.mine, hasLength(1));
      final List<ListingsStates> heard = <ListingsStates>[];
      final StreamSubscription<ListingsStates> sub = cubit.stream.listen(heard.add);
      owner.fail = true;
      await cubit.readMineAgain();
      await cubit.openMine();
      await sub.cancel();
      expect(cubit.mine, hasLength(1));
      expect(cubit.mine.single.dealStatus, ListingDealStatus.available);
      expect(heard.whereType<MyListingsState>().where((MyListingsState s) => s.error != null), isEmpty, reason: 'a quiet read has no error to show');
      expect(heard.whereType<MyListingsState>().where((MyListingsState s) => s.isEmpty), isEmpty, reason: 'and the held rows were never emptied');
    });

    test('WHAT THE CUBIT HOLDS IS DRAWN AT ONCE even when the last state it said was another list\'s: «عروضي» never opens on a skeleton over rows it has', () async {
      final _Owner owner = _Owner();
      final ListingsCubit cubit = _mineCubit(owner);
      addTearDown(cubit.close);
      await cubit.loadMine();
      // A state that is not «عروضي»'s: a pause that failed (the fake writes refuse), which is what the page would open over after a deal elsewhere.
      await cubit.setAvailability(cubit.mine.single, isActive: false);
      expect(cubit.state, isA<ListingsActionFailureState>(), reason: 'CONTROL: the last state is not a list\'s');
      owner.hold = Completer<void>();
      final Future<void> opening = cubit.openMine();
      final ListingsStates held = cubit.state;
      expect(held, isA<MyListingsState>(), reason: 'the rows it holds were said again before the server answered');
      expect((held as MyListingsState).listings, hasLength(1));
      expect(held.loading, isFalse);
      owner.hold!.complete();
      await opening;
    });

    test('AN ANSWER THAT COMES BACK AFTER ANOTHER ACCOUNT SIGNED IN is not that account\'s list', () async {
      final _Owner owner = _Owner();
      final ListingsCubit cubit = _mineCubit(owner);
      addTearDown(cubit.close);
      await cubit.loadMine();
      owner.hold = Completer<void>();
      final Future<void> reading = cubit.readMineAgain();
      cubit.bind('+966552180011');
      expect(cubit.mine, isEmpty, reason: 'CONTROL: signing in as somebody else cleared the list');
      owner.hold!.complete();
      await reading;
      expect(cubit.mine, isEmpty, reason: 'the first account\'s rows did not land in the second\'s «عروضي»');
    });

    test('THE ROWS WALKED ARE READ AGAIN, as many as the list holds up to three requests; the cursor goes on from the new last row', () async {
      final _Owner owner = _Owner()..total = 200;
      final ListingsCubit cubit = _mineCubit(owner);
      addTearDown(cubit.close);
      await cubit.loadMine();
      await cubit.loadMine(more: true);
      expect(cubit.mine, hasLength(100), reason: 'two pages walked, or this proves nothing');
      owner.requests = 0;
      await cubit.readMineAgain();
      expect(owner.requests, 2, reason: 'a hundred rows held: two requests of fifty');
      expect(cubit.mine, hasLength(100));

      await cubit.loadMine(more: true);
      expect(cubit.mine, hasLength(150));
      owner.requests = 0;
      await cubit.readMineAgain();
      expect(owner.requests, 3, reason: 'a hundred and fifty held: three requests');
      await cubit.loadMine(more: true);
      expect(cubit.mine.map((Listing l) => l.id).toSet(), hasLength(200), reason: 'the next page went on from the new cursor: no row twice, none skipped');
      owner.requests = 0;
      await cubit.readMineAgain();
      expect(owner.requests, ListingsCubit.mineAgainMaxPages, reason: 'bounded: two hundred rows are read three pages deep and no further');
      expect(cubit.mine, hasLength(150));
      expect(cubit.mineCompleted, isFalse);
    });

    group('A WRITE MADE WHILE THE QUIET READ IS OUT is not undone when the read lands (the read was asked before it, so it answers with what was)', () {
      test('A DELETE: the deleted good does not come back, and the list is read again once', () async {
        final _Owner owner = _Owner()..total = 2;
        final ListingsCubit cubit = ListingsCubit(listingsWrites: _OwnWrites(owner), listingsOwner: owner)..bind(_viewer);
        addTearDown(cubit.close);
        await cubit.loadMine();
        expect(cubit.mine.map((Listing l) => l.id), <String>[_id, 'm1']);
        owner.hold = Completer<void>();
        final Future<void> quiet = cubit.openMine();
        await Future<void>.delayed(Duration.zero);
        final int out = owner.requests;
        expect(await cubit.deleteListing(cubit.mine.firstWhere((Listing l) => l.id == _id)), isTrue);
        expect(cubit.mine.map((Listing l) => l.id), <String>['m1'], reason: 'removed here at once');
        owner.hold!.complete();
        await quiet;
        expect(await _drained(owner), out + 1, reason: 'one more read, asked after the delete, and then the loop ends');
        expect(cubit.mine.map((Listing l) => l.id), <String>['m1'], reason: 'the answer asked before the delete did not bring the good back');
        expect(await _drained(owner), out + 1, reason: 'nothing keeps reading');
      });

      test('«تم البيع»: the row ends sold, the write asks nothing on top of the read out, and a second read is sent', () async {
        final _Owner owner = _Owner();
        final ListingsCubit cubit = ListingsCubit(listingsWrites: _OwnWrites(owner), listingsOwner: owner)..bind(_viewer);
        addTearDown(cubit.close);
        await cubit.loadMine();
        owner.hold = Completer<void>();
        final Future<void> quiet = cubit.openMine();
        await Future<void>.delayed(Duration.zero);
        final int out = owner.requests;
        final Future<bool> write = cubit.setAvailability(cubit.mine.single, dealStatus: ListingDealStatus.sold);
        await Future<void>.delayed(Duration.zero);
        expect(owner.requests, out, reason: 'a read is out: the write\'s own re-read waits for it, not on top of it');
        final List<ListingsStates> heard = <ListingsStates>[];
        final StreamSubscription<ListingsStates> sub = cubit.stream.listen(heard.add);
        owner.hold!.complete();
        await quiet;
        expect(await write, isTrue);
        expect(await _drained(owner), out + 1, reason: 'the second read the write asked for was sent, once');
        await sub.cancel();
        expect(cubit.mine.single.dealStatus, ListingDealStatus.sold, reason: 'the row the server holds, not the one it held when the first read was asked');
        expect(
          heard.whereType<MyListingsState>().expand((MyListingsState s) => s.listings).where((Listing l) => l.dealStatus != ListingDealStatus.sold),
          isEmpty,
          reason: 'the answer asked before the write was never drawn, not even for a moment: «متاح» does not flash back',
        );
      });

      test('AN EDIT: the edited title stays when the read from before it lands', () async {
        final _Owner owner = _Owner();
        final ListingsCubit cubit = ListingsCubit(listingsWrites: _OwnWrites(owner), listingsOwner: owner)..bind(_viewer);
        addTearDown(cubit.close);
        await cubit.loadMine();
        owner.hold = Completer<void>();
        final Future<void> quiet = cubit.openMine();
        await Future<void>.delayed(Duration.zero);
        expect(await cubit.resubmit(_good(title: 'عنوان بعد التعديل')), isTrue);
        expect(cubit.mine.single.title, 'عنوان بعد التعديل');
        owner.hold!.complete();
        await quiet;
        await _drained(owner);
        expect(cubit.mine.single.title, 'عنوان بعد التعديل', reason: 'the read asked before the edit did not put the old title back');
      });

      test('A NEW AD: the row just published is still there when the read from before it lands', () async {
        final _Owner owner = _Owner();
        final ListingsCubit cubit = ListingsCubit(listingsWrites: _OwnWrites(owner), listingsOwner: owner)..bind(_viewer);
        addTearDown(cubit.close);
        await cubit.loadMine();
        owner.hold = Completer<void>();
        final Future<void> quiet = cubit.openMine();
        await Future<void>.delayed(Duration.zero);
        expect(await cubit.publish(_good(title: 'إعلان جديد')), 'm1');
        owner.hold!.complete();
        await quiet;
        await _drained(owner);
        expect(cubit.mine.map((Listing l) => l.id).toSet(), <String>{_id, 'm1'}, reason: 'the answer asked before the publish did not take the new ad away');
      });

      test('A WRITE WHILE A PAGE IS BEING READ (the next fifty, not the quiet read): the rows end as the server holds them, not as the page was asked', () async {
        final _Owner owner = _Owner()..total = 100;
        final ListingsCubit cubit = ListingsCubit(listingsWrites: _OwnWrites(owner), listingsOwner: owner)..bind(_viewer);
        addTearDown(cubit.close);
        await cubit.loadMine();
        expect(cubit.mine, hasLength(50));
        owner.hold = Completer<void>();
        final Future<void> page = cubit.loadMine(more: true);
        await Future<void>.delayed(Duration.zero);
        expect(await cubit.setAvailability(cubit.mine.first, dealStatus: ListingDealStatus.sold), isTrue);
        owner.hold!.complete();
        await page;
        await _drained(owner);
        expect(cubit.mine, hasLength(100));
        expect(cubit.mine.where((Listing l) => l.dealStatus != ListingDealStatus.sold), isEmpty, reason: 'every row read again after the write, the page\'s own included');
      });

      test('A RESET ASKED WHILE A READ IS OUT is not lost: the list is read again when that read has landed', () async {
        final _Owner owner = _Owner();
        final ListingsCubit cubit = ListingsCubit(listingsWrites: _OwnWrites(owner), listingsOwner: owner)..bind(_viewer);
        addTearDown(cubit.close);
        await cubit.loadMine();
        owner.requests = 0;
        owner.hold = Completer<void>();
        final Future<void> quiet = cubit.openMine();
        await Future<void>.delayed(Duration.zero);
        owner.deal = 'sold';
        await cubit.loadMine(reset: true);
        expect(owner.requests, 1, reason: 'asked on top of the one out: it is not');
        owner.hold!.complete();
        await quiet;
        expect(await _drained(owner), 2, reason: 'the reset waited, then was read');
        expect(cubit.mine.single.dealStatus, ListingDealStatus.sold);
      });

      test('NO WRITE, NO SECOND READ: a read that lands with nothing written meanwhile is the only one', () async {
        final _Owner owner = _Owner();
        final ListingsCubit cubit = ListingsCubit(listingsWrites: _OwnWrites(owner), listingsOwner: owner)..bind(_viewer);
        addTearDown(cubit.close);
        await cubit.loadMine();
        owner.requests = 0;
        owner.hold = Completer<void>();
        final Future<void> quiet = cubit.openMine();
        await Future<void>.delayed(Duration.zero);
        owner.hold!.complete();
        await quiet;
        expect(await _drained(owner), 1);
      });
    });

    test('A QUIET READ WHILE ANOTHER IS OUT asks for nothing more (rows held): two pushes in a row make one request, not two over each other', () async {
      final _Owner owner = _Owner();
      final ListingsCubit cubit = _mineCubit(owner);
      addTearDown(cubit.close);
      await cubit.loadMine();
      owner.requests = 0;
      owner.hold = Completer<void>();
      final Future<void> first = cubit.readMineAgain();
      await cubit.readMineAgain();
      await cubit.openMine();
      expect(owner.requests, 1, reason: 'a read is out: the others are not started on top of it');
      owner.hold!.complete();
      await first;
      expect(cubit.mine, hasLength(1));
    });

    test('WITH NOTHING HELD it is the first read (a skeleton, a cursor), and a second quiet read while one is out asks for nothing more', () async {
      final _Owner owner = _Owner();
      final ListingsCubit cubit = _mineCubit(owner);
      addTearDown(cubit.close);
      owner.hold = Completer<void>();
      final Future<void> first = cubit.readMineAgain();
      await cubit.readMineAgain();
      expect(owner.requests, 1, reason: 'a read is out: another is not started on top of it');
      owner.hold!.complete();
      await first;
      expect(cubit.mine, hasLength(1));
      expect(cubit.mineCompleted, isTrue);
    });
  });
}
