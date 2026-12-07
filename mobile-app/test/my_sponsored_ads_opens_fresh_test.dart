// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «إعلاناتي» IS READ FROM THE SERVER WHEN IT IS OPENED (pathwalk, 27 Nov 2026; the goods review's M4, the F46 staleness of the goods list found here too).
// After a moderator decided an ad, the list opened still showing «قيد المراجعة»: the page's own first read was `loadMine()`, which hands back what the cubit
// holds with NO time limit once it was read, and the cubit lives for the whole app; the decision is taken in the review queue, where this cubit hears nothing.
// TESTED THE WAY IT HAPPENED: a list already read, the page left, an ad decided on the server, the same cubit opened again. The rest holds the goods list's
// rules (goods_go_mine_test.dart), and the two bugs its review found in the first version (M2: a write made while the quiet read is out must not be undone
// when it lands). Fixtures: none phone-shaped (backend/etl/fixtures/known-numbers.txt).
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/sponsored_ads_owner.dart';
import 'package:real_state/data/api/sponsored_ads_reads.dart' show SponsoredAdsPage;
import 'package:real_state/data/api/sponsored_ads_writes.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/sponsored_ad_model.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_cubit.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_states.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/my_listings_page.dart' show kListingEditUnreadable;
import 'package:real_state/ui/pages/my_sponsored_ads_page.dart';
import 'package:real_state/ui/pages/sponsored_ad_form_page.dart';
import 'package:real_state/ui/widgets/reads_again_when_shown.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _viewer = '+966552160053';

SponsoredAd _ad({String id = 'a0', String status = 'pending', String title = 'إعلان للاختبار', bool isActive = true}) => SponsoredAd(
      id: id, title: title, details: 'خدمات', publisherPhone: _viewer, publisherName: 'مؤسسة', date: '2026-11-01 10:00:00.000000', contactPhone: '0552160053',
      location: 'الرياض', services: <String>['سباكة'], price: '١٢٥٠ ريال',
      status: status == 'approved' ? SponsoredAdStatus.approved : (status == 'rejected' ? SponsoredAdStatus.rejected : SponsoredAdStatus.pending),
      isActive: isActive,
    );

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
      name: 'مؤسسة', location: 'الرياض', date: '', serial: '', services: <dynamic>[], comments: <dynamic>[], phone: _viewer, stars: '',
      wasCustomer: true, jobsDone: <dynamic>[], assessments: <dynamic>[], imageUrl: '', hourlyRate: '', goods: <dynamic>[],
      projects: <dynamic>[], aboutMe: '',
    );

bool _drawn(Finder f) => f.evaluate().isNotEmpty;

/// The server's «إعلاناتي» as it stands: the ads the test moves ([status], [title]), each first-page read counted, optionally held.
class _Owner implements SponsoredAdsOwnerReads {
  String status = 'pending';
  String title = 'إعلان للاختبار';
  bool isActive = true;

  /// Ids the publisher deleted on the server: a read asked after that does not carry them.
  final Set<String> gone = <String>{};
  int firstPages = 0;
  int requests = 0;
  bool fail = false;
  Completer<void>? hold;

  /// Rows served after the first, for the paging cases: ids `a0`, `a1`, ... in pages of 50.
  int total = 1;

  @override
  Future<SponsoredAdsPage> fetchByPublisher(String phone, {PageCursor? startAfter, int? limit}) async {
    requests++;
    if (startAfter == null) firstPages++;
    // THE SERVER READS THE ROW WHEN IT IS ASKED: an answer held back is the list as it stood then, whatever is written meanwhile.
    final String askedStatus = status, askedTitle = title;
    final bool askedActive = isActive;
    final int askedTotal = total;
    final Set<String> askedGone = Set<String>.of(gone);
    if (hold != null) await hold!.future;
    if (fail) throw StateError('the network went away');
    final int from = startAfter == null ? 0 : int.parse((startAfter.token as String).substring(1)) + 1;
    final int end = from + 50 < askedTotal ? from + 50 : askedTotal;
    return SponsoredAdsPage(
      ads: <SponsoredAd>[
        for (int i = from; i < end; i++)
          if (!askedGone.contains('a$i')) _ad(id: 'a$i', status: askedStatus, title: askedTitle, isActive: askedActive),
      ],
      cursor: end < askedTotal ? PageCursor('m${end - 1}') : null,
      exhausted: end >= askedTotal,
    );
  }

  /// The announcement whole, as the owner's door answers it; null is a door that could not be read (no network, a timeout).
  SponsoredAd? whole;
  final List<String> details = <String>[];

  @override
  Future<SponsoredAd?> fetchMineDetail(String id, {required String phone}) async {
    details.add(id);
    return whole;
  }
}

class _Writes implements SponsoredAdsWrites {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// The publisher's own writes, each moving what the server holds (the fake [_Owner]) the way the real one does.
class _OwnWrites implements SponsoredAdsWrites {
  _OwnWrites(this.owner);
  final _Owner owner;
  @override
  Future<void> delete(String id) async => owner.gone.add(id);
  @override
  Future<void> setActive({required String id, required bool isActive}) async => owner.isActive = isActive;
  @override
  Future<void> renew(String id) async => owner.status = 'pending';

  @override
  Future<SponsoredAdStatus> updateContent(SponsoredAd ad) async {
    owner.title = ad.title;
    return SponsoredAdStatus.pending;
  }

  @override
  Future<String> publish(SponsoredAd ad) async {
    owner.total++;
    return 'a${owner.total - 1}';
  }
}

/// The same writes on a slow network: each COMMITS on the server when it is called and ANSWERS only when [answer] completes, so a read asked after the
/// commit can land before the answer (the order the owner's tap makes on a slow phone: the read asked first is answered first).
class _SlowWrites extends _OwnWrites {
  _SlowWrites(super.owner);
  Completer<void>? answer;

  @override
  Future<void> setActive({required String id, required bool isActive}) async {
    await super.setActive(id: id, isActive: isActive);
    await answer?.future;
  }

  @override
  Future<String> publish(SponsoredAd ad) async {
    final String id = await super.publish(ad);
    await answer?.future;
    return id;
  }
}

/// Says a state of its own, so a test can leave the cubit on one that is not «إعلاناتي»'s.
class _SayingCubit extends SponsoredCubit {
  _SayingCubit({required super.adsWrites, required super.adsOwner});
  void say(SponsoredStates state) => emit(state);
}

/// Lets what a cubit started without awaiting (the second read) run to its end, and says how many requests the server heard by then.
Future<int> _drained(_Owner owner) async {
  for (int i = 0; i < 10; i++) {
    await Future<void>.delayed(Duration.zero);
  }
  return owner.requests;
}

SponsoredCubit _mineCubit(_Owner owner, {String phone = _viewer}) => SponsoredCubit(adsWrites: _Writes(), adsOwner: owner)..bind(phone);

SponsoredCubit _writingCubit(_Owner owner) => SponsoredCubit(adsWrites: _OwnWrites(owner), adsOwner: owner)..bind(_viewer);

/// «إعلاناتي» over [cubit], the way the app opens it: a page of its own, under the providers the app gives it.
Future<void> _openMine(WidgetTester tester, SponsoredCubit cubit, UsersCubit users) async {
  isGuestUser = false;
  userPhone = _viewer;
  SharedPreferences.setMockInitialValues(<String, Object>{});
  await _pumpApp(
    tester,
    MultiBlocProvider(
      providers: <BlocProvider<dynamic>>[
        BlocProvider<SponsoredCubit>.value(value: cubit),
        BlocProvider<UsersCubit>.value(value: users),
      ],
      child: MySponsoredAdsPage(user: _user()),
    ),
  );
  await _settle(tester);
}

/// What the publisher's card says of where the ad stands: the pill's word.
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

  group('«إعلاناتي» shows the server\'s state when it is opened', () {
    testWidgets('THE BUG AS IT HAPPENED: a list already read, an ad decided where this cubit cannot hear it, the page opened again later',
        (WidgetTester tester) async {
      final _Owner owner = _Owner();
      final SponsoredCubit cubit = _mineCubit(owner);
      final UsersCubit users = UsersCubit();
      addTearDown(cubit.close);
      addTearDown(users.close);
      await _openMine(tester, cubit, users);
      expect(_pill('قيد المراجعة'), isTrue, reason: 'CONTROL: the first opening reads the list as it stood');
      expect(owner.firstPages, 1);

      // The page is left; a moderator refuses the ad in the review queue, and the cubit is told nothing.
      await tester.pumpWidget(const SizedBox.shrink());
      owner.status = 'rejected';

      await _openMine(tester, cubit, users);
      expect(owner.firstPages, 2, reason: 'the server was asked again, though the cubit held a read from earlier');
      expect(_pill('مرفوض'), isTrue);
      expect(_pill('قيد المراجعة'), isFalse, reason: 'never the list as it stood');
    });

    testWidgets('THE HELD LIST IS DRAWN AT ONCE and replaced when the server answers, with no skeleton between: nothing blinks', (WidgetTester tester) async {
      final _Owner owner = _Owner();
      final SponsoredCubit cubit = _mineCubit(owner);
      final UsersCubit users = UsersCubit();
      addTearDown(cubit.close);
      addTearDown(users.close);
      await _openMine(tester, cubit, users);
      await tester.pumpWidget(const SizedBox.shrink());
      owner.status = 'rejected';
      owner.hold = Completer<void>();

      await _openMine(tester, cubit, users);
      expect(owner.firstPages, 2);
      expect(_pill('قيد المراجعة'), isTrue, reason: 'what the cubit holds is drawn while the read is out');
      expect(find.byType(CircularProgressIndicator), findsNothing, reason: 'no skeleton over rows that are already there');

      owner.hold!.complete();
      await _settle(tester);
      expect(_pill('مرفوض'), isTrue);
      expect(_pill('قيد المراجعة'), isFalse);
    });

    testWidgets('A PUSH HEARD WHILE THE LIST IS ON SCREEN reads it again quietly: the decision\'s push turns «قيد المراجعة» into «مرفوض» with no skeleton',
        (WidgetTester tester) async {
      final _Owner owner = _Owner();
      final SponsoredCubit cubit = _mineCubit(owner);
      final UsersCubit users = UsersCubit();
      addTearDown(cubit.close);
      addTearDown(users.close);
      await _openMine(tester, cubit, users);
      expect(_pill('قيد المراجعة'), isTrue);

      owner.status = 'rejected';
      owner.hold = Completer<void>();
      ShownPageNudge.pushHeard();
      await tester.pump();
      await _settle(tester);
      expect(owner.firstPages, 2, reason: 'the push made the page read again');
      expect(find.byType(CircularProgressIndicator), findsNothing);
      expect(_pill('قيد المراجعة'), isTrue, reason: 'still the rows it had, while the read is out');

      owner.hold!.complete();
      await _settle(tester);
      expect(_pill('مرفوض'), isTrue);
    });

    testWidgets('A PAGE OPENED OVER A LIST NEVER READ reads it once, the first reading it always was, shows a loading state meanwhile and draws the list when it lands',
        (WidgetTester tester) async {
      final _Owner owner = _Owner()..hold = Completer<void>();
      final SponsoredCubit cubit = _mineCubit(owner);
      final UsersCubit users = UsersCubit();
      addTearDown(cubit.close);
      addTearDown(users.close);
      await _openMine(tester, cubit, users);
      expect(owner.firstPages, 1);
      expect(owner.requests, 1, reason: 'one read, not a first one and a quiet one on top of it');
      expect(find.byType(CircularProgressIndicator), findsOneWidget, reason: 'the read has not said what the publisher holds: it says it is loading');
      expect(find.textContaining('لم تنشر أي إعلان بعد'), findsNothing, reason: 'a publisher with ads is not told for a moment that he has none');
      expect(find.text('أنشئ إعلانك الأول'), findsNothing);
      owner.hold!.complete();
      await _settle(tester);
      expect(find.byType(CircularProgressIndicator), findsNothing);
      expect(_pill('قيد المراجعة'), isTrue);
      expect(owner.requests, 1);
    });

    testWidgets('A PAGE OPENED AGAIN AFTER A READ THAT FAILED keeps what was shown, and no error', (WidgetTester tester) async {
      final _Owner owner = _Owner();
      final SponsoredCubit cubit = _mineCubit(owner);
      final UsersCubit users = UsersCubit();
      addTearDown(cubit.close);
      addTearDown(users.close);
      await _openMine(tester, cubit, users);
      await tester.pumpWidget(const SizedBox.shrink());
      owner.fail = true;
      await _openMine(tester, cubit, users);
      expect(_pill('قيد المراجعة'), isTrue, reason: 'the read failed and said nothing: what was shown stays');
      expect(find.textContaining('تعذر تحميل'), findsNothing);
    });
  });

  group('the cubit\'s quiet read', () {
    test('NOBODY SIGNED IN is told there is nothing, at no read', () async {
      final _Owner owner = _Owner();
      final SponsoredCubit cubit = _mineCubit(owner, phone: '');
      addTearDown(cubit.close);
      await cubit.openMine();
      await cubit.readMineAgain();
      expect(owner.requests, 0);
      expect((cubit.state as SponsoredMineState).isEmpty, isTrue);
    });

    test('SIGNED OUT AFTER A LIST WAS READ: nothing is asked of the server (it has no account to ask as), and the list says it is empty', () async {
      final _Owner owner = _Owner();
      final SponsoredCubit cubit = _mineCubit(owner);
      addTearDown(cubit.close);
      await cubit.loadMine();
      owner.requests = 0;
      cubit.bind('');
      await cubit.openMine();
      await cubit.readMineAgain();
      expect(owner.requests, 0);
      expect((cubit.state as SponsoredMineState).isEmpty, isTrue);
    });

    test('A FAILED READ KEEPS WHAT WAS SHOWN and says nothing: no error state, no emptied list', () async {
      final _Owner owner = _Owner();
      final SponsoredCubit cubit = _mineCubit(owner);
      addTearDown(cubit.close);
      await cubit.loadMine();
      expect(cubit.mine, hasLength(1));
      final List<SponsoredStates> heard = <SponsoredStates>[];
      final StreamSubscription<SponsoredStates> sub = cubit.stream.listen(heard.add);
      owner.fail = true;
      await cubit.readMineAgain();
      await cubit.openMine();
      await sub.cancel();
      expect(cubit.mine, hasLength(1));
      expect(cubit.mine.single.status, SponsoredAdStatus.pending);
      expect(heard.whereType<SponsoredMineState>().where((SponsoredMineState s) => s.error != null), isEmpty, reason: 'a quiet read has no error to show');
      expect(heard.whereType<SponsoredMineState>().where((SponsoredMineState s) => s.isEmpty), isEmpty, reason: 'and the held rows were never emptied');
    });

    test('WHAT THE CUBIT HOLDS IS DRAWN AT ONCE even when the last state it said was another list\'s: «إعلاناتي» never opens on a skeleton over rows it has',
        () async {
      final _Owner owner = _Owner();
      final SponsoredCubit cubit = _mineCubit(owner);
      addTearDown(cubit.close);
      await cubit.loadMine();
      // A state that is not «إعلاناتي»'s: a pause the fake writes refuse, which is what the page would open over after a decision elsewhere.
      await cubit.setActive(ad: cubit.mine.single, isActive: false);
      expect(cubit.state, isA<SponsoredActionFailureState>(), reason: 'CONTROL: the last state is not a list\'s');
      owner.hold = Completer<void>();
      final Future<void> opening = cubit.openMine();
      final SponsoredStates held = cubit.state;
      expect(held, isA<SponsoredMineState>(), reason: 'the rows it holds were said again before the server answered');
      expect((held as SponsoredMineState).ads, hasLength(1));
      expect(held.loadingMore, isFalse);
      owner.hold!.complete();
      await opening;
    });

    test('AN ANSWER THAT COMES BACK AFTER ANOTHER ACCOUNT SIGNED IN is not that account\'s list', () async {
      final _Owner owner = _Owner();
      final SponsoredCubit cubit = _mineCubit(owner);
      addTearDown(cubit.close);
      await cubit.loadMine();
      owner.hold = Completer<void>();
      final Future<void> reading = cubit.readMineAgain();
      cubit.bind('+966552180011');
      owner.hold!.complete();
      final List<SponsoredStates> heard = <SponsoredStates>[];
      final StreamSubscription<SponsoredStates> sub = cubit.stream.listen(heard.add);
      await reading;
      await _drained(owner);
      await sub.cancel();
      expect(heard.whereType<SponsoredMineState>(), isEmpty, reason: 'the first account\'s rows were not said to the second\'s «إعلاناتي»');
    });

    test('THE ROWS WALKED ARE READ AGAIN, as many as the list holds up to three requests; the cursor goes on from the new last row', () async {
      final _Owner owner = _Owner()..total = 200;
      final SponsoredCubit cubit = _mineCubit(owner);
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
      expect(cubit.mine.map((SponsoredAd a) => a.id).toSet(), hasLength(200), reason: 'the next page went on from the new cursor: no row twice, none skipped');
      owner.requests = 0;
      await cubit.readMineAgain();
      expect(owner.requests, SponsoredCubit.mineAgainMaxPages, reason: 'bounded: two hundred rows are read three pages deep and no further');
      expect(cubit.mine, hasLength(150));
      expect(cubit.mineCompleted, isFalse);
    });

    group('A WRITE MADE WHILE THE QUIET READ IS OUT is not undone when the read lands (the read was asked before it, so it answers with what was)', () {
      test('A DELETE: the deleted ad does not come back, and the list is read again once', () async {
        final _Owner owner = _Owner()..total = 2;
        final SponsoredCubit cubit = _writingCubit(owner);
        addTearDown(cubit.close);
        await cubit.loadMine();
        expect(cubit.mine.map((SponsoredAd a) => a.id), <String>['a0', 'a1']);
        owner.hold = Completer<void>();
        final Future<void> quiet = cubit.openMine();
        await Future<void>.delayed(Duration.zero);
        final int out = owner.requests;
        expect(await cubit.deleteAd(cubit.mine.firstWhere((SponsoredAd a) => a.id == 'a0')), isTrue);
        expect(cubit.mine.map((SponsoredAd a) => a.id), <String>['a1'], reason: 'removed here at once');
        owner.hold!.complete();
        await quiet;
        expect(await _drained(owner), out + 1, reason: 'one more read, asked after the delete, and then the loop ends');
        expect(cubit.mine.map((SponsoredAd a) => a.id), <String>['a1'], reason: 'the answer asked before the delete did not bring the ad back');
        expect(await _drained(owner), out + 1, reason: 'nothing keeps reading');
      });

      test('A PAUSE: the row ends paused, and the answer asked before it is never drawn, not even for a moment', () async {
        final _Owner owner = _Owner()..status = 'approved';
        final SponsoredCubit cubit = _writingCubit(owner);
        addTearDown(cubit.close);
        await cubit.loadMine();
        owner.hold = Completer<void>();
        final Future<void> quiet = cubit.openMine();
        await Future<void>.delayed(Duration.zero);
        final int out = owner.requests;
        final List<SponsoredStates> heard = <SponsoredStates>[];
        final StreamSubscription<SponsoredStates> sub = cubit.stream.listen(heard.add);
        expect(await cubit.setActive(ad: cubit.mine.single, isActive: false), isTrue);
        owner.hold!.complete();
        await quiet;
        expect(await _drained(owner), out + 1, reason: 'the second read the write asked for was sent, once');
        await sub.cancel();
        expect(cubit.mine.single.isActive, isFalse, reason: 'the row the server holds, not the one it held when the first read was asked');
        expect(
          heard.whereType<SponsoredMineState>().expand((SponsoredMineState s) => s.ads).where((SponsoredAd a) => a.isActive),
          isEmpty,
          reason: 'the answer asked before the write was never drawn: the ad does not flash back to running',
        );
      });

      test('A RENEWAL: the ad stays in review when the read from before it lands', () async {
        final _Owner owner = _Owner()..status = 'approved';
        final SponsoredCubit cubit = _writingCubit(owner);
        addTearDown(cubit.close);
        await cubit.loadMine();
        owner.hold = Completer<void>();
        final Future<void> quiet = cubit.openMine();
        await Future<void>.delayed(Duration.zero);
        expect(await cubit.renew(cubit.mine.single), isNull);
        expect(cubit.mine.single.status, SponsoredAdStatus.pending);
        owner.hold!.complete();
        await quiet;
        await _drained(owner);
        expect(cubit.mine.single.status, SponsoredAdStatus.pending, reason: 'the read asked before the renewal did not put the ended ad back');
      });

      test('AN EDIT: the edited title stays when the read from before it lands', () async {
        final _Owner owner = _Owner();
        final SponsoredCubit cubit = _writingCubit(owner);
        addTearDown(cubit.close);
        await cubit.loadMine();
        owner.hold = Completer<void>();
        final Future<void> quiet = cubit.openMine();
        await Future<void>.delayed(Duration.zero);
        expect(await cubit.resubmit(_ad(title: 'عنوان بعد التعديل')), isTrue);
        expect(cubit.mine.single.title, 'عنوان بعد التعديل');
        owner.hold!.complete();
        await quiet;
        await _drained(owner);
        expect(cubit.mine.single.title, 'عنوان بعد التعديل', reason: 'the read asked before the edit did not put the old title back');
      });

      test('A NEW AD: the row just published is still there when the read from before it lands', () async {
        final _Owner owner = _Owner();
        final SponsoredCubit cubit = _writingCubit(owner);
        addTearDown(cubit.close);
        await cubit.loadMine();
        owner.hold = Completer<void>();
        final Future<void> quiet = cubit.openMine();
        await Future<void>.delayed(Duration.zero);
        expect(await cubit.publish(_ad(title: 'إعلان جديد')), 'a1');
        owner.hold!.complete();
        await quiet;
        await _drained(owner);
        expect(cubit.mine.map((SponsoredAd a) => a.id).toSet(), <String>{'a0', 'a1'}, reason: 'the answer asked before the publish did not take the new ad away');
      });

      test('A WRITE WHILE A PAGE IS BEING READ (the next fifty, not the quiet read): the page asked before it is not applied, and the rows are read again', () async {
        final _Owner owner = _Owner()..total = 100..status = 'approved';
        final SponsoredCubit cubit = _writingCubit(owner);
        addTearDown(cubit.close);
        await cubit.loadMine();
        expect(cubit.mine, hasLength(50));
        owner.hold = Completer<void>();
        final Future<void> page = cubit.loadMine(more: true);
        await Future<void>.delayed(Duration.zero);
        expect(await cubit.setActive(ad: cubit.mine.first, isActive: false), isTrue);
        owner.hold!.complete();
        await page;
        await _drained(owner);
        expect(cubit.mine, hasLength(50), reason: 'the page asked before the write was not applied; the rows held were read again');
        expect(cubit.mine.where((SponsoredAd a) => a.isActive), isEmpty, reason: 'every row read again after the write');
        expect(cubit.mineCompleted, isFalse);
        await cubit.loadMine(more: true);
        expect(cubit.mine, hasLength(100), reason: 'the next page is read when asked for again, from the cursor of the rows read after the write');
        expect(cubit.mine.where((SponsoredAd a) => a.isActive), isEmpty);
      });

      test('A WRITE WHILE A RESET IS BEING READ (a pull): the first page asked before it does not undo it', () async {
        final _Owner owner = _Owner()..total = 2;
        final SponsoredCubit cubit = _writingCubit(owner);
        addTearDown(cubit.close);
        await cubit.loadMine();
        owner.hold = Completer<void>();
        final Future<void> pull = cubit.loadMine(reset: true);
        await Future<void>.delayed(Duration.zero);
        // The ad is deleted from another card while the pull is out.
        await cubit.deleteAd(_ad(id: 'a0'));
        owner.hold!.complete();
        await pull;
        await _drained(owner);
        expect(cubit.mine.map((SponsoredAd a) => a.id), <String>['a1'], reason: 'the pull asked before the delete did not bring the ad back');
      });

      test('A RESET ASKED WHILE A QUIET READ IS OUT is not lost: it waits for that read, then reads from the first page', () async {
        final _Owner owner = _Owner();
        final SponsoredCubit cubit = _writingCubit(owner);
        addTearDown(cubit.close);
        await cubit.loadMine();
        owner.requests = 0;
        owner.hold = Completer<void>();
        final Future<void> quiet = cubit.openMine();
        await Future<void>.delayed(Duration.zero);
        owner.status = 'rejected';
        final Future<void> pull = cubit.loadMine(reset: true);
        await Future<void>.delayed(Duration.zero);
        expect(owner.requests, 1, reason: 'asked on top of the one out: it is not');
        final Completer<void> gate = owner.hold!;
        owner.hold = null;
        gate.complete();
        await quiet;
        await pull;
        expect(owner.requests, 2, reason: 'the reset waited, then was read');
        expect(cubit.mine.single.status, SponsoredAdStatus.rejected);
      });

      test('NO WRITE, NO SECOND READ: a read that lands with nothing written meanwhile is the only one', () async {
        final _Owner owner = _Owner();
        final SponsoredCubit cubit = _writingCubit(owner);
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
      final SponsoredCubit cubit = _mineCubit(owner);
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
      final SponsoredCubit cubit = _mineCubit(owner);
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
      final List<SponsoredStates> heard = <SponsoredStates>[];
      final StreamSubscription<SponsoredStates> sub = cubit.stream.listen(heard.add);
      final Future<void> opening = cubit.openMine();
      await Future<void>.delayed(Duration.zero);
      expect(heard.whereType<SponsoredMineState>(), hasLength(1), reason: 'the held rows were said again at once, with the read still out');
      owner.hold!.complete();
      await opening;
      await _drained(owner);
      await sub.cancel();
    });

    test('A LIST READ BUT EMPTY is read again too: an ad published from another device shows without a pull', () async {
      final _Owner owner = _Owner()..total = 0;
      final SponsoredCubit cubit = _mineCubit(owner);
      addTearDown(cubit.close);
      await cubit.loadMine();
      expect(cubit.mine, isEmpty, reason: 'CONTROL: nothing to show yet');
      owner.total = 1;
      await cubit.openMine();
      expect(cubit.mine.map((SponsoredAd a) => a.id), <String>['a0']);
    });
  });

  group('THE PUBLISHER\'S OWN WRITE ANSWERS AFTER THE QUIET READ HAS LANDED (review of Q1, M1): the flag goes onto the row «إعلاناتي» holds by its id, not onto the object the page passed', () {
    test('A2 A PAUSE while the opening read is out: the row ends paused', () async {
      final _Owner owner = _Owner()..status = 'approved';
      final _SlowWrites writes = _SlowWrites(owner);
      final SponsoredCubit cubit = SponsoredCubit(adsWrites: writes, adsOwner: owner)..bind(_viewer);
      addTearDown(cubit.close);
      await cubit.loadMine();
      final SponsoredAd drawn = cubit.mine.single;
      owner.hold = Completer<void>();
      final Future<void> opening = cubit.openMine();
      await Future<void>.delayed(Duration.zero);
      writes.answer = Completer<void>();
      final Future<bool> write = cubit.setActive(ad: drawn, isActive: false);
      await Future<void>.delayed(Duration.zero);
      owner.hold!.complete();
      await opening;
      expect(cubit.mine.single.isActive, isTrue, reason: 'CONTROL: the read asked before the commit landed first, and says it is running');
      writes.answer!.complete();
      expect(await write, isTrue);
      await _drained(owner);
      expect(cubit.mine.single.isActive, isFalse, reason: 'the server holds it paused');
      expect(drawn.isActive, isFalse, reason: 'and the object the page passed says it too');
    });

    test('B1 A SHEET OR A SWITCH HELD OVER THE ROW BEFORE THE READ SWAPPED THE ROWS: the flag still goes onto the row drawn', () async {
      final _Owner owner = _Owner()..status = 'approved';
      final SponsoredCubit cubit = SponsoredCubit(adsWrites: _OwnWrites(owner), adsOwner: owner)..bind(_viewer);
      addTearDown(cubit.close);
      await cubit.loadMine();
      final SponsoredAd held = cubit.mine.single;
      await cubit.openMine();
      expect(identical(held, cubit.mine.single), isFalse, reason: 'CONTROL: the read replaced the object the page holds');
      expect(await cubit.setActive(ad: held, isActive: false), isTrue);
      expect(cubit.mine.single.isActive, isFalse);
    });

    test('B2 THE RETURN PATH (a pull: a reset read) lands the same way, and the row ends paused too', () async {
      final _Owner owner = _Owner()..status = 'approved';
      final SponsoredCubit cubit = SponsoredCubit(adsWrites: _OwnWrites(owner), adsOwner: owner)..bind(_viewer);
      addTearDown(cubit.close);
      await cubit.loadMine();
      final SponsoredAd held = cubit.mine.single;
      await cubit.loadMine(reset: true);
      expect(identical(held, cubit.mine.single), isFalse, reason: 'CONTROL: the reset replaced the object the page holds');
      expect(await cubit.setActive(ad: held, isActive: false), isTrue);
      expect(cubit.mine.single.isActive, isFalse);
    });

    test('ONLY THE ROW OF THAT ID is changed: the others stay as the server holds them', () async {
      final _Owner owner = _Owner()..status = 'approved'..total = 2;
      final SponsoredCubit cubit = SponsoredCubit(adsWrites: _OwnWrites(owner), adsOwner: owner)..bind(_viewer);
      addTearDown(cubit.close);
      await cubit.loadMine();
      final SponsoredAd first = cubit.mine.firstWhere((SponsoredAd a) => a.id == 'a0');
      await cubit.openMine();
      expect(await cubit.setActive(ad: first, isActive: false), isTrue);
      expect(cubit.mine.firstWhere((SponsoredAd a) => a.id == 'a0').isActive, isFalse);
      expect(cubit.mine.firstWhere((SponsoredAd a) => a.id == 'a1').isActive, isTrue);
    });
  });

  group('A PUSH HEARD WHILE A READ IS OUT is read once more when it lands (review of Q1, L1)', () {
    test('C1 the decision made after the opening read was asked: the push\'s read is asked again when the opening one lands, and shows it', () async {
      final _Owner owner = _Owner();
      final SponsoredCubit cubit = _mineCubit(owner);
      addTearDown(cubit.close);
      await cubit.loadMine();
      owner.hold = Completer<void>();
      final Future<void> opening = cubit.openMine();
      await Future<void>.delayed(Duration.zero);
      owner.status = 'approved';
      final Future<void> push = cubit.readMineAgain();
      await Future<void>.delayed(Duration.zero);
      final Completer<void> gate = owner.hold!;
      owner.hold = null;
      gate.complete();
      await opening;
      await push;
      await _drained(owner);
      expect(cubit.mine.single.status, SponsoredAdStatus.approved, reason: 'the push\'s read was not lost');
    });

    test('SEVERAL PUSHES during one read are ONE more read, and nothing keeps reading after it', () async {
      final _Owner owner = _Owner();
      final SponsoredCubit cubit = _mineCubit(owner);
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
      final SponsoredCubit cubit = _mineCubit(owner);
      addTearDown(cubit.close);
      await cubit.loadMine();
      owner.requests = 0;
      await cubit.openMine();
      expect(await _drained(owner), 1);
    });
  });

  group('A NEW AD the quiet read already carried is not listed twice (review of Q1, N3)', () {
    test('the server committed the publish, a read asked after it landed, then the publish answered: one row for the id', () async {
      final _Owner owner = _Owner();
      final _SlowWrites writes = _SlowWrites(owner);
      final SponsoredCubit cubit = SponsoredCubit(adsWrites: writes, adsOwner: owner)..bind(_viewer);
      addTearDown(cubit.close);
      await cubit.loadMine();
      writes.answer = Completer<void>();
      final Future<String?> publishing = cubit.publish(_ad(title: 'إعلان جديد'));
      await Future<void>.delayed(Duration.zero);
      await cubit.openMine();
      expect(cubit.mine.map((SponsoredAd a) => a.id), <String>['a0', 'a1'], reason: 'CONTROL: the read asked after the commit already carries it');
      writes.answer!.complete();
      expect(await publishing, 'a1');
      await _drained(owner);
      expect(cubit.mine.where((SponsoredAd a) => a.id == 'a1'), hasLength(1), reason: 'the publish\'s answer did not list it a second time');
    });
  });

  group('THE PAGE KEEPS THE ROWS WHEN A PUSH OR A RETURN FINDS THE SERVER FAILING (review of Q1, L2)', () {
    testWidgets('A PUSH heard while the page is on screen, the read failing: the rows stay drawn and no list is emptied', (WidgetTester tester) async {
      final _Owner owner = _Owner();
      final SponsoredCubit cubit = _mineCubit(owner);
      final UsersCubit users = UsersCubit();
      addTearDown(cubit.close);
      addTearDown(users.close);
      await _openMine(tester, cubit, users);
      expect(_pill('قيد المراجعة'), isTrue);
      owner.fail = true;
      ShownPageNudge.pushHeard();
      await tester.pump();
      await _settle(tester);
      expect(owner.firstPages, 2, reason: 'CONTROL: the push made the page read again, and the read failed');
      expect(_pill('قيد المراجعة'), isTrue, reason: 'the rows the person had are still there');
      expect(find.textContaining('لم تنشر أي إعلان بعد'), findsNothing, reason: 'a failed quiet read does not empty the list into «no advert»');
    });

    testWidgets('A RETURN (a page above popped), the read failing: the rows stay drawn', (WidgetTester tester) async {
      final _Owner owner = _Owner();
      final SponsoredCubit cubit = _mineCubit(owner);
      final UsersCubit users = UsersCubit();
      addTearDown(cubit.close);
      addTearDown(users.close);
      await _openMine(tester, cubit, users);
      owner.fail = true;
      final NavigatorState nav = Navigator.of(tester.element(find.byType(MySponsoredAdsPage)));
      unawaited(nav.push(MaterialPageRoute<void>(builder: (_) => const Scaffold(body: Text('صفحة فوقها')))));
      await _settle(tester);
      nav.pop();
      await _settle(tester);
      expect(owner.firstPages, 2, reason: 'CONTROL: the return made the page read again, and the read failed');
      expect(_pill('قيد المراجعة'), isTrue);
      expect(find.textContaining('لم تنشر أي إعلان بعد'), findsNothing);
    });
  });

  group('THE FIRST OPENING SHOWS A LOADING STATE, never «no ad yet», until its first read lands (review of Q1, L6)', () {
    testWidgets('over a cubit whose last state is another list\'s, with nothing read', (WidgetTester tester) async {
      final _Owner owner = _Owner()..hold = Completer<void>();
      final _SayingCubit cubit = _SayingCubit(adsWrites: _Writes(), adsOwner: owner)..bind(_viewer);
      cubit.say(SponsoredStripState(ads: const <SponsoredAd>[]));
      final UsersCubit users = UsersCubit();
      addTearDown(cubit.close);
      addTearDown(users.close);
      await _openMine(tester, cubit, users);
      expect(find.byType(CircularProgressIndicator), findsOneWidget);
      expect(find.textContaining('لم تنشر أي إعلان بعد'), findsNothing);
      owner.hold!.complete();
      await _settle(tester);
      expect(find.byType(CircularProgressIndicator), findsNothing);
      expect(_pill('قيد المراجعة'), isTrue);
    });

    testWidgets('A LIST READ AND EMPTY says so, at once, with no spinner (the loading state is only for a list not yet read)', (WidgetTester tester) async {
      final _Owner owner = _Owner()..total = 0;
      final SponsoredCubit cubit = _mineCubit(owner);
      final UsersCubit users = UsersCubit();
      addTearDown(cubit.close);
      addTearDown(users.close);
      await _openMine(tester, cubit, users);
      expect(find.byType(CircularProgressIndicator), findsNothing);
      expect(find.textContaining('لم تنشر أي إعلان بعد'), findsOneWidget);
    });

    testWidgets('NOBODY SIGNED IN: the empty message at once, no read, no spinner', (WidgetTester tester) async {
      final _Owner owner = _Owner();
      final SponsoredCubit cubit = _mineCubit(owner, phone: '');
      final UsersCubit users = UsersCubit();
      addTearDown(cubit.close);
      addTearDown(users.close);
      await _openMine(tester, cubit, users);
      expect(owner.requests, 0);
      expect(find.byType(CircularProgressIndicator), findsNothing);
      expect(find.textContaining('لم تنشر أي إعلان بعد'), findsOneWidget);
    });
  });

  group('A FAILED FIRST READ SAYS SO, and does not tell a publisher who may have ads that he has none (review of Q1, R1; pathwalk 28 Nov, Q2 item 1)', () {
    const String failed = 'تعذر تحميل إعلاناتك، تحقق من الاتصال';

    testWidgets('the first read fails: «تعذر تحميل إعلاناتك، تحقق من الاتصال», never «لم تنشر أي إعلان بعد», and no «أنشئ إعلانك الأول» under it',
        (WidgetTester tester) async {
      final _Owner owner = _Owner()..fail = true;
      final SponsoredCubit cubit = _mineCubit(owner);
      final UsersCubit users = UsersCubit();
      addTearDown(cubit.close);
      addTearDown(users.close);
      await _openMine(tester, cubit, users);
      expect(owner.requests, 1, reason: 'CONTROL: the page asked, and the server failed');
      expect(find.text(failed), findsOneWidget);
      expect(find.textContaining('لم تنشر أي إعلان بعد'), findsNothing);
      expect(find.text('أنشئ إعلانك الأول'), findsNothing);
      expect(find.byType(CircularProgressIndicator), findsNothing, reason: 'it is an answer, not a loading state');
    });

    testWidgets('a pull reads again: the server back, the publisher\'s ad is drawn and the failure sentence goes', (WidgetTester tester) async {
      final _Owner owner = _Owner()..fail = true;
      final SponsoredCubit cubit = _mineCubit(owner);
      final UsersCubit users = UsersCubit();
      addTearDown(cubit.close);
      addTearDown(users.close);
      await _openMine(tester, cubit, users);
      expect(find.text(failed), findsOneWidget, reason: 'CONTROL: failed first');
      owner.fail = false;
      final RefreshIndicatorState pull = tester.state<RefreshIndicatorState>(find.byType(RefreshIndicator).first);
      unawaited(pull.show());
      await _settle(tester);
      expect(owner.requests, 2, reason: 'the pull asked again');
      expect(find.text(failed), findsNothing);
      expect(_pill('قيد المراجعة'), isTrue, reason: 'the ad the server had all along');
    });

    testWidgets('a pull that fails again says the same sentence (it never turns into «لم تنشر أي إعلان بعد»)', (WidgetTester tester) async {
      final _Owner owner = _Owner()..fail = true;
      final SponsoredCubit cubit = _mineCubit(owner);
      final UsersCubit users = UsersCubit();
      addTearDown(cubit.close);
      addTearDown(users.close);
      await _openMine(tester, cubit, users);
      final RefreshIndicatorState pull = tester.state<RefreshIndicatorState>(find.byType(RefreshIndicator).first);
      unawaited(pull.show());
      await _settle(tester);
      expect(owner.requests, 2, reason: 'CONTROL: the pull asked');
      expect(find.text(failed), findsOneWidget);
      expect(find.text('أنشئ إعلانك الأول'), findsNothing);
    });

    testWidgets('a RETURN to the page (a page above popped) reads again, and the server back, the ad is drawn', (WidgetTester tester) async {
      final _Owner owner = _Owner()..fail = true;
      final SponsoredCubit cubit = _mineCubit(owner);
      final UsersCubit users = UsersCubit();
      addTearDown(cubit.close);
      addTearDown(users.close);
      await _openMine(tester, cubit, users);
      expect(find.text(failed), findsOneWidget, reason: 'CONTROL: failed first');
      owner.fail = false;
      final NavigatorState nav = Navigator.of(tester.element(find.byType(MySponsoredAdsPage)));
      unawaited(nav.push(MaterialPageRoute<void>(builder: (_) => const Scaffold(body: Text('صفحة فوقها')))));
      await _settle(tester);
      nav.pop();
      await _settle(tester);
      expect(owner.firstPages, 2, reason: 'the return asked again');
      expect(find.text(failed), findsNothing);
      expect(_pill('قيد المراجعة'), isTrue);
    });

    testWidgets('CONTROL: a read that SUCCEEDS with no ad still says «لم تنشر أي إعلان بعد» and offers «أنشئ إعلانك الأول»', (WidgetTester tester) async {
      final _Owner owner = _Owner()..total = 0;
      final SponsoredCubit cubit = _mineCubit(owner);
      final UsersCubit users = UsersCubit();
      addTearDown(cubit.close);
      addTearDown(users.close);
      await _openMine(tester, cubit, users);
      expect(find.textContaining('لم تنشر أي إعلان بعد'), findsOneWidget);
      expect(find.text('أنشئ إعلانك الأول'), findsOneWidget);
      expect(find.text(failed), findsNothing);
    });

    testWidgets('A LATER read failing (ads already on screen) keeps the ads and says no failure sentence over them', (WidgetTester tester) async {
      final _Owner owner = _Owner();
      final SponsoredCubit cubit = _mineCubit(owner);
      final UsersCubit users = UsersCubit();
      addTearDown(cubit.close);
      addTearDown(users.close);
      await _openMine(tester, cubit, users);
      expect(_pill('قيد المراجعة'), isTrue, reason: 'CONTROL: the ad is on screen');
      owner.fail = true;
      ShownPageNudge.pushHeard();
      await tester.pump();
      await _settle(tester);
      expect(owner.firstPages, 2, reason: 'CONTROL: the later read was made, and failed');
      expect(_pill('قيد المراجعة'), isTrue);
      expect(find.text(failed), findsNothing);
      expect(find.textContaining('لم تنشر أي إعلان بعد'), findsNothing);
    });

    testWidgets('A NEXT PAGE failing (ads already on screen) keeps the ads: the whole-page sentence is for a list with nothing read', (WidgetTester tester) async {
      final _Owner owner = _Owner()..total = 120;
      final SponsoredCubit cubit = _mineCubit(owner);
      final UsersCubit users = UsersCubit();
      addTearDown(cubit.close);
      addTearDown(users.close);
      await _openMine(tester, cubit, users);
      expect(_pill('قيد المراجعة'), isTrue, reason: 'CONTROL: the first page is on screen');
      owner.fail = true;
      await cubit.loadMine(more: true);
      await _settle(tester);
      expect(cubit.mineFailed, isTrue, reason: 'CONTROL: the next page failed, and the cubit says so');
      expect(_pill('قيد المراجعة'), isTrue, reason: 'the rows read are still drawn');
      expect(find.text(failed), findsNothing);
    });
  });

  group('«تعديل» NEVER OPENS FROM THE CARD (goods\' F18, the same shape: the card carries no uploads, and the save puts the announcement back as the form holds it)', () {
    testWidgets('the announcement could not be read whole: the sentence word for word, NO form, and the list read again', (WidgetTester tester) async {
      final _Owner owner = _Owner();
      final SponsoredCubit cubit = _mineCubit(owner);
      final UsersCubit users = UsersCubit();
      addTearDown(cubit.close);
      addTearDown(users.close);
      await _openMine(tester, cubit, users);
      final int before = owner.firstPages;
      await tester.tap(find.text('تعديل'));
      await _settle(tester);
      expect(owner.details, <String>['a0'], reason: 'CONTROL: the owner\'s door was asked');
      expect(find.byType(SponsoredAdFormPage), findsNothing, reason: 'the form opened from the card');
      expect(find.text('تعذّر فتح الإعلان للتعديل، تحقق من الاتصال وحاول مرة أخرى'), findsOneWidget);
      expect(kSponsoredEditUnreadable, kListingEditUnreadable, reason: 'one sentence for the same case, goods\' word for word');
      expect(owner.firstPages, greaterThan(before), reason: 'the list was not read again');
      await tester.pump(const Duration(seconds: 5));
    });

    testWidgets('CONTROL: read whole, the form opens with the announcement the owner\'s door answered, and no sentence', (WidgetTester tester) async {
      final _Owner owner = _Owner()..whole = _ad(title: 'الإعلان كاملًا من باب المالك');
      final SponsoredCubit cubit = _mineCubit(owner);
      final UsersCubit users = UsersCubit();
      addTearDown(cubit.close);
      addTearDown(users.close);
      await _openMine(tester, cubit, users);
      await tester.tap(find.text('تعديل'));
      await _settle(tester);
      expect(find.byType(SponsoredAdFormPage), findsOneWidget);
      expect(tester.widget<SponsoredAdFormPage>(find.byType(SponsoredAdFormPage)).existing?.title, 'الإعلان كاملًا من باب المالك');
      expect(find.text(kSponsoredEditUnreadable), findsNothing);
    });
  });
}
