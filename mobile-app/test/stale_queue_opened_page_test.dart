// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Q3 (pwR5-Q3b): a decision pressed INSIDE the opened page (the bar under a goods listing, a property or a sponsored advert, opened from the
// review queue) that the server refuses because the item moved since the screen drew it (409 `state_changed`, a colleague decided it first)
// closes the opened page: the item has left the queue, and a page that stayed would keep a live «اعتماد» for something already decided. So does
// a 404 now (a decided or withdrawn item, said as gone). Any other failure keeps the page open for another try. The queue behind says the
// owner's sentence, shows no done toast, and reads again; the row is not drawn.
//
// The real queue pages and the real detail pages, over fake queues that answer the decision with the refusal (the wire, the body and the
// sentence on the page are held in each queue's own suite, against a fake server that refuses a body naming a status other than the held one).
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data.dart' show ModeratorSession;
import 'package:real_state/data/api/ad_queue_api.dart';
import 'package:real_state/data/api/api_client.dart' show ApiException;
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/api/listing_queue_api.dart';
import 'package:real_state/data/api/property_queue_api.dart';
import 'package:real_state/data/api/property_queue_filter.dart';
import 'package:real_state/data/marketplace/listing_schema.dart';
import 'package:real_state/data/models/listing_model.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/data/models/sponsored_ad_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/ad_queue_api_page.dart';
import 'package:real_state/ui/pages/listing_queue_api_page.dart';
import 'package:real_state/ui/pages/property_queue_api_page.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _viewer = '+966552160053';

const ApiException _stateChanged = ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'state_changed'});
const ApiException _gone = ApiException(404, 'not_found');
const ApiException _broken = ApiException(500, 'internal');

const Key _approve = ValueKey<String>('review-approve');
const Key _reject = ValueKey<String>('review-reject');

class _Chat implements ChatStore {
  @override
  bool canOpen(ChatParty other) => true;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// The pages ask the server whose the item is: nobody's here, with no network to ask.
class _Listings extends ListingsCubit {
  @override
  Future<bool> ownsOnServer(String id) async => false;
  @override
  Future<Listing?> mineDetailOrThrow(String id) async => null;
  @override
  Future<Listing?> loadByIdOrThrow(String id) async => null;
}

class _Sponsored extends SponsoredCubit {
  @override
  Future<bool> ownsOnServer(String id) async => false;
}

/// What a queue's decision answers, and what it was sent.
class _Decisions {
  Object? outcome;
  final List<String> seen = <String>[];
  int reads = 0;
}

class _ListingQueue implements ListingQueueApi {
  _ListingQueue(this.d, this.rows);
  final _Decisions d;
  final List<Listing> Function(int read) rows;

  @override
  Future<List<Listing>> pending() async => rows(++d.reads);

  @override
  Future<void> decide(String id, {required bool approve, required String seen, int runDays = kListingDurationDays, String note = ''}) async {
    d.seen.add(seen);
    final Object? o = d.outcome;
    if (o != null) throw o;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _PropertyQueue implements PropertyQueueApi {
  _PropertyQueue(this.d, this.rows);
  final _Decisions d;
  final List<Property> Function(int read) rows;

  @override
  Future<PropertyQueuePage<Property>> search(PropertyQueueFilter filter) async {
    final List<Property> items = rows(++d.reads);
    return PropertyQueuePage<Property>(items, total: items.length);
  }

  @override
  Future<void> decide(String id, {required bool approve, required String seen, int runDays = 0, String note = ''}) async {
    d.seen.add(seen);
    final Object? o = d.outcome;
    if (o != null) throw o;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _AdQueue implements AdQueueApi {
  _AdQueue(this.d, this.rows);
  final _Decisions d;
  final List<SponsoredAd> Function(int read) rows;

  @override
  Future<List<SponsoredAd>> pending() async => rows(++d.reads);

  @override
  Future<void> decide(String id, {required bool approve, required String seen, String note = '', int? runDays}) async {
    d.seen.add(seen);
    final Object? o = d.outcome;
    if (o != null) throw o;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

Listing _listing(String id, String title) => Listing.fromJson(<String, dynamic>{
      'ownerPhone': '', 'ownerName': 'مورد', 'title': title, 'description': 'وصف كافٍ للاختبار', 'category': 'cement',
      'offerType': 'sell', 'city': 'الرياض', 'placeTags': <String>['الرياض'], 'images': <String>[],
      'date': '2026-11-01 10:00:00.000000', 'expiresAt': '', 'status': 'pending', 'isActive': true,
    }, id: id);

Property _property(String id, String title) => Property.fromJson(<String, dynamic>{
      'ownerPhone': '', 'ownerName': 'معلن', 'title': title, 'description': 'وصف', 'advertiserRole': 'owner',
      'propertyType': 'apartment', 'offerType': 'sale', 'city': 'الرياض', 'district': 'الملقا', 'area': 180,
      'price': 900000, 'images': <String>[], 'date': '2026-11-01 10:00:00.000000', 'expiresAt': '', 'status': 'pending',
      'isActive': true, 'adLicenseExpiry': '2999-01-01', 'adLicenseNumber': '7200123456',
    }, id: id);

SponsoredAd _ad(String id, String title) => SponsoredAd.fromJson(<String, dynamic>{
      'title': title, 'details': 'تفاصيل الإعلان', 'kind': 'service', 'status': 'pending', 'isActive': true,
      'publisherName': 'مؤسسة التجربة', 'date': '2026-11-01 10:00:00.000000',
    }, id: id);

Future<void> _settle(WidgetTester tester) async {
  for (int i = 0; i < 10; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Future<void> _drainToasts(WidgetTester tester) => tester.pump(const Duration(seconds: 6));

/// The queue [page] opened over a home, the cubits its detail pages read above the navigator (a pushed route builds outside the queue's
/// subtree), a listed moderator signed in.
Future<void> _openQueue(WidgetTester tester, Widget page) async {
  tester.view.physicalSize = const Size(1080, 2400);
  tester.view.devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
  isGuestUser = false;
  userPhone = _viewer;
  ModeratorSession.instance.standing(listed: true, elevated: true);
  final ChatCubit chat = ChatCubit(store: _Chat());
  final UsersCubit users = UsersCubit();
  addTearDown(chat.close);
  addTearDown(users.close);
  await tester.pumpWidget(MultiBlocProvider(
    providers: <BlocProvider<dynamic>>[
      BlocProvider<NotificationsCubit>(create: (_) => NotificationsCubit()),
      BlocProvider<UsersCubit>.value(value: users),
      BlocProvider<PropertiesCubit>(create: (_) => PropertiesCubit()..phone = _viewer),
      BlocProvider<ListingsCubit>(create: (_) => _Listings()..phone = _viewer),
      BlocProvider<SponsoredCubit>(create: (_) => _Sponsored()..phone = _viewer),
      BlocProvider<ChatCubit>.value(value: chat),
    ],
    child: ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Builder(
          builder: (BuildContext context) => Scaffold(
            body: Center(
              child: TextButton(
                onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => page)),
                child: const Text('افتح القائمة'),
              ),
            ),
          ),
        ),
      ),
    ),
  ));
  await tester.tap(find.text('افتح القائمة'));
  await _settle(tester);
}

/// The first row's card tapped, so its detail page opens over the queue with the decision bar under it.
Future<void> _openRow(WidgetTester tester, String title) async {
  await tester.tap(find.text(title).first);
  await _settle(tester);
  expect(find.byKey(_approve), findsOneWidget, reason: 'CONTROL: the detail page is open with its bar');
}

void main() {
  setUp(() => SharedPreferences.setMockInitialValues(<String, Object>{}));
  tearDown(ModeratorSession.instance.forget);

  /// One queue: how to open it, how to approve inside the opened page (the sheet that asks the run, where there is one), and its words.
  final List<({
    String name,
    Widget Function(_Decisions d) page,
    String title,
    String other,
    Future<void> Function(WidgetTester tester) approve,
    String changed,
    String gone,
    String failed,
  })> queues = <({
    String name,
    Widget Function(_Decisions d) page,
    String title,
    String other,
    Future<void> Function(WidgetTester tester) approve,
    String changed,
    String gone,
    String failed,
  })>[
    (
      name: 'goods',
      page: (_Decisions d) => ListingQueueApiPage(
          queue: _ListingQueue(d, (int n) => <Listing>[if (n == 1) _listing('l1', 'سلعة أولى'), _listing('l2', 'سلعة ثانية')])),
      title: 'سلعة أولى',
      other: 'سلعة ثانية',
      approve: (WidgetTester tester) async {
        await tester.tap(find.byKey(_approve));
        await _settle(tester);
        await tester.tap(find.text('$kListingDurationDays يومًا'));
        await _settle(tester);
        // E4: the chip only chooses; «نشر لمدة …» publishes.
        await tester.tap(find.byKey(const ValueKey<String>('run-days-publish')));
        await _settle(tester);
      },
      changed: kListingQueueChanged,
      gone: kListingQueueGone,
      failed: 'تعذر اعتماد العرض',
    ),
    (
      name: 'property',
      page: (_Decisions d) => PropertyQueueApiPage(
          queue: _PropertyQueue(d, (int n) => <Property>[if (n == 1) _property('r1', 'عقار أول'), _property('r2', 'عقار ثان')])),
      title: 'عقار أول',
      other: 'عقار ثان',
      approve: (WidgetTester tester) async {
        await tester.tap(find.byKey(_approve));
        await _settle(tester);
        await tester.tap(find.text('60 يومًا'));
        await _settle(tester);
        // E4: the chip only chooses; «نشر لمدة …» publishes.
        await tester.tap(find.byKey(const ValueKey<String>('run-days-publish')));
        await _settle(tester);
      },
      changed: kPropertyQueueChanged,
      gone: kPropertyQueueGone,
      failed: 'تعذر اعتماد الإعلان',
    ),
    (
      name: 'sponsored advert',
      page: (_Decisions d) => AdQueueApiPage(
          queue: _AdQueue(d, (int n) => <SponsoredAd>[if (n == 1) _ad('a1', 'إعلان أول'), _ad('a2', 'إعلان ثان')])),
      title: 'إعلان أول',
      other: 'إعلان ثان',
      approve: (WidgetTester tester) async {
        await tester.tap(find.byKey(_approve));
        await _settle(tester);
        await tester.tap(find.text('30 يومًا'));
        await _settle(tester);
        // E4: the chip only chooses; «نشر لمدة …» publishes.
        await tester.tap(find.byKey(const ValueKey<String>('run-days-publish')));
        await _settle(tester);
      },
      changed: kAdQueueChanged,
      gone: kAdQueueGone,
      failed: 'تعذر اعتماد الإعلان',
    ),
  ];

  for (final q in queues) {
    group('the ${q.name} queue, a decision pressed inside the opened page', () {
      testWidgets('409 state_changed (a colleague decided it first): the opened page CLOSES, the queue says the owner\'s sentence and reads '
          'again, the row is not drawn back, and no done toast', (WidgetTester tester) async {
        WidgetController.hitTestWarningShouldBeFatal = true;
        addTearDown(() => WidgetController.hitTestWarningShouldBeFatal = false);
        final _Decisions d = _Decisions()..outcome = _stateChanged;
        await _openQueue(tester, q.page(d));
        expect(d.reads, 1);
        await _openRow(tester, q.title);
        await q.approve(tester);
        expect(d.seen, <String>['pending'], reason: 'the decision was sent, naming the status the screen drew');
        expect(find.byKey(_approve), findsNothing, reason: 'the opened page closed: nothing live to press «اعتماد» on');
        expect(find.byKey(_reject), findsNothing);
        expect(find.text(q.changed), findsOneWidget, reason: 'the owner\'s sentence, on the queue');
        expect(find.textContaining('تم اعتماد'), findsNothing, reason: 'nothing was saved: no done toast');
        expect(find.text(q.failed), findsNothing, reason: 'a refusal the page understands is not «failed»');
        // Two reads follow, not one: the refusal's own quiet read, and the one every queue makes when a page opened over it closes
        // (ReadsAgainWhenShown). A page decided from a ROW has only the first, and its suite holds that one exactly.
        expect(d.reads, greaterThanOrEqualTo(2), reason: 'the queue read itself again, quietly');
        expect(find.text(q.title), findsNothing, reason: 'decided by a colleague: the row does not come back');
        expect(find.text(q.other), findsOneWidget);
        await _drainToasts(tester);
      });

      testWidgets('404 (decided or withdrawn): the opened page CLOSES too, and the queue says the item is no longer waiting',
          (WidgetTester tester) async {
        final _Decisions d = _Decisions()..outcome = _gone;
        await _openQueue(tester, q.page(d));
        await _openRow(tester, q.title);
        await q.approve(tester);
        expect(find.byKey(_approve), findsNothing, reason: 'the item is gone: the page opened on it goes too');
        expect(find.text(q.gone), findsOneWidget);
        expect(find.text(q.title), findsNothing);
        await _drainToasts(tester);
      });

      testWidgets('any other failure KEEPS the opened page, for another try, and says «failed»', (WidgetTester tester) async {
        final _Decisions d = _Decisions()..outcome = _broken;
        await _openQueue(tester, q.page(d));
        await _openRow(tester, q.title);
        await q.approve(tester);
        expect(find.byKey(_approve), findsOneWidget, reason: 'CONTROL: a page that closes on every failure is not what changed');
        expect(find.text(q.failed), findsOneWidget);
        expect(find.text(q.changed), findsNothing);
        expect(d.reads, 1, reason: 'a failure the page cannot read is not a reason to read again');
        await _drainToasts(tester);
      });
    });
  }
}
