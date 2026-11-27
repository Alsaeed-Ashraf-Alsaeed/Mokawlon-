// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «عقاراتي» IS READ FROM THE SERVER WHEN IT IS OPENED (pathwalk, 27 Nov 2026; the goods review's M4, the F46 staleness of the goods list found here too).
// After a property deal closed, the list opened still showing the advert «منشور»: the page's own first read was `loadMine()`, which hands back what the
// cubit holds with NO time limit once it was read, and the cubit lives for the whole app; the deal is answered in a chat, where this cubit hears nothing.
// TESTED THE WAY IT HAPPENED: a list already read, the page left, a deal closed on the server, the same cubit opened again. The rest holds the goods list's
// rules (goods_go_mine_test.dart), and the two bugs its review found in the first version (M2: a write made while the quiet read is out must not be undone
// when it lands). Fixtures: none phone-shaped (backend/etl/fixtures/known-numbers.txt).
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/properties_owner.dart';
import 'package:real_state/data/api/properties_reads.dart' show PropertiesPage;
import 'package:real_state/data/api/properties_writes.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/properties_cubit/properties_states.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/my_properties_page.dart';
import 'package:real_state/ui/widgets/properties/deal_hint.dart' show kDealTipSeenKey;
import 'package:real_state/ui/widgets/properties/property_card.dart' show closedAdWord;
import 'package:real_state/ui/widgets/reads_again_when_shown.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _viewer = '+966552160053';
const String _id = 'p0';

final String _future = DateTime.now().add(const Duration(days: 30)).toString();

Property _p({String id = _id, String deal = 'available', String title = 'عقار للاختبار', bool active = true}) => Property(
      id: id, title: title, description: 'شقة جديدة بدور أول مع مصعد.', ownerPhone: _viewer, ownerName: 'مالك',
      date: '2026-11-01 10:00:00.000000', propertyType: 'apartment', city: 'الرياض', district: 'النرجس', area: 180,
      price: 850000, adLicenseNumber: '7200012345', adLicenseExpiry: '2999-01-01', expiresAt: _future, status: PropertyStatus.approved,
      dealStatus: deal == 'closed' ? PropertyDealStatus.closed : PropertyDealStatus.available, isActive: active,
    );

final String _closedWord = closedAdWord(_p().offerGroup);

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
      name: 'مالك', location: 'الرياض', date: '', serial: '', services: <dynamic>[], comments: <dynamic>[], phone: _viewer, stars: '',
      wasCustomer: true, jobsDone: <dynamic>[], assessments: <dynamic>[], imageUrl: '', hourlyRate: '', goods: <dynamic>[],
      projects: <dynamic>[], aboutMe: '',
    );

bool _drawn(Finder f) => f.evaluate().isNotEmpty;

/// The server's «عقاراتي» as it stands: the adverts the test moves ([deal], [title]), each first-page read counted, optionally held, the chip each was
/// asked for kept.
class _Owner implements PropertiesOwnerReads {
  String deal = 'available';
  bool active = true;
  String title = 'عقار للاختبار';

  /// Ids the owner deleted on the server: a read asked after that does not carry them.
  final Set<String> gone = <String>{};
  int firstPages = 0;
  int requests = 0;
  bool fail = false;
  Completer<void>? hold;

  /// What each chip's rows are called, so a list read for one chip can be told from another's; null = the same title for every chip.
  String Function(String? chip)? titleOfChip;

  /// The chip each request was asked for, in order.
  final List<String?> chips = <String?>[];

  /// Rows served after the first, for the paging cases: ids `p0`, `p1`, ... in pages of 50.
  int total = 1;

  @override
  Future<PropertiesPage> fetchByOwner(String phone, {PageCursor? startAfter, int? limit, String? deal}) async {
    requests++;
    chips.add(deal);
    if (startAfter == null) firstPages++;
    // THE SERVER READS THE ROW WHEN IT IS ASKED: an answer held back is the list as it stood then, whatever is written meanwhile.
    final String askedDeal = this.deal, askedTitle = titleOfChip?.call(deal) ?? title;
    final bool askedActive = active;
    final int askedTotal = total;
    final Set<String> askedGone = Set<String>.of(gone);
    if (hold != null) await hold!.future;
    if (fail) throw StateError('the network went away');
    final int from = startAfter == null ? 0 : int.parse((startAfter.token as String).substring(1)) + 1;
    final int end = from + 50 < askedTotal ? from + 50 : askedTotal;
    return PropertiesPage(
      properties: <Property>[
        for (int i = from; i < end; i++)
          if (!askedGone.contains('p$i')) _p(id: 'p$i', deal: askedDeal, title: askedTitle, active: askedActive),
      ],
      cursor: end < askedTotal ? PageCursor('m${end - 1}') : null,
      exhausted: end >= askedTotal,
    );
  }

  @override
  Future<Property?> fetchMineDetail(String id, {required String phone}) async => null;
}

class _Writes implements PropertiesWrites {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// The advertiser's own writes, each moving what the server holds (the fake [_Owner]) the way the real one does.
class _OwnWrites implements PropertiesWrites {
  _OwnWrites(this.owner);
  final _Owner owner;
  @override
  Future<void> delete(String id) async => owner.gone.add(id);
  @override
  Future<void> setOwnerFlags({required String id, bool? isActive, PropertyDealStatus? dealStatus}) async {
    if (dealStatus == PropertyDealStatus.closed) owner.deal = 'closed';
    if (isActive != null) owner.active = isActive;
  }

  @override
  Future<PropertyStatus> updateContent(Property property) async {
    owner.title = property.title;
    return PropertyStatus.pending;
  }

  @override
  Future<String> publish(Property property) async {
    owner.total++;
    return 'p${owner.total - 1}';
  }
}

/// The same writes on a slow network: each COMMITS on the server when it is called and ANSWERS only when [answer] completes, so a read asked after the
/// commit can land before the answer (the order the owner's tap makes on a slow phone: the read asked first is answered first).
class _SlowWrites extends _OwnWrites {
  _SlowWrites(super.owner);
  Completer<void>? answer;

  @override
  Future<void> setOwnerFlags({required String id, bool? isActive, PropertyDealStatus? dealStatus}) async {
    await super.setOwnerFlags(id: id, isActive: isActive, dealStatus: dealStatus);
    await answer?.future;
  }

  @override
  Future<String> publish(Property property) async {
    final String id = await super.publish(property);
    await answer?.future;
    return id;
  }
}

/// Says a state of its own, so a test can leave the cubit on one that is not «عقاراتي»'s.
class _SayingCubit extends PropertiesCubit {
  _SayingCubit({required super.propertiesWrites, required super.propertiesOwner});
  void say(PropertiesStates state) => emit(state);
}

/// Lets what a cubit started without awaiting (the second read) run to its end, and says how many requests the server heard by then.
Future<int> _drained(_Owner owner) async {
  for (int i = 0; i < 10; i++) {
    await Future<void>.delayed(Duration.zero);
  }
  return owner.requests;
}

PropertiesCubit _mineCubit(_Owner owner, {String phone = _viewer}) => PropertiesCubit(propertiesWrites: _Writes(), propertiesOwner: owner)..bind(phone);

PropertiesCubit _writingCubit(_Owner owner) => PropertiesCubit(propertiesWrites: _OwnWrites(owner), propertiesOwner: owner)..bind(_viewer);

/// «عقاراتي» over [cubit], the way the app opens it: a page of its own, under the providers the app gives it.
Future<void> _openMine(WidgetTester tester, PropertiesCubit cubit, UsersCubit users) async {
  isGuestUser = false;
  userPhone = _viewer;
  SharedPreferences.setMockInitialValues(<String, Object>{kDealTipSeenKey: true});
  await _pumpApp(
    tester,
    MultiBlocProvider(
      providers: <BlocProvider<dynamic>>[
        BlocProvider<PropertiesCubit>.value(value: cubit),
        BlocProvider<UsersCubit>.value(value: users),
      ],
      child: MyPropertiesPage(user: _user()),
    ),
  );
  await _settle(tester);
}

/// What the advertiser's card says of where the advert stands: the pill's word.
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

  group('«عقاراتي» shows the server\'s state when it is opened', () {
    testWidgets('THE BUG AS IT HAPPENED: a list already read, a deal closed where this cubit cannot hear it, the page opened again later',
        (WidgetTester tester) async {
      final _Owner owner = _Owner();
      final PropertiesCubit cubit = _mineCubit(owner);
      final UsersCubit users = UsersCubit();
      addTearDown(cubit.close);
      addTearDown(users.close);
      await _openMine(tester, cubit, users);
      expect(_pill('منشور'), isTrue, reason: 'CONTROL: the first opening reads the list as it stood');
      expect(owner.firstPages, 1);

      // The page is left (the advertiser goes to the chat); the deal is closed there, and the cubit is told nothing.
      await tester.pumpWidget(const SizedBox.shrink());
      owner.deal = 'closed';

      await _openMine(tester, cubit, users);
      expect(owner.firstPages, 2, reason: 'the server was asked again, though the cubit held a read from earlier');
      expect(_pill(_closedWord), isTrue);
      expect(_pill('منشور'), isFalse, reason: 'never the list as it stood');
    });

    testWidgets('THE HELD LIST IS DRAWN AT ONCE and replaced when the server answers, with no skeleton between: nothing blinks', (WidgetTester tester) async {
      final _Owner owner = _Owner();
      final PropertiesCubit cubit = _mineCubit(owner);
      final UsersCubit users = UsersCubit();
      addTearDown(cubit.close);
      addTearDown(users.close);
      await _openMine(tester, cubit, users);
      await tester.pumpWidget(const SizedBox.shrink());
      owner.deal = 'closed';
      owner.hold = Completer<void>();

      await _openMine(tester, cubit, users);
      expect(owner.firstPages, 2);
      expect(_pill('منشور'), isTrue, reason: 'what the cubit holds is drawn while the read is out');
      expect(find.byType(CircularProgressIndicator), findsNothing, reason: 'no skeleton over rows that are already there');

      owner.hold!.complete();
      await _settle(tester);
      expect(_pill(_closedWord), isTrue);
      expect(_pill('منشور'), isFalse);
    });

    testWidgets('A PUSH HEARD WHILE THE LIST IS ON SCREEN reads it again quietly: the deal\'s push turns «منشور» into the closed word with no skeleton',
        (WidgetTester tester) async {
      final _Owner owner = _Owner();
      final PropertiesCubit cubit = _mineCubit(owner);
      final UsersCubit users = UsersCubit();
      addTearDown(cubit.close);
      addTearDown(users.close);
      await _openMine(tester, cubit, users);
      expect(_pill('منشور'), isTrue);

      owner.deal = 'closed';
      owner.hold = Completer<void>();
      ShownPageNudge.pushHeard();
      await tester.pump();
      await _settle(tester);
      expect(owner.firstPages, 2, reason: 'the push made the page read again');
      expect(find.byType(CircularProgressIndicator), findsNothing);
      expect(_pill('منشور'), isTrue, reason: 'still the rows it had, while the read is out');

      owner.hold!.complete();
      await _settle(tester);
      expect(_pill(_closedWord), isTrue);
    });

    testWidgets('A PAGE OPENED OVER A LIST NEVER READ shows its skeleton, then the list (the first reading is the one it always was)',
        (WidgetTester tester) async {
      final _Owner owner = _Owner()..hold = Completer<void>();
      final PropertiesCubit cubit = _mineCubit(owner);
      final UsersCubit users = UsersCubit();
      addTearDown(cubit.close);
      addTearDown(users.close);
      await _openMine(tester, cubit, users);
      expect(find.byType(CircularProgressIndicator), findsOneWidget);
      expect(owner.firstPages, 1);
      owner.hold!.complete();
      await _settle(tester);
      expect(find.byType(CircularProgressIndicator), findsNothing);
      expect(_pill('منشور'), isTrue);
    });

    testWidgets('A PAGE OPENED AGAIN AFTER A READ THAT FAILED keeps no stale error: the held list is drawn and the new read replaces it',
        (WidgetTester tester) async {
      final _Owner owner = _Owner();
      final PropertiesCubit cubit = _mineCubit(owner);
      final UsersCubit users = UsersCubit();
      addTearDown(cubit.close);
      addTearDown(users.close);
      await _openMine(tester, cubit, users);
      await tester.pumpWidget(const SizedBox.shrink());
      owner.fail = true;
      await _openMine(tester, cubit, users);
      expect(_pill('منشور'), isTrue, reason: 'the read failed and said nothing: what was shown stays');
      expect(find.textContaining('تعذر تحميل'), findsNothing);
    });
  });

  group('the cubit\'s quiet read', () {
    test('NOBODY SIGNED IN is told there is nothing, at no read', () async {
      final _Owner owner = _Owner();
      final PropertiesCubit cubit = _mineCubit(owner, phone: '');
      addTearDown(cubit.close);
      await cubit.openMine();
      await cubit.readMineAgain();
      expect(owner.requests, 0);
      expect((cubit.state as PropertiesMineState).isEmpty, isTrue);
    });

    test('SIGNED OUT AFTER A LIST WAS READ: nothing is asked of the server (it has no account to ask as), and the list says it is empty', () async {
      final _Owner owner = _Owner();
      final PropertiesCubit cubit = _mineCubit(owner);
      addTearDown(cubit.close);
      await cubit.loadMine();
      owner.requests = 0;
      cubit.bind('');
      await cubit.openMine();
      await cubit.readMineAgain();
      expect(owner.requests, 0);
      expect((cubit.state as PropertiesMineState).isEmpty, isTrue);
    });

    test('A FAILED READ KEEPS WHAT WAS SHOWN and says nothing: no error state, no emptied list', () async {
      final _Owner owner = _Owner();
      final PropertiesCubit cubit = _mineCubit(owner);
      addTearDown(cubit.close);
      await cubit.loadMine();
      expect(cubit.mine, hasLength(1));
      final List<PropertiesStates> heard = <PropertiesStates>[];
      final StreamSubscription<PropertiesStates> sub = cubit.stream.listen(heard.add);
      owner.fail = true;
      await cubit.readMineAgain();
      await cubit.openMine();
      await sub.cancel();
      expect(cubit.mine, hasLength(1));
      expect(cubit.mine.single.dealStatus, PropertyDealStatus.available);
      expect(heard.whereType<PropertiesMineState>().where((PropertiesMineState s) => s.error != null), isEmpty, reason: 'a quiet read has no error to show');
      expect(heard.whereType<PropertiesMineState>().where((PropertiesMineState s) => s.isEmpty), isEmpty, reason: 'and the held rows were never emptied');
    });

    test('WHAT THE CUBIT HOLDS IS DRAWN AT ONCE even when the last state it said was another list\'s: «عقاراتي» never opens on a skeleton over rows it has',
        () async {
      final _Owner owner = _Owner();
      final PropertiesCubit cubit = _mineCubit(owner);
      addTearDown(cubit.close);
      await cubit.loadMine();
      // A state that is not «عقاراتي»'s: a pause the fake writes refuse, which is what the page would open over after a deal elsewhere.
      await cubit.setOwnerFlags(property: cubit.mine.single, isActive: false);
      expect(cubit.state, isA<PropertiesActionFailureState>(), reason: 'CONTROL: the last state is not a list\'s');
      owner.hold = Completer<void>();
      final Future<void> opening = cubit.openMine();
      final PropertiesStates held = cubit.state;
      expect(held, isA<PropertiesMineState>(), reason: 'the rows it holds were said again before the server answered');
      expect((held as PropertiesMineState).properties, hasLength(1));
      expect(held.loadingMore, isFalse);
      owner.hold!.complete();
      await opening;
    });

    test('AN ANSWER THAT COMES BACK AFTER ANOTHER ACCOUNT SIGNED IN is not that account\'s list', () async {
      final _Owner owner = _Owner();
      final PropertiesCubit cubit = _mineCubit(owner);
      addTearDown(cubit.close);
      await cubit.loadMine();
      owner.hold = Completer<void>();
      final Future<void> reading = cubit.readMineAgain();
      cubit.bind('+966552180011');
      owner.hold!.complete();
      final List<PropertiesStates> heard = <PropertiesStates>[];
      final StreamSubscription<PropertiesStates> sub = cubit.stream.listen(heard.add);
      await reading;
      await _drained(owner);
      await sub.cancel();
      expect(heard.whereType<PropertiesMineState>(), isEmpty, reason: 'the first account\'s rows were not said to the second\'s «عقاراتي»');
    });

    test('THE ROWS WALKED ARE READ AGAIN, as many as the list holds up to three requests; the cursor goes on from the new last row', () async {
      final _Owner owner = _Owner()..total = 200;
      final PropertiesCubit cubit = _mineCubit(owner);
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
      expect(cubit.mine.map((Property p) => p.id).toSet(), hasLength(200), reason: 'the next page went on from the new cursor: no row twice, none skipped');
      owner.requests = 0;
      await cubit.readMineAgain();
      expect(owner.requests, PropertiesCubit.mineAgainMaxPages, reason: 'bounded: two hundred rows are read three pages deep and no further');
      expect(cubit.mine, hasLength(150));
      expect(cubit.mineCompleted, isFalse);
    });

    test('THE CHIP CHOSEN IS THE ONE READ AGAIN: «المغلقة» stays «المغلقة» (the quiet read asks for the chip, not for every advert)', () async {
      final _Owner owner = _Owner();
      final PropertiesCubit cubit = _mineCubit(owner);
      addTearDown(cubit.close);
      await cubit.filterMine(kMineDealClosed);
      owner.chips.clear();
      await cubit.openMine();
      await cubit.readMineAgain();
      expect(owner.chips, <String?>[kMineDealClosed, kMineDealClosed]);
    });

    test('A CHIP CHOSEN WHILE THE QUIET READ IS OUT: the rows of the old chip are never said, and the new chip\'s are read after it', () async {
      final _Owner owner = _Owner()..titleOfChip = (String? chip) => 'عقار ${chip ?? 'الكل'}';
      final PropertiesCubit cubit = _mineCubit(owner);
      addTearDown(cubit.close);
      await cubit.loadMine();
      expect(cubit.mine.single.title, 'عقار الكل');
      owner.hold = Completer<void>();
      final Future<void> quiet = cubit.openMine();
      await Future<void>.delayed(Duration.zero);
      final List<PropertiesStates> heard = <PropertiesStates>[];
      final StreamSubscription<PropertiesStates> sub = cubit.stream.listen(heard.add);
      final Future<void> chosen = cubit.filterMine(kMineDealOpen);
      await Future<void>.delayed(Duration.zero);
      owner.hold!.complete();
      await quiet;
      await chosen;
      await _drained(owner);
      await sub.cancel();
      expect(cubit.mine.single.title, 'عقار $kMineDealOpen', reason: 'the list is the chip chosen\'s');
      expect(
        heard.whereType<PropertiesMineState>().expand((PropertiesMineState s) => s.properties).where((Property p) => p.title == 'عقار الكل'),
        isEmpty,
        reason: 'the answer asked under «الكل» was never drawn under «المفتوحة»',
      );
    });

    group('A WRITE MADE WHILE THE QUIET READ IS OUT is not undone when the read lands (the read was asked before it, so it answers with what was)', () {
      test('A DELETE: the deleted advert does not come back, and the list is read again once', () async {
        final _Owner owner = _Owner()..total = 2;
        final PropertiesCubit cubit = _writingCubit(owner);
        addTearDown(cubit.close);
        await cubit.loadMine();
        expect(cubit.mine.map((Property p) => p.id), <String>['p0', 'p1']);
        owner.hold = Completer<void>();
        final Future<void> quiet = cubit.openMine();
        await Future<void>.delayed(Duration.zero);
        final int out = owner.requests;
        expect(await cubit.deleteProperty(cubit.mine.firstWhere((Property p) => p.id == 'p0')), isTrue);
        expect(cubit.mine.map((Property p) => p.id), <String>['p1'], reason: 'removed here at once');
        owner.hold!.complete();
        await quiet;
        expect(await _drained(owner), out + 1, reason: 'one more read, asked after the delete, and then the loop ends');
        expect(cubit.mine.map((Property p) => p.id), <String>['p1'], reason: 'the answer asked before the delete did not bring the advert back');
        expect(await _drained(owner), out + 1, reason: 'nothing keeps reading');
      });

      test('A DEAL CLOSED: the row ends closed, and the answer asked before it is never drawn, not even for a moment', () async {
        final _Owner owner = _Owner();
        final PropertiesCubit cubit = _writingCubit(owner);
        addTearDown(cubit.close);
        await cubit.loadMine();
        owner.hold = Completer<void>();
        final Future<void> quiet = cubit.openMine();
        await Future<void>.delayed(Duration.zero);
        final int out = owner.requests;
        final List<PropertiesStates> heard = <PropertiesStates>[];
        final StreamSubscription<PropertiesStates> sub = cubit.stream.listen(heard.add);
        expect(await cubit.setOwnerFlags(property: cubit.mine.single, dealStatus: PropertyDealStatus.closed), isTrue);
        owner.hold!.complete();
        await quiet;
        expect(await _drained(owner), out + 1, reason: 'the second read the write asked for was sent, once');
        await sub.cancel();
        expect(cubit.mine.single.dealStatus, PropertyDealStatus.closed, reason: 'the row the server holds, not the one it held when the first read was asked');
        // The row the write marked is the very object the first read's answer would have replaced: what is said after the write is closed, every time.
        expect(
          heard.whereType<PropertiesMineState>().expand((PropertiesMineState s) => s.properties).where((Property p) => p.dealStatus != PropertyDealStatus.closed),
          isEmpty,
          reason: 'the answer asked before the write was never drawn: «مفتوحة» does not flash back',
        );
      });

      test('AN EDIT: the edited title stays when the read from before it lands', () async {
        final _Owner owner = _Owner();
        final PropertiesCubit cubit = _writingCubit(owner);
        addTearDown(cubit.close);
        await cubit.loadMine();
        owner.hold = Completer<void>();
        final Future<void> quiet = cubit.openMine();
        await Future<void>.delayed(Duration.zero);
        expect(await cubit.resubmit(_p(title: 'عنوان بعد التعديل')), isTrue);
        expect(cubit.mine.single.title, 'عنوان بعد التعديل');
        owner.hold!.complete();
        await quiet;
        await _drained(owner);
        expect(cubit.mine.single.title, 'عنوان بعد التعديل', reason: 'the read asked before the edit did not put the old title back');
      });

      test('A NEW ADVERT: the row just published is still there when the read from before it lands', () async {
        final _Owner owner = _Owner();
        final PropertiesCubit cubit = _writingCubit(owner);
        addTearDown(cubit.close);
        await cubit.loadMine();
        owner.hold = Completer<void>();
        final Future<void> quiet = cubit.openMine();
        await Future<void>.delayed(Duration.zero);
        expect(await cubit.publish(_p(title: 'إعلان جديد')), 'p1');
        owner.hold!.complete();
        await quiet;
        await _drained(owner);
        expect(cubit.mine.map((Property p) => p.id).toSet(), <String>{'p0', 'p1'}, reason: 'the answer asked before the publish did not take the new advert away');
      });

      test('A WRITE WHILE A PAGE IS BEING READ (the next fifty, not the quiet read): the page asked before it is not applied, and the rows are read again', () async {
        final _Owner owner = _Owner()..total = 100;
        final PropertiesCubit cubit = _writingCubit(owner);
        addTearDown(cubit.close);
        await cubit.loadMine();
        expect(cubit.mine, hasLength(50));
        owner.hold = Completer<void>();
        final Future<void> page = cubit.loadMine(more: true);
        await Future<void>.delayed(Duration.zero);
        expect(await cubit.setOwnerFlags(property: cubit.mine.first, dealStatus: PropertyDealStatus.closed), isTrue);
        owner.hold!.complete();
        await page;
        await _drained(owner);
        expect(cubit.mine, hasLength(50), reason: 'the page asked before the write was not applied; the rows held were read again');
        expect(cubit.mine.where((Property p) => p.dealStatus != PropertyDealStatus.closed), isEmpty, reason: 'every row read again after the write');
        expect(cubit.mineCompleted, isFalse);
        await cubit.loadMine(more: true);
        expect(cubit.mine, hasLength(100), reason: 'the next page is read when asked for again, from the cursor of the rows read after the write');
        expect(cubit.mine.where((Property p) => p.dealStatus != PropertyDealStatus.closed), isEmpty);
      });

      test('A WRITE WHILE A RESET IS BEING READ (a pull): the first page asked before it does not undo it', () async {
        final _Owner owner = _Owner()..total = 2;
        final PropertiesCubit cubit = _writingCubit(owner);
        addTearDown(cubit.close);
        await cubit.loadMine();
        owner.hold = Completer<void>();
        final Future<void> pull = cubit.loadMine(reset: true);
        await Future<void>.delayed(Duration.zero);
        // The advert is deleted from another card while the pull is out.
        await cubit.deleteProperty(_p(id: 'p0'));
        owner.hold!.complete();
        await pull;
        await _drained(owner);
        expect(cubit.mine.map((Property p) => p.id), <String>['p1'], reason: 'the pull asked before the delete did not bring the advert back');
      });

      test('A RESET ASKED WHILE A QUIET READ IS OUT is not lost: it waits for that read, then reads from the first page', () async {
        final _Owner owner = _Owner();
        final PropertiesCubit cubit = _writingCubit(owner);
        addTearDown(cubit.close);
        await cubit.loadMine();
        owner.requests = 0;
        owner.hold = Completer<void>();
        final Future<void> quiet = cubit.openMine();
        await Future<void>.delayed(Duration.zero);
        owner.deal = 'closed';
        final Future<void> pull = cubit.loadMine(reset: true);
        await Future<void>.delayed(Duration.zero);
        expect(owner.requests, 1, reason: 'asked on top of the one out: it is not');
        final Completer<void> gate = owner.hold!;
        owner.hold = null;
        gate.complete();
        await quiet;
        await pull;
        expect(owner.requests, 2, reason: 'the reset waited, then was read');
        expect(cubit.mine.single.dealStatus, PropertyDealStatus.closed);
      });

      test('NO WRITE, NO SECOND READ: a read that lands with nothing written meanwhile is the only one', () async {
        final _Owner owner = _Owner();
        final PropertiesCubit cubit = _writingCubit(owner);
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

    test('A QUIET READ WHILE ANOTHER IS OUT asks for nothing more (rows held): three signals in a row make one request at a time, and ONE more when it lands', () async {
      final _Owner owner = _Owner();
      final PropertiesCubit cubit = _mineCubit(owner);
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
      expect(await _drained(owner), 2, reason: 'and the three signals heard meanwhile are ONE more read, asked when the first has landed (a push is not lost)');
    });

    test('WITH NOTHING READ it is the first read (a skeleton, a cursor), and a second quiet read while one is out asks for nothing more', () async {
      final _Owner owner = _Owner();
      final PropertiesCubit cubit = _mineCubit(owner);
      addTearDown(cubit.close);
      owner.hold = Completer<void>();
      final Future<void> first = cubit.readMineAgain();
      await cubit.readMineAgain();
      expect(owner.requests, 1, reason: 'a read is out: another is not started on top of it');
      owner.hold!.complete();
      await first;
      expect(cubit.mine, hasLength(1));
      expect(cubit.mineCompleted, isTrue);
      expect(await _drained(owner), 2, reason: 'the signal heard while the first read was out is read once more when it has landed');
      // It was a read of the list: the next opening draws what was read, at once, before the server answers (the flag a first read sets).
      owner.hold = Completer<void>();
      final List<PropertiesStates> heard = <PropertiesStates>[];
      final StreamSubscription<PropertiesStates> sub = cubit.stream.listen(heard.add);
      final Future<void> opening = cubit.openMine();
      await Future<void>.delayed(Duration.zero);
      expect(heard.whereType<PropertiesMineState>(), hasLength(1), reason: 'the held rows were said again at once, with the read still out');
      owner.hold!.complete();
      await opening;
      await _drained(owner);
      await sub.cancel();
    });

    test('A LIST READ BUT EMPTY is read again too: an advert published from another device shows without a pull', () async {
      final _Owner owner = _Owner()..total = 0;
      final PropertiesCubit cubit = _mineCubit(owner);
      addTearDown(cubit.close);
      await cubit.loadMine();
      expect(cubit.mine, isEmpty, reason: 'CONTROL: nothing to show yet');
      owner.total = 1;
      await cubit.openMine();
      expect(cubit.mine.map((Property p) => p.id), <String>['p0']);
    });
  });

  group('THE OWNER\'S OWN WRITE ANSWERS AFTER THE QUIET READ HAS LANDED (review of Q1, M1): the flags go onto the row «عقاراتي» holds by its id, not onto the object the page passed', () {
    // The read asked first is answered first: on a slow network the order is «read lands, then the write answers», and the read has replaced every object of
    // `mine`, so a flag written onto the object the card was built from was written onto nothing the page draws.
    test('A1 A DEAL CLOSED while the opening read is out: the row ends closed, with no request more', () async {
      final _Owner owner = _Owner();
      final _SlowWrites writes = _SlowWrites(owner);
      final PropertiesCubit cubit = PropertiesCubit(propertiesWrites: writes, propertiesOwner: owner)..bind(_viewer);
      addTearDown(cubit.close);
      await cubit.loadMine();
      final Property drawn = cubit.mine.single;
      owner.hold = Completer<void>();
      final Future<void> opening = cubit.openMine();
      await Future<void>.delayed(Duration.zero);
      writes.answer = Completer<void>();
      final Future<bool> write = cubit.setOwnerFlags(property: drawn, dealStatus: PropertyDealStatus.closed);
      await Future<void>.delayed(Duration.zero);
      owner.hold!.complete();
      await opening;
      expect(cubit.mine.single.dealStatus, PropertyDealStatus.available, reason: 'CONTROL: the read asked before the commit landed first, and says «available»');
      final int before = owner.requests;
      writes.answer!.complete();
      expect(await write, isTrue);
      await _drained(owner);
      expect(cubit.mine.single.dealStatus, PropertyDealStatus.closed, reason: 'the server holds it closed');
      expect(drawn.dealStatus, PropertyDealStatus.closed, reason: 'and the object the page passed says it too');
      expect(owner.requests, lessThanOrEqualTo(before + 1), reason: 'at most the one read the write asks for');
    });

    test('A1b A PAUSE while the opening read is out: the row ends paused', () async {
      final _Owner owner = _Owner();
      final _SlowWrites writes = _SlowWrites(owner);
      final PropertiesCubit cubit = PropertiesCubit(propertiesWrites: writes, propertiesOwner: owner)..bind(_viewer);
      addTearDown(cubit.close);
      await cubit.loadMine();
      final Property drawn = cubit.mine.single;
      owner.hold = Completer<void>();
      final Future<void> opening = cubit.openMine();
      await Future<void>.delayed(Duration.zero);
      writes.answer = Completer<void>();
      final Future<bool> write = cubit.setOwnerFlags(property: drawn, isActive: false);
      await Future<void>.delayed(Duration.zero);
      owner.hold!.complete();
      await opening;
      writes.answer!.complete();
      expect(await write, isTrue);
      await _drained(owner);
      expect(cubit.mine.single.isActive, isFalse, reason: 'the server holds it paused');
    });

    test('B1 A SHEET OPENED BEFORE THE READ SWAPPED THE ROWS (a modal: the page stays shown, a push or the opening read lands under it): the flag still goes onto the row drawn',
        () async {
      final _Owner owner = _Owner();
      final PropertiesCubit cubit = PropertiesCubit(propertiesWrites: _OwnWrites(owner), propertiesOwner: owner)..bind(_viewer);
      addTearDown(cubit.close);
      await cubit.loadMine();
      final Property heldBySheet = cubit.mine.single;
      await cubit.openMine();
      expect(identical(heldBySheet, cubit.mine.single), isFalse, reason: 'CONTROL: the read replaced the object the sheet holds');
      expect(await cubit.setOwnerFlags(property: heldBySheet, dealStatus: PropertyDealStatus.closed), isTrue);
      await _drained(owner);
      expect(cubit.mine.single.dealStatus, PropertyDealStatus.closed);
    });

    test('B2 THE RETURN PATH (a pull or a chip: a reset read) lands under the sheet the same way, and the row ends closed too', () async {
      final _Owner owner = _Owner();
      final PropertiesCubit cubit = PropertiesCubit(propertiesWrites: _OwnWrites(owner), propertiesOwner: owner)..bind(_viewer);
      addTearDown(cubit.close);
      await cubit.loadMine();
      final Property heldBySheet = cubit.mine.single;
      await cubit.loadMine(reset: true);
      expect(identical(heldBySheet, cubit.mine.single), isFalse, reason: 'CONTROL: the reset replaced the object the sheet holds');
      expect(await cubit.setOwnerFlags(property: heldBySheet, dealStatus: PropertyDealStatus.closed), isTrue);
      expect(cubit.mine.single.dealStatus, PropertyDealStatus.closed);
    });

    test('ONLY THE ROW OF THAT ID is changed: the others stay as the server holds them', () async {
      final _Owner owner = _Owner()..total = 2;
      final PropertiesCubit cubit = PropertiesCubit(propertiesWrites: _OwnWrites(owner), propertiesOwner: owner)..bind(_viewer);
      addTearDown(cubit.close);
      await cubit.loadMine();
      final Property first = cubit.mine.firstWhere((Property p) => p.id == 'p0');
      await cubit.openMine();
      expect(await cubit.setOwnerFlags(property: first, dealStatus: PropertyDealStatus.closed), isTrue);
      expect(cubit.mine.firstWhere((Property p) => p.id == 'p0').dealStatus, PropertyDealStatus.closed);
      expect(cubit.mine.firstWhere((Property p) => p.id == 'p1').dealStatus, PropertyDealStatus.available);
    });
  });

  group('A PUSH HEARD WHILE A READ IS OUT is read once more when it lands (review of Q1, L1)', () {
    test('C1 the decision made after the opening read was asked: the push\'s read is asked again when the opening one lands, and shows it', () async {
      final _Owner owner = _Owner();
      final PropertiesCubit cubit = _mineCubit(owner);
      addTearDown(cubit.close);
      await cubit.loadMine();
      owner.hold = Completer<void>();
      final Future<void> opening = cubit.openMine();
      await Future<void>.delayed(Duration.zero);
      owner.deal = 'closed';
      final Future<void> push = cubit.readMineAgain();
      await Future<void>.delayed(Duration.zero);
      final Completer<void> gate = owner.hold!;
      owner.hold = null;
      gate.complete();
      await opening;
      await push;
      await _drained(owner);
      expect(cubit.mine.single.dealStatus, PropertyDealStatus.closed, reason: 'the push\'s read was not lost');
    });

    test('SEVERAL PUSHES during one read are ONE more read, and nothing keeps reading after it', () async {
      final _Owner owner = _Owner();
      final PropertiesCubit cubit = _mineCubit(owner);
      addTearDown(cubit.close);
      await cubit.loadMine();
      owner.requests = 0;
      owner.hold = Completer<void>();
      final Future<void> opening = cubit.openMine();
      await Future<void>.delayed(Duration.zero);
      for (int i = 0; i < 4; i++) {
        unawaited(cubit.readMineAgain());
      }
      final Completer<void> gate = owner.hold!;
      owner.hold = null;
      gate.complete();
      await opening;
      expect(await _drained(owner), 2, reason: 'the read out, and ONE more for the four pushes');
      expect(await _drained(owner), 2, reason: 'nothing keeps reading');
    });

    test('NO PUSH, NO MORE READ: an opening read that nothing overlapped is the only one', () async {
      final _Owner owner = _Owner();
      final PropertiesCubit cubit = _mineCubit(owner);
      addTearDown(cubit.close);
      await cubit.loadMine();
      owner.requests = 0;
      await cubit.openMine();
      expect(await _drained(owner), 1);
    });
  });

  group('A NEW ADVERT the quiet read already carried is not listed twice (review of Q1, N3)', () {
    test('the server committed the publish, a read asked after it landed, then the publish answered: one row for the id', () async {
      final _Owner owner = _Owner();
      final _SlowWrites writes = _SlowWrites(owner);
      final PropertiesCubit cubit = PropertiesCubit(propertiesWrites: writes, propertiesOwner: owner)..bind(_viewer);
      addTearDown(cubit.close);
      await cubit.loadMine();
      writes.answer = Completer<void>();
      final Future<String?> publishing = cubit.publish(_p(title: 'إعلان جديد'));
      await Future<void>.delayed(Duration.zero);
      await cubit.openMine();
      expect(cubit.mine.map((Property p) => p.id), <String>['p0', 'p1'], reason: 'CONTROL: the read asked after the commit already carries it');
      writes.answer!.complete();
      expect(await publishing, 'p1');
      await _drained(owner);
      expect(cubit.mine.where((Property p) => p.id == 'p1'), hasLength(1), reason: 'the publish\'s answer did not list it a second time');
    });
  });

  group('THE PAGE KEEPS THE ROWS WHEN A PUSH OR A RETURN FINDS THE SERVER FAILING (review of Q1, L2)', () {
    testWidgets('A PUSH heard while the page is on screen, the read failing: the rows stay drawn and no error is said', (WidgetTester tester) async {
      final _Owner owner = _Owner();
      final PropertiesCubit cubit = _mineCubit(owner);
      final UsersCubit users = UsersCubit();
      addTearDown(cubit.close);
      addTearDown(users.close);
      await _openMine(tester, cubit, users);
      expect(_pill('منشور'), isTrue);
      owner.fail = true;
      ShownPageNudge.pushHeard();
      await tester.pump();
      await _settle(tester);
      expect(owner.firstPages, 2, reason: 'CONTROL: the push made the page read again, and the read failed');
      expect(_pill('منشور'), isTrue, reason: 'the rows the person had are still there');
      expect(find.textContaining('تعذر تحميل'), findsNothing, reason: 'a failed quiet read says nothing over a list the person had');
    });

    testWidgets('A RETURN (a page above popped), the read failing: the rows stay drawn and no error is said', (WidgetTester tester) async {
      final _Owner owner = _Owner();
      final PropertiesCubit cubit = _mineCubit(owner);
      final UsersCubit users = UsersCubit();
      addTearDown(cubit.close);
      addTearDown(users.close);
      await _openMine(tester, cubit, users);
      owner.fail = true;
      final NavigatorState nav = Navigator.of(tester.element(find.byType(MyPropertiesPage)));
      unawaited(nav.push(MaterialPageRoute<void>(builder: (_) => const Scaffold(body: Text('صفحة فوقها')))));
      await _settle(tester);
      nav.pop();
      await _settle(tester);
      expect(owner.firstPages, 2, reason: 'CONTROL: the return made the page read again, and the read failed');
      expect(_pill('منشور'), isTrue);
      expect(find.textContaining('تعذر تحميل'), findsNothing);
    });
  });

  group('THE FIRST OPENING SHOWS A LOADING STATE, never «no advert yet», until its first read lands (review of Q1, L6)', () {
    testWidgets('over a cubit whose last state is another list\'s, with nothing read', (WidgetTester tester) async {
      final _Owner owner = _Owner()..hold = Completer<void>();
      final _SayingCubit cubit = _SayingCubit(propertiesWrites: _Writes(), propertiesOwner: owner)..bind(_viewer);
      cubit.say(PropertiesStripState(properties: const <Property>[]));
      final UsersCubit users = UsersCubit();
      addTearDown(cubit.close);
      addTearDown(users.close);
      await _openMine(tester, cubit, users);
      expect(find.byType(CircularProgressIndicator), findsOneWidget);
      expect(find.textContaining('لم تنشر أي إعلان عقاري بعد'), findsNothing, reason: 'the person has adverts; the read has not said so yet');
      owner.hold!.complete();
      await _settle(tester);
      expect(find.byType(CircularProgressIndicator), findsNothing);
      expect(_pill('منشور'), isTrue);
    });

    testWidgets('A LIST READ AND EMPTY says so, at once, with no spinner (the loading state is only for a list not yet read)', (WidgetTester tester) async {
      final _Owner owner = _Owner()..total = 0;
      final PropertiesCubit cubit = _mineCubit(owner);
      final UsersCubit users = UsersCubit();
      addTearDown(cubit.close);
      addTearDown(users.close);
      await _openMine(tester, cubit, users);
      expect(find.byType(CircularProgressIndicator), findsNothing);
      expect(find.textContaining('لم تنشر أي إعلان عقاري بعد'), findsOneWidget);
    });
  });
}
