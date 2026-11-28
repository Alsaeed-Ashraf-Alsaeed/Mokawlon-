// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// offrw's block batch, BL0: an offer the customer's BLOCK ended (BL1: `rejected` plus `closed_by_block_at`, on the wire
// `closedByBlock`). It is closed for good, and every place that words a rejected offer words this one first:
//   * the model: `blockClosed` is `closedByBlock` held to a rejected offer; a server that sends none (an old one) reads false and
//     nothing changes;
//   * «عروضي»: the chip is «ملغي» (`cancelled`), and its card says why under the pill (S21);
//   * the contractor's own page: the lock line (S21), the path's last step (S18), the word on the offer (S18);
//   * the customer's card: the word «ملغي», the last step (S20), and no answer, counter or hire button over it;
//   * the moderator's offer page: the offer's word (S22).
// The owner approved every sentence, 27 and 28 Nov 2026. Every word expected is written out here, never read from the code.
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/contractor_quotes.dart';
import 'package:real_state/data/api/customer_quotes.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/quote_negotiation.dart';
import 'package:real_state/data/api/quotes_api.dart' show quoteJsonFromApi;
import 'package:real_state/data/api/report_queue_api.dart' show ReportQueueApi;
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/moderator_offer.dart';
import 'package:real_state/data/models/my_offer.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/moderator_offer_page.dart';
import 'package:real_state/ui/pages/my_offers_page.dart';
import 'package:real_state/ui/widgets/applications_section.dart';
import 'package:real_state/ui/widgets/quotes/negotiation_thread.dart';
import 'package:real_state/ui/widgets/quotes/path_step.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'offer_edits_support.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _customer = '+966552160053';
const String _me = '+966552160052';
const String _p1 = '01a0c1d2-0000-7000-8000-00000000ee41';
const String _contractorId = '01a0c1d2-0000-7000-8000-00000000c0b1';

// The sentences, as the owner approved them (PLAN §6 S18, S20, S21, S22).
const String _s18Title = 'أُلغي عرضك بسبب الحظر';
const String _s18Sub = 'أُغلق العرض بسبب حظر العميل لك، فلا يمكن تعديله أو إرسال عرض آخر على هذا المشروع';
const String _s20Title = 'أُلغي العرض لأنك حظرت المقاول';
const String _s20Sub = 'أُغلق العرض لأنك حظرت المقاول، ولن يعود إن ألغيت الحظر';
const String _s21 = 'أُلغي عرضك بسبب حظر العميل لك، فلا يمكن تعديله أو إرسال عرض آخر على هذا المشروع';
const String _s22 = 'أُلغي بسبب حظر العميل للمقاول';

final DateTime _now = DateTime(2026, 11, 28, 12);
String _ago(Duration d) => _now.subtract(d).toIso8601String();

/// An offer as the customer reads it (D11), by account.
ServiceApplication _offer(String status, {Object? closedByBlock, bool lostToHire = false}) => ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'q-a', 'contractorId': _contractorId, 'contractorName': 'مقاول أ', 'contractorPhone': '', 'status': status,
      'message': 'عرض تفصيلي للمشروع بكامل التفاصيل', 'price': 40000, 'durationDays': 0, 'startsOn': '2026-12-01', 'endsOn': '2026-12-31',
      'date': _ago(const Duration(hours: 5)), 'lostToHire': lostToHire,
      if (closedByBlock != null) 'closedByBlock': closedByBlock,
    });

AskedService _project({String status = 'open'}) => AskedService.fromJson(<String, dynamic>{
      'apiId': _p1, 'customerPhone': _customer, 'date': '2026-09-24T10:00:00.000Z', 'serviceDetails': 'ترميم مطبخ',
      'status': status, 'isOpen': status == 'open', 'services': <String>['سباكة'],
    });

void main() {
  group('THE MODEL', () {
    test('`blockClosed` is closedByBlock HELD TO A REJECTED OFFER: a pending one that carries the flag is not block-closed', () {
      expect(_offer('rejected', closedByBlock: true).blockClosed, isTrue);
      expect(_offer('rejected', closedByBlock: true).closedByBlock, isTrue);
      expect(_offer('pending', closedByBlock: true).blockClosed, isFalse);
      expect(_offer('approved', closedByBlock: true).blockClosed, isFalse);
      expect(_offer('withdrawn', closedByBlock: true).blockClosed, isFalse);
      expect(_offer('rejected', closedByBlock: true).notPicked, isFalse, reason: 'not picked is a hire of another quote, a different thing');
    });

    test('AGAINST AN OLD SERVER the flag is absent and reads false, whatever the status: a refused offer is a refused offer', () {
      for (final String status in <String>['pending', 'approved', 'rejected', 'withdrawn']) {
        expect(_offer(status).closedByBlock, isFalse, reason: status);
        expect(_offer(status).blockClosed, isFalse, reason: status);
      }
      expect(_offer('rejected', closedByBlock: 'yes').closedByBlock, isFalse, reason: 'a boolean or nothing');
      expect(_offer('rejected', closedByBlock: 1).closedByBlock, isFalse);
      expect(_offer('rejected', closedByBlock: false).closedByBlock, isFalse);
    });

    test('an offer built with no flag at all (the constructor\'s default, as every older caller builds one) is no block-closed offer', () {
      final ServiceApplication plain = ServiceApplication(
          contractorPhone: '', contractorName: 'مقاول', contractorImageUrl: '', message: 'عرض', date: '2026-11-28', status: ServiceApplicationStatus.rejected);
      expect(plain.closedByBlock, isFalse);
      expect(plain.blockClosed, isFalse);
      expect(OfferFilter.fromStatus(plain), OfferFilter.notAccepted);
    });

    test('the wire map reads `closedByBlock` as a boolean beside `lostToHire`, and writes nothing else new', () {
      final Map<String, dynamic> on = quoteJsonFromApi(<String, dynamic>{'id': 'q', 'status': 'rejected', 'closedByBlock': true});
      expect(on['closedByBlock'], isTrue);
      expect(ServiceApplication.fromJson(on).blockClosed, isTrue);
      final Map<String, dynamic> old = quoteJsonFromApi(<String, dynamic>{'id': 'q', 'status': 'rejected'});
      expect(old['closedByBlock'], isFalse, reason: 'a server before BL1');
      expect(ServiceApplication.fromJson(old).blockClosed, isFalse);
      expect(quoteJsonFromApi(<String, dynamic>{'id': 'q', 'closedByBlock': 'true'})['closedByBlock'], isFalse);
    });

    test('«ملغي» is the chip of a block-closed offer, where the offer\'s own status says it (a row with no `chip`); the others are as they were', () {
      expect(OfferFilter.fromStatus(_offer('rejected', closedByBlock: true)), OfferFilter.cancelled);
      expect(OfferFilter.fromStatus(_offer('rejected')), OfferFilter.notAccepted, reason: 'CONTROL: refused on its own');
      expect(OfferFilter.fromStatus(_offer('rejected', lostToHire: true)), OfferFilter.notPicked, reason: 'CONTROL: not picked');
      expect(OfferFilter.fromStatus(_offer('withdrawn')), OfferFilter.withdrawn);
      expect(OfferFilter.fromStatus(_offer('pending')), OfferFilter.open);
      expect(OfferFilter.fromStatus(_offer('approved')), OfferFilter.accepted);
      expect(OfferFilter.cancelled.label, 'ملغي');
      // BL3 widened the chip's hint (S19), now that the server ends offers by a block: both of the state's causes, in the owner's words.
      expect(OfferFilter.cancelled.hint, 'قُبل عرضك ثم ألغى العميل المشروع، أو أُلغي عرضك لأن العميل حظرك');
    });
  });

  group('THE WORDS', () {
    test('the customer\'s card says «ملغي» for it, where a refused offer says «مرفوض» and a passed-over one «لم يُختر»', () {
      expect(offerStandingWord(_offer('rejected', closedByBlock: true), _project()), 'ملغي');
      expect(offerStandingWord(_offer('rejected'), _project()), 'مرفوض');
      expect(offerStandingWord(_offer('rejected', lostToHire: true), _project()), 'لم يُختر');
      expect(offerStandingWord(_offer('rejected', closedByBlock: true), _project(status: 'closed')), 'ملغي', reason: 'whatever the project says');
    });

    test('the contractor\'s lock line is S21, before a refused or passed-over offer\'s and before a closed project\'s', () {
      expect(myQuoteLockLine(_offer('rejected', closedByBlock: true), _project()), _s21);
      expect(myQuoteLockLine(_offer('rejected', closedByBlock: true), _project(status: 'closed')), _s21);
      expect(myQuoteLockLine(_offer('rejected'), _project()), 'رفض العميل هذا العرض، فأُغلق ولا يمكن تعديله أو إرسال عرض آخر على هذا المشروع');
      expect(myQuoteLockLine(_offer('pending'), _project()), isNull);
    });

    test('how the offer stands, at the head of the contractor\'s path: S18\'s title, not «لم يتم قبول عرضك»', () {
      expect(myQuoteStatus(_offer('rejected', closedByBlock: true)).label, _s18Title);
      expect(myQuoteStatus(_offer('rejected')).label, 'لم يتم قبول عرضك');
    });

    test('the last step of the path, for each viewer: S20 to the customer, S18 to the contractor', () {
      final ({String title, String sub, IconData icon, Color colour, bool now}) mine =
          offerOutcomeStep(_offer('rejected', closedByBlock: true), viewerIsCustomer: false);
      expect(<String>[mine.title, mine.sub], <String>[_s18Title, _s18Sub]);
      expect(mine.now, isTrue);
      final ({String title, String sub, IconData icon, Color colour, bool now}) hers =
          offerOutcomeStep(_offer('rejected', closedByBlock: true), viewerIsCustomer: true);
      expect(<String>[hers.title, hers.sub], <String>[_s20Title, _s20Sub]);
      expect(hers.now, isTrue);
      // CONTROL: a refused offer is worded as it was, for both.
      expect(offerOutcomeStep(_offer('rejected'), viewerIsCustomer: true).title, 'رفضت هذا العرض');
      expect(offerOutcomeStep(_offer('rejected'), viewerIsCustomer: false).title, 'رفض العميل عرضك');
    });

    test('the moderator\'s word: S22 for a rejected offer a block ended; «رفضه العميل أو اختير غيره» for the others', () {
      expect(moderatorOfferStatus('rejected', closedByBlock: true), _s22);
      expect(moderatorOfferStatus('rejected'), 'رفضه العميل أو اختير غيره');
      expect(moderatorOfferStatus('rejected', closedByBlock: false), 'رفضه العميل أو اختير غيره');
      expect(moderatorOfferStatus('pending', closedByBlock: true), 'بانتظار الرد', reason: 'the flag is held to a rejected offer');
      expect(moderatorOfferStatus('approved', closedByBlock: true), 'تم قبول العرض');
      expect(moderatorOfferStatus('withdrawn', closedByBlock: true), 'سحبه المقاول');
    });

    test('the moderator\'s reader carries the flag: read from the quote, false from a server that sends none', () {
      Map<String, dynamic> row({Object? flag}) => <String, dynamic>{
            'quote': <String, dynamic>{'id': 'q-1', 'status': 'rejected', 'contractor': <String, dynamic>{'name': 'مقاول'}, if (flag != null) 'closedByBlock': flag},
            'request': <String, dynamic>{'id': _p1, 'status': 'open', 'deleted': false, 'customerName': 'عميل'},
            'rounds': <dynamic>[],
          };
      expect(ModeratorOffer.fromJson(row(flag: true)).closedByBlock, isTrue);
      expect(ModeratorOffer.fromJson(row()).closedByBlock, isFalse);
      expect(ModeratorOffer.fromJson(row(flag: 'true')).closedByBlock, isFalse);
    });
  });

  group('THE PATH (NegotiationThread)', () {
    Future<void> pump(WidgetTester tester, Widget child) async {
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          home: Directionality(
            textDirection: TextDirection.rtl,
            child: Scaffold(body: SingleChildScrollView(child: SizedBox(width: 360, child: child))),
          ),
        ),
      ));
      await tester.pump();
    }

    String? text(String key) {
      final Finder f = find.byKey(ValueKey<String>(key));
      return f.evaluate().isEmpty ? null : (f.evaluate().single.widget as Text).data;
    }

    for (final (bool customer, String title, String sub) in <(bool, String, String)>[
      (true, _s20Title, _s20Sub),
      (false, _s18Title, _s18Sub),
    ]) {
      testWidgets('${customer ? 'the customer' : 'the contractor'} reads «$title» last, closed for good', (WidgetTester tester) async {
        await pump(tester, NegotiationThread(application: _offer('rejected', closedByBlock: true), viewerIsCustomer: customer, now: _now));
        final List<PathStep> steps = tester.widgetList<PathStep>(find.byType(PathStep)).toList();
        expect(steps.last.title, title);
        expect(text('offerPathOutcomeSub'), sub);
        expect(tester.widget<PathStep>(find.byKey(const ValueKey<String>('offerPathOutcome'))).last, isTrue);
        expect(find.text('اقبل العرض أو ارفضه'), findsNothing);
      });
    }
  });

  group('THE CUSTOMER\'S CARD', () {
    late bool wasGuest;
    late String? wasPhone;
    setUp(() {
      wasGuest = isGuestUser;
      wasPhone = userPhone;
      isGuestUser = false;
      userPhone = _customer;
      SharedPreferences.setMockInitialValues(<String, Object>{});
      WidgetController.hitTestWarningShouldBeFatal = true;
    });
    tearDown(() {
      isGuestUser = wasGuest;
      userPhone = wasPhone;
      WidgetController.hitTestWarningShouldBeFatal = false;
    });

    Future<void> pumpCustomer(WidgetTester tester, ServiceApplication offer) async {
      final _CustomerStore store = _CustomerStore(<ServiceApplication>[offer]);
      final _Customer cubit = _Customer(store);
      addTearDown(cubit.close);
      tester.view.devicePixelRatio = 1;
      tester.view.physicalSize = const Size(400, 1600);
      addTearDown(tester.view.reset);
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          home: Directionality(
            textDirection: TextDirection.rtl,
            child: BlocProvider<UsersCubit>.value(
              value: cubit,
              child: BlocProvider<ChatCubit>(
                create: (_) => ChatCubit(),
                child: Scaffold(body: SingleChildScrollView(child: ApplicationsSection(askedService: _project()))),
              ),
            ),
          ),
        ),
      ));
      await frames(tester, 6);
    }

    testWidgets('a pending offer has «قبول», «رفض» and «سعر مقابل» (CONTROL); a block-closed one has none of them', (WidgetTester tester) async {
      await pumpCustomer(tester, _offer('pending'));
      expect(keyed('offerAccept-api:q-a'), findsOneWidget);
      expect(keyed('offerReject-api:q-a'), findsOneWidget);
      expect(keyed('offerCounter-api:q-a'), findsOneWidget);
      await pumpCustomer(tester, _offer('rejected', closedByBlock: true));
      expect(keyed('offerCard-api:q-a'), findsOneWidget, reason: 'CONTROL: the card is drawn');
      expect(keyed('offerAccept-api:q-a'), findsNothing);
      expect(keyed('offerReject-api:q-a'), findsNothing);
      expect(keyed('offerCounter-api:q-a'), findsNothing);
    });

    testWidgets('it says «ملغي», and its last step says S20; a refused offer keeps «مرفوض» and its own step (CONTROL)', (WidgetTester tester) async {
      await pumpCustomer(tester, _offer('rejected', closedByBlock: true));
      expect(find.descendant(of: keyed('offerStanding-api:q-a'), matching: find.text('ملغي')), findsOneWidget);
      expect(find.text(_s20Title), findsOneWidget);
      expect(find.text(_s20Sub), findsOneWidget);
      expect(find.text('رفضت هذا العرض'), findsNothing);
      await pumpCustomer(tester, _offer('rejected'));
      expect(find.descendant(of: keyed('offerStanding-api:q-a'), matching: find.text('مرفوض')), findsOneWidget);
      expect(find.text('رفضت هذا العرض'), findsOneWidget);
      expect(find.text(_s20Title), findsNothing);
    });
  });

  group('THE CONTRACTOR\'S PAGE', () {
    offerTestHooks();

    ServiceApplication closed({bool byBlock = true}) => ServiceApplication.fromJson(<String, dynamic>{
          'apiId': 'q-1', 'contractorPhone': offerTestMe, 'status': 'rejected', 'price': 40000, 'filedPrice': 40000,
          'message': 'عرض تفصيلي للمشروع بكامل التفاصيل', 'date': '2026-10-25T10:00:00.000Z', 'negotiation': 'none', 'rounds': <dynamic>[],
          'durationDays': 30, 'priceMode': 'total', 'startsOn': '2026-12-01', 'endsOn': '2026-12-31',
          if (byBlock) 'closedByBlock': true,
        });

    testWidgets('a block-closed offer: S21 under it, S18 as its last step, and no «حدد السعر», «تحديث التفاصيل» or answer', (WidgetTester tester) async {
      final OfferTestQuotes quotes = OfferTestQuotes()..mine = closed();
      await pumpOfferPage(tester, quotes, OfferTestEdits());
      // Below the fold of a long page: found whether or not the list has built them on screen.
      Finder at(String key) => find.byKey(ValueKey<String>(key), skipOffstage: false);
      expect(tester.widget<Text>(at('myQuoteLock')).data, _s21);
      expect(find.text(_s18Title, skipOffstage: false), findsWidgets);
      expect(find.text(_s18Sub, skipOffstage: false), findsOneWidget, reason: 'the path\'s last step, S18\'s line');
      expect(at('offerPathSetPrice'), findsNothing);
      expect(at('quoteUpdateDetails'), findsNothing);
      expect(at('priceAccept'), findsNothing);
      expect(at('priceNewAfterDecline'), findsNothing);
    });

    testWidgets('a refused offer keeps its own lock line and step (CONTROL)', (WidgetTester tester) async {
      final OfferTestQuotes quotes = OfferTestQuotes()..mine = closed(byBlock: false);
      await pumpOfferPage(tester, quotes, OfferTestEdits());
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('myQuoteLock'), skipOffstage: false)).data,
          'رفض العميل هذا العرض، فأُغلق ولا يمكن تعديله أو إرسال عرض آخر على هذا المشروع');
      expect(find.text(_s18Title, skipOffstage: false), findsNothing);
    });
  });

  group('«عروضي»', () {
    late String? wasPhone;
    setUp(() {
      WidgetController.hitTestWarningShouldBeFatal = true;
      wasPhone = userPhone;
      userPhone = _me;
    });
    tearDown(() {
      WidgetController.hitTestWarningShouldBeFatal = false;
      userPhone = wasPhone;
    });
    setUpAll(() async {
      // The real font, so Arabic measures as it does on a phone (the test font draws every glyph a full square).
      final ByteData font = ByteData.sublistView(File('assets/fonts/font.ttf').readAsBytesSync());
      for (final String family in <String>['font', 'Roboto']) {
        await (FontLoader(family)..addFont(Future<ByteData>.value(font))).load();
      }
    });

    PageRow row(String id, String? chip, String summary, {String status = 'pending', bool closedByBlock = false}) => PageRow(id: 'q-$id', data: <String, dynamic>{
          'contractorPhone': _me, 'contractorName': 'مقاول', 'status': status, 'message': 'عرض', 'price': 42000,
          'projectApiId': '01a0c1d2-0000-7000-8000-0000000000$id', 'date': '2026-11-1${id.substring(1)}T08:00:00.000Z',
          'projectSummary': summary, 'chip': chip, if (closedByBlock) 'closedByBlock': true,
        });

    Future<void> open(WidgetTester tester, List<PageRow> rows) async {
      tester.view
        ..physicalSize = const Size(412 * 2.625, 915 * 2.625)
        ..devicePixelRatio = 2.625;
      addTearDown(tester.view.reset);
      final _Offers quotes = _Offers(rows);
      final _Contractor users = _Contractor(quotes);
      addTearDown(users.close);
      await tester.pumpWidget(const SizedBox());
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(home: BlocProvider<UsersCubit>.value(value: users, child: const MyOffersPage())),
      ));
      await frames(tester, 20);
    }

    String key(String n) => 'api:01a0c1d2-0000-7000-8000-0000000000$n';

    testWidgets('a block-closed offer is «ملغي» and its card says S21 under the pill; a refused offer is «مرفوض» and says nothing more',
        (WidgetTester tester) async {
      await open(tester, <PageRow>[
        row('01', 'cancelled', 'ترميم دورة مياه', status: 'rejected', closedByBlock: true),
        row('02', 'notAccepted', 'تركيب مظلة سيارات', status: 'rejected'),
      ]);
      expect(find.descendant(of: keyed('offerStatus:${key('01')}'), matching: find.text('ملغي')), findsOneWidget);
      expect(tester.widget<Text>(keyed('offerBlockClosed:${key('01')}')).data, _s21);
      expect(find.descendant(of: keyed('offerStatus:${key('02')}'), matching: find.text('مرفوض')), findsOneWidget);
      expect(keyed('offerBlockClosed:${key('02')}'), findsNothing);
      expect(find.text(_s21), findsOneWidget, reason: 'said once, on the one card');
    });

    testWidgets('AGAINST AN OLD SERVER (no flag): a rejected offer under «ملغي» for another reason (a cancelled project) says nothing more',
        (WidgetTester tester) async {
      await open(tester, <PageRow>[row('03', 'cancelled', 'ترميم دورة مياه', status: 'approved')]);
      expect(find.descendant(of: keyed('offerStatus:${key('03')}'), matching: find.text('ملغي')), findsOneWidget);
      expect(keyed('offerBlockClosed:${key('03')}'), findsNothing);
    });
  });

  group('THE MODERATOR\'S PAGE', () {
    testWidgets('the offer\'s word in its header is S22 for an offer a block ended', (WidgetTester tester) async {
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(home: ModeratorOfferPage(offerId: 'q-1', queue: _Moderator(closedByBlock: true))),
      ));
      await frames(tester, 4);
      expect(find.textContaining(_s22), findsOneWidget);
      expect(find.textContaining('رفضه العميل أو اختير غيره'), findsNothing);
    });

    testWidgets('and the old word for a refused one (CONTROL)', (WidgetTester tester) async {
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(home: ModeratorOfferPage(offerId: 'q-1', queue: _Moderator(closedByBlock: false))),
      ));
      await frames(tester, 4);
      expect(find.textContaining('رفضه العميل أو اختير غيره'), findsOneWidget);
      expect(find.textContaining(_s22), findsNothing);
    });
  });
}

/// What the customer's page reads and writes through: the offers it lists.
class _CustomerStore implements ContractorQuotes, CustomerQuotes, QuoteNegotiation {
  _CustomerStore(this.rows);
  final List<ServiceApplication> rows;
  @override
  Future<QuotesOnPage> fetchQuotesOn(AskedService project, {PageCursor? after}) async => QuotesOnPage(rows);
  @override
  Future<ServiceApplication?> fetchQuoteOn(AskedService project, ServiceApplication quote) async =>
      rows.where((ServiceApplication r) => r.isSameQuoteAs(quote)).firstOrNull;
  @override
  Future<ServiceApplication?> fetchMyQuote(AskedService project, {required String contractorPhone}) async => null;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Customer extends UsersCubit {
  _Customer(_CustomerStore store) : super() {
    contractorQuotes = store;
    customerQuotes = store;
    quoteNegotiation = store;
    currentUserModel = UserModel(
      name: 'عميل', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '', services: <dynamic>[], comments: <dynamic>[],
      phone: _customer, stars: '0', wasCustomer: true, jobsDone: <dynamic>[], assessments: <dynamic>[], imageUrl: '', hourlyRate: '',
      goods: <dynamic>[], projects: <dynamic>[],
    );
  }
  @override
  String get phone => _customer;
}

/// «عروضي»'s store: every chip answers [rows].
class _Offers implements ContractorQuotes {
  _Offers(this.rows);
  final List<PageRow> rows;
  @override
  Future<QueryPage> fetchMyOffers(
          {required String contractorPhone, bool reset = false, OfferFilter filter = OfferFilter.all, OfferSort sort = OfferSort.latest}) async =>
      OffersPage(rows, exhausted: true, counts: reset ? OfferCounts.fromJson(const <String, int>{'all': 2}) : null);
  @override
  Future<void> withdrawOffer(MyOffer offer) async {}
  @override
  Future<ServiceApplication?> fetchMyQuote(AskedService project, {required String contractorPhone}) async => null;
  @override
  Future<bool> fileQuote(AskedService project, ServiceApplication application) async => true;
}

class _Contractor extends UsersCubit {
  _Contractor(_Offers quotes) : super() {
    contractorQuotes = quotes;
    currentUserModel = UserModel(
      name: 'مقاول', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '', services: <dynamic>[],
      comments: <dynamic>[], phone: _me, stars: '0', wasCustomer: false, jobsDone: <dynamic>[], assessments: <dynamic>[],
      imageUrl: '', hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[],
    );
  }
  @override
  String get phone => _me;
}

/// The moderator's read of one offer.
class _Moderator implements ReportQueueApi {
  _Moderator({required this.closedByBlock});
  final bool closedByBlock;
  @override
  Future<ModeratorOffer> offer(String id) async => ModeratorOffer.fromJson(<String, dynamic>{
        'quote': <String, dynamic>{
          'id': 'q-1', 'status': 'rejected', 'price': 40000, 'filedAt': '2026-11-20T10:00:00.000Z',
          'contractor': <String, dynamic>{'name': 'مقاول'}, if (closedByBlock) 'closedByBlock': true,
        },
        'request': <String, dynamic>{'id': _p1, 'status': 'open', 'deleted': false, 'customerName': 'عميل'},
        'rounds': <dynamic>[], 'changes': <dynamic>[], 'schedule': <dynamic>[], 'messages': <dynamic>[],
      });
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}
