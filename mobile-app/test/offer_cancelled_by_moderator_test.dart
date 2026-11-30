// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// offrw's modcancel batch MC-APP-OFFERS: a moderator's takedown of a project CANCELS it, its offers and its booked visits (plan v2.4). This file holds the
// CONTRACTOR'S and the MODERATOR'S side of an OFFER such a cancel ended: `cancelledByModerator` on the wire, `modCancelled` on the model (the mark held to a
// rejected or an approved offer, as the server's CHECK holds it), and every place that words an offer:
//   * the model and the wire: the mark is a boolean or nothing; a server before it sends none and the offer is drawn as it is today;
//   * «عروضي»: the chip is «ملغي» (the offer's own status says it, for a row with no `chip`), W4 under the chips, W5 under the pill;
//   * the contractor's own page: the lock line (W5), «ملغي» at the path's head and last, no «حدد السعر», «تحديث التفاصيل», answer or visit;
//   * the moderator's offer page: W6;
//   * every page that draws the mark reads again (a push heard, or shown again), and mixes in `ReadsAgainWhenShown`.
// W4 to W7 are the owner's words of 30 Nov 2026 and are written out here, never read from the code. There is no W8.
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/contractor_quotes.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/quotes_api.dart' show offerJsonFromApi, quoteJsonFromApi;
import 'package:real_state/data/api/places_api.dart' show PlaceNames;
import 'package:real_state/data/api/report_queue_api.dart' show ReportQueueApi;
import 'package:real_state/data/mod_cancel_words.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/moderator_offer.dart';
import 'package:real_state/data/models/my_offer.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show userPhone;
import 'package:real_state/ui/pages/moderator_offer_page.dart';
import 'package:real_state/ui/pages/my_offers_page.dart';
import 'package:real_state/ui/pages/my_quote_page.dart';
import 'package:real_state/ui/widgets/applications_section.dart';
import 'package:real_state/ui/widgets/quotes/negotiation_thread.dart';
import 'package:real_state/ui/widgets/quotes/offer_actions_lock.dart';
import 'package:real_state/ui/widgets/quotes/offer_path.dart';
import 'package:real_state/ui/widgets/quotes/path_step.dart';
import 'package:real_state/ui/widgets/reads_again_when_shown.dart' show ShownPageNudge;

import 'offer_edits_support.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _customer = '+966552160053';
const String _me = '+966552160052';
const String _p1 = '01a0c1d2-0000-7000-8000-00000000ee41';
const String _contractorId = '01a0c1d2-0000-7000-8000-00000000c0b1';

// The owner's words of 30 Nov 2026 (PLAN section A, W4 to W7), written out byte for byte.
const String _w4 = 'قُبل عرضك ثم ألغى العميل المشروع، أو أُلغي عرضك لأن العميل حظرك، أو ألغى المشرف المشروع';
const String _w5 = 'أُلغي عرضك بسبب إلغاء المشرف للمشروع، فلا يمكن تعديله أو إرسال عرض آخر على هذا المشروع';
const String _w6 = 'أُلغي بسبب إلغاء المشرف للمشروع';
const String _w7 = 'إخفاء المشروع يلغيه ويلغي العروض عليه والمعاينات المحجوزة، ويصل إشعار بذلك لصاحبه وللمقاولين، ولا يمكن التراجع عنه';

// The words an offer already had, which a moderator's cancel must not use.
const String _refusedLock = 'رفض العميل هذا العرض، فأُغلق ولا يمكن تعديله أو إرسال عرض آخر على هذا المشروع';
const String _approvedTitle = 'العميل قبل عرضك';
const String _goneLine = 'لا يمكن تحديث هذا العرض الآن لأن المشروع غير متاح';
const String _visitGone = 'لا يمكن ترتيب معاينة الآن لأن المشروع غير متاح';
const String _visitClosed = 'لا يمكن ترتيب معاينة الآن لأن المشروع مغلق';

final DateTime _now = DateTime(2026, 11, 30, 12);
String _ago(Duration d) => _now.subtract(d).toIso8601String();

/// An offer as the customer reads it (D11), by account; [mark] is `cancelledByModerator` as the wire carries it (null: the key is absent).
ServiceApplication _offer(String status, {Object? mark, bool lostToHire = false, Object? block, String visitStatus = 'none', String? visitAt}) =>
    ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'q-a', 'contractorId': _contractorId, 'contractorName': 'مقاول أ', 'contractorPhone': '', 'status': status,
      'message': 'عرض تفصيلي للمشروع بكامل التفاصيل', 'price': 40000, 'durationDays': 0, 'startsOn': '2026-12-01', 'endsOn': '2026-12-31',
      'date': _ago(const Duration(hours: 5)), 'lostToHire': lostToHire, 'visitStatus': visitStatus, if (visitAt != null) 'visitAt': visitAt,
      if (mark != null) 'cancelledByModerator': mark,
      if (block != null) 'closedByBlock': block,
    });

AskedService _project({String status = 'open', bool takenDown = false}) => AskedService.fromJson(<String, dynamic>{
      'apiId': _p1, 'customerPhone': _customer, 'date': '2026-09-24T10:00:00.000Z', 'serviceDetails': 'ترميم مطبخ',
      'status': status, 'isOpen': status == 'open', 'services': <String>['سباكة'], if (takenDown) 'takenDown': true,
    });

void main() {
  group('THE WORDS: W4 to W7 are the owner\'s, in ONE table, byte for byte', () {
    test('the four constants are the four sentences, and no two are the same', () {
      expect(kModCancelChipHint, _w4);
      expect(kModCancelCardLine, _w5);
      expect(kModCancelModeratorLine, _w6);
      expect(kProjectTakedownWarning, _w7);
      expect(<String>{_w4, _w5, _w6, _w7}, hasLength(4));
    });

    test('«ملغي»\'s chip says W4 (S19\'s two causes and the third), and the other chips keep their lines', () {
      expect(OfferFilter.cancelled.hint, _w4);
      expect(OfferFilter.cancelled.label, 'ملغي');
      expect(OfferFilter.closed.hint, 'أُغلق المشروع قبل أن يختار العميل أحدًا، أو لم يعد متاحًا');
      expect(OfferFilter.notAccepted.hint, 'رفض العميل عرضك');
    });
  });

  group('THE MODEL', () {
    test('`modCancelled` is the mark HELD TO A REJECTED OR AN APPROVED OFFER: a pending, a withdrawn or a block-closed one that carries it is not', () {
      expect(_offer('rejected', mark: true).modCancelled, isTrue);
      expect(_offer('rejected', mark: true).cancelledByModerator, isTrue);
      expect(_offer('approved', mark: true).modCancelled, isTrue, reason: 'the hired offer stays approved, with the mark');
      expect(_offer('pending', mark: true).modCancelled, isFalse);
      expect(_offer('withdrawn', mark: true).modCancelled, isFalse);
      expect(_offer('rejected', mark: true, block: true).modCancelled, isFalse, reason: 'the three marks exclude one another; the block was first');
      expect(_offer('rejected', mark: true, block: true).blockClosed, isTrue);
      expect(_offer('rejected', mark: true, lostToHire: true).modCancelled, isFalse, reason: 'not picked is a hire of another quote');
      expect(_offer('rejected', mark: true).blockClosed, isFalse);
      expect(_offer('rejected', mark: true).notPicked, isFalse);
    });

    test('AGAINST AN OLD SERVER the mark is absent and reads false, whatever the status: a refused offer is a refused offer, a hired one is hired', () {
      for (final String status in <String>['pending', 'approved', 'rejected', 'withdrawn']) {
        expect(_offer(status).cancelledByModerator, isFalse, reason: status);
        expect(_offer(status).modCancelled, isFalse, reason: status);
      }
      expect(_offer('rejected', mark: 'yes').cancelledByModerator, isFalse, reason: 'a boolean or nothing');
      expect(_offer('rejected', mark: 1).cancelledByModerator, isFalse);
      expect(_offer('rejected', mark: 'true').cancelledByModerator, isFalse);
      expect(_offer('rejected', mark: false).cancelledByModerator, isFalse);
    });

    test('an offer built with no mark at all (the constructor\'s default, as every older caller builds one) is no moderator-cancelled offer', () {
      final ServiceApplication plain = ServiceApplication(
          contractorPhone: '', contractorName: 'مقاول', contractorImageUrl: '', message: 'عرض', date: '2026-11-30', status: ServiceApplicationStatus.approved);
      expect(plain.cancelledByModerator, isFalse);
      expect(plain.modCancelled, isFalse);
      expect(OfferFilter.fromStatus(plain), OfferFilter.accepted);
    });

    test('the wire map reads `cancelledByModerator` as a boolean beside `closedByBlock`, on D12, D11 and D19 alike, and writes nothing else new', () {
      final Map<String, dynamic> on = quoteJsonFromApi(<String, dynamic>{'id': 'q', 'status': 'rejected', 'cancelledByModerator': true});
      expect(on['cancelledByModerator'], isTrue);
      expect(ServiceApplication.fromJson(on).modCancelled, isTrue);
      final Map<String, dynamic> hired = quoteJsonFromApi(<String, dynamic>{'id': 'q', 'status': 'approved', 'cancelledByModerator': true});
      expect(ServiceApplication.fromJson(hired).modCancelled, isTrue);
      final Map<String, dynamic> old = quoteJsonFromApi(<String, dynamic>{'id': 'q', 'status': 'rejected'});
      expect(old['cancelledByModerator'], isFalse, reason: 'a server before the mark');
      expect(ServiceApplication.fromJson(old).modCancelled, isFalse);
      expect(quoteJsonFromApi(<String, dynamic>{'id': 'q', 'cancelledByModerator': 'true'})['cancelledByModerator'], isFalse);
      // D19's row (`offerJsonFromApi`) goes through the same map.
      final Map<String, dynamic> row = offerJsonFromApi(
          <String, dynamic>{'id': 'q', 'status': 'approved', 'requestId': _p1, 'cancelledByModerator': true, 'chip': 'cancelled'}, PlaceNames.fromJson(const <String, dynamic>{}));
      expect(ServiceApplication.fromJson(row).modCancelled, isTrue);
      expect(row['chip'], 'cancelled');
    });

    test('«ملغي» is the chip of a moderator-cancelled offer where the offer\'s own status says it (a row with no `chip`), the hired one too; the others are as they were', () {
      expect(OfferFilter.fromStatus(_offer('rejected', mark: true)), OfferFilter.cancelled);
      expect(OfferFilter.fromStatus(_offer('approved', mark: true)), OfferFilter.cancelled, reason: 'the mark is asked before the status');
      expect(OfferFilter.fromStatus(_offer('approved')), OfferFilter.accepted, reason: 'CONTROL: a hire that stands');
      expect(OfferFilter.fromStatus(_offer('rejected')), OfferFilter.notAccepted, reason: 'CONTROL: refused on its own');
      expect(OfferFilter.fromStatus(_offer('rejected', lostToHire: true)), OfferFilter.notPicked, reason: 'CONTROL: not picked');
      expect(OfferFilter.fromStatus(_offer('rejected', block: true)), OfferFilter.cancelled, reason: 'CONTROL: a block');
      expect(OfferFilter.fromStatus(_offer('withdrawn')), OfferFilter.withdrawn);
      expect(OfferFilter.fromStatus(_offer('pending')), OfferFilter.open);
      expect(OfferFilter.fromStatus(_offer('pending', mark: true)), OfferFilter.open, reason: 'the mark is held to the two states it can sit on');
    });

    test('the moderator\'s reader carries the mark: read from the quote, false from a server that sends none', () {
      Map<String, dynamic> row({Object? flag, String status = 'rejected'}) => <String, dynamic>{
            'quote': <String, dynamic>{'id': 'q-1', 'status': status, 'contractor': <String, dynamic>{'name': 'مقاول'}, if (flag != null) 'cancelledByModerator': flag},
            'request': <String, dynamic>{'id': _p1, 'status': 'closed', 'deleted': true, 'customerName': 'عميل'},
            'rounds': <dynamic>[],
          };
      expect(ModeratorOffer.fromJson(row(flag: true)).cancelledByModerator, isTrue);
      expect(ModeratorOffer.fromJson(row(flag: true, status: 'approved')).cancelledByModerator, isTrue);
      expect(ModeratorOffer.fromJson(row()).cancelledByModerator, isFalse);
      expect(ModeratorOffer.fromJson(row(flag: 'true')).cancelledByModerator, isFalse);
      expect(ModeratorOffer.fromJson(row(flag: false)).cancelledByModerator, isFalse);
    });
  });

  group('THE WORDS ON AN OFFER', () {
    test('the customer\'s card says «ملغي» for it, the hired one too, where a refused offer says «مرفوض» and a hire that stands its project\'s word', () {
      expect(offerStandingWord(_offer('rejected', mark: true), _project()), 'ملغي');
      expect(offerStandingWord(_offer('approved', mark: true), _project(status: 'inProgress')), 'ملغي', reason: 'before the hire\'s own words');
      expect(offerStandingWord(_offer('approved', mark: true), _project(status: 'closed')), 'ملغي');
      expect(offerStandingWord(_offer('rejected'), _project()), 'مرفوض', reason: 'CONTROL');
      expect(offerStandingWord(_offer('approved'), _project(status: 'inProgress')), 'مقبول - جارٍ', reason: 'CONTROL');
      expect(offerStandingWord(_offer('approved'), _project(status: 'completed')), 'مقبول - مكتمل', reason: 'CONTROL');
    });

    test('the contractor\'s lock line is W5, before a refused offer\'s and before a closed project\'s, and on the hired offer too', () {
      expect(myQuoteLockLine(_offer('rejected', mark: true), _project()), _w5);
      expect(myQuoteLockLine(_offer('rejected', mark: true), _project(status: 'closed')), _w5);
      expect(myQuoteLockLine(_offer('approved', mark: true), _project(status: 'inProgress')), _w5, reason: 'the hire\'s project may still read as under way');
      expect(myQuoteLockLine(_offer('rejected'), _project()), _refusedLock, reason: 'CONTROL: a refusal');
      expect(myQuoteLockLine(_offer('pending'), _project()), isNull, reason: 'CONTROL: a waiting offer on an open project');
      expect(myQuoteLockLine(_offer('approved'), _project(status: 'inProgress')), 'لم يعد هذا الطلب يستقبل عروضًا', reason: 'CONTROL: a hire that stands, as it was');
    });

    test('how the offer stands, at the head of the contractor\'s path: «ملغي», the hired one too; «تم قبول عرضك» for a hire that stands', () {
      expect(myQuoteStatus(_offer('rejected', mark: true)).label, 'ملغي');
      expect(myQuoteStatus(_offer('approved', mark: true)).label, 'ملغي');
      expect(myQuoteStatus(_offer('rejected')).label, 'لم يتم قبول عرضك', reason: 'CONTROL');
      expect(myQuoteStatus(_offer('approved')).label, 'تم قبول عرضك', reason: 'CONTROL');
    });

    test('the last step of the path, for each viewer: «ملغي» and no sentence of its own (W5 is the lock line); the hired offer is not «العميل قبل عرضك»', () {
      for (final bool customer in <bool>[true, false]) {
        for (final String status in <String>['rejected', 'approved']) {
          final ({String title, String sub, IconData icon, Color colour, bool now}) step =
              offerOutcomeStep(_offer(status, mark: true), viewerIsCustomer: customer);
          expect(<String>[step.title, step.sub], <String>['ملغي', ''], reason: '$status, customer: $customer');
          expect(step.now, isTrue);
        }
      }
      // CONTROLS: a refused offer and a hire that stands are worded as they were.
      expect(offerOutcomeStep(_offer('rejected'), viewerIsCustomer: false).title, 'رفض العميل عرضك');
      expect(offerOutcomeStep(_offer('rejected'), viewerIsCustomer: true).title, 'رفضت هذا العرض');
      expect(offerOutcomeStep(_offer('approved'), viewerIsCustomer: false).title, _approvedTitle);
    });

    test('the contractor\'s doors: the project is gone to him (the line a taken-down project has), whatever the page he holds still says of it', () {
      for (final String status in <String>['rejected', 'approved']) {
        final ServiceApplication marked = _offer(status, mark: true);
        expect(offerActionsLock(marked, _project()), _goneLine, reason: '$status over a project the page still reads as open');
        expect(offerActionsLock(marked, _project(status: 'inProgress')), _goneLine);
        expect(offerActionsLock(marked, _project(takenDown: true)), _goneLine);
        expect(visitArrangeLock(marked, _project()), _visitGone, reason: '$status: a visit is shut, gone and not «closed»');
        expect(visitArrangeLock(marked, _project(status: 'inProgress')), _visitGone, reason: 'the hire\'s project may still read as under way');
        expect(offerMayChange(marked, _project()), isFalse);
      }
      // CONTROLS: the same projects, no mark.
      expect(offerActionsLock(_offer('pending'), _project()), isNull);
      expect(offerActionsLock(_offer('rejected'), _project()), isNull, reason: 'a refused offer has no such doors, and says its own state elsewhere');
      expect(offerActionsLock(_offer('pending'), _project(takenDown: true)), _goneLine);
      expect(offerMayChange(_offer('pending'), _project()), isTrue);
      expect(visitArrangeLock(_offer('pending'), _project()), isNull);
      expect(visitArrangeLock(_offer('approved'), _project(status: 'inProgress')), isNull);
      expect(visitArrangeLock(_offer('rejected'), _project()), _visitClosed, reason: 'a refusal is a closed project to the visit, as it was');
      expect(visitArrangeLock(_offer('pending'), _project(takenDown: true)), _visitGone);
    });

    test('the moderator\'s word: W6 for a rejected or an approved offer a moderator\'s cancel ended; the old words for the others', () {
      expect(moderatorOfferStatus('rejected', cancelledByModerator: true), _w6);
      expect(moderatorOfferStatus('approved', cancelledByModerator: true), _w6, reason: 'the hired offer stays approved with the mark');
      expect(moderatorOfferStatus('rejected'), 'رفضه العميل أو اختير غيره');
      expect(moderatorOfferStatus('approved'), 'تم قبول العرض');
      expect(moderatorOfferStatus('rejected', cancelledByModerator: false), 'رفضه العميل أو اختير غيره');
      expect(moderatorOfferStatus('pending', cancelledByModerator: true), 'بانتظار الرد', reason: 'the mark is held to the two states it can sit on');
      expect(moderatorOfferStatus('withdrawn', cancelledByModerator: true), 'سحبه المقاول');
      expect(moderatorOfferStatus('rejected', closedByBlock: true), 'أُلغي بسبب حظر العميل للمقاول', reason: 'CONTROL: the block\'s S22');
      expect(moderatorOfferStatus('rejected', closedByBlock: true, cancelledByModerator: true), 'أُلغي بسبب حظر العميل للمقاول', reason: 'the block was first');
    });
  });

  group('THE PATH', () {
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

    for (final bool customer in <bool>[true, false]) {
      for (final String status in <String>['rejected', 'approved']) {
        testWidgets('${customer ? 'the customer' : 'the contractor'} reads «ملغي» last on a $status offer, closed for good: no decision, no hire\'s «قبلت هذا العرض»',
            (WidgetTester tester) async {
          await pump(tester, NegotiationThread(application: _offer(status, mark: true), viewerIsCustomer: customer, now: _now));
          final List<PathStep> steps = tester.widgetList<PathStep>(find.byType(PathStep)).toList();
          expect(steps.last.title, 'ملغي');
          expect(tester.widget<PathStep>(find.byKey(const ValueKey<String>('offerPathOutcome'))).last, isTrue);
          expect(find.text('اقبل العرض أو ارفضه'), findsNothing);
          expect(find.text('قبلت هذا العرض'), findsNothing);
          expect(find.text(_approvedTitle), findsNothing);
          expect(find.text('رفضت هذا العرض'), findsNothing);
          expect(find.text('رفض العميل عرضك'), findsNothing);
        });
      }
    }

    testWidgets('a hire that stands still ends in its own step (CONTROL)', (WidgetTester tester) async {
      await pump(tester, NegotiationThread(application: _offer('approved'), viewerIsCustomer: false, now: _now));
      expect(tester.widgetList<PathStep>(find.byType(PathStep)).last.title, _approvedTitle);
    });

    test('the hired offer\'s commission note is not drawn in a cancelled step; it is while the hire stands', () {
      const Widget note = Text('عمولة');
      List<OfferPathItem> path(ServiceApplication q) => offerPathItems(q, viewerIsCustomer: false, now: _now, outcome: note);
      expect(path(_offer('approved')).last.child, same(note), reason: 'CONTROL: the commission is owed on a hire that stands');
      expect(path(_offer('approved', mark: true)).last.child, isNull);
      expect(path(_offer('rejected', mark: true)).last.child, isNull);
    });

    test('a booked visit the cancel ended reads «أُلغيت المعاينة» with its moment kept, on the pending offer it rejected and on the hired one; a waiting offer with the same moment says nothing (CONTROL)', () {
      const String when = '2026-12-02T09:00:00.000Z';
      for (final String status in <String>['rejected', 'approved']) {
        final List<OfferPathItem> path = offerPathItems(_offer(status, mark: true, visitAt: when), viewerIsCustomer: false, now: _now);
        expect(<String>[for (final OfferPathItem i in path) if (i.kind == OfferPathKind.visit) i.title], <String>[kVisitEndedTitle], reason: status);
      }
      final List<OfferPathItem> waiting = offerPathItems(_offer('pending', visitAt: when), viewerIsCustomer: false, now: _now);
      expect(<OfferPathItem>[for (final OfferPathItem i in waiting) if (i.kind == OfferPathKind.visit) i], isEmpty);
    });
  });

  group('THE CONTRACTOR\'S PAGE', () {
    offerTestHooks();

    ServiceApplication own({String status = 'rejected', bool mark = true}) => ServiceApplication.fromJson(<String, dynamic>{
          'apiId': 'q-1', 'contractorPhone': offerTestMe, 'status': status, 'price': 40000, 'filedPrice': 40000,
          'message': 'عرض تفصيلي للمشروع بكامل التفاصيل', 'date': '2026-10-25T10:00:00.000Z', 'negotiation': 'none', 'rounds': <dynamic>[],
          'durationDays': 30, 'priceMode': 'total', 'startsOn': '2026-12-01', 'endsOn': '2026-12-31',
          if (mark) 'cancelledByModerator': true,
        });

    Finder at(String key) => find.byKey(ValueKey<String>(key), skipOffstage: false);

    testWidgets('a moderator-cancelled offer: W5 under it, «ملغي» as its last step and at its head, and no «حدد السعر», «تحديث التفاصيل» or answer', (WidgetTester tester) async {
      final OfferTestQuotes quotes = OfferTestQuotes()..mine = own();
      await pumpOfferPage(tester, quotes, OfferTestEdits());
      expect(tester.widget<Text>(at('myQuoteLock')).data, _w5);
      expect(find.text(_w5, skipOffstage: false), findsOneWidget, reason: 'said once: the step and the head say the plain word');
      expect(find.text('ملغي', skipOffstage: false), findsWidgets, reason: 'the head and the last step');
      expect(find.text(_refusedLock, skipOffstage: false), findsNothing);
      expect(find.text('رفض العميل عرضك', skipOffstage: false), findsNothing);
      expect(at('offerPathSetPrice'), findsNothing);
      expect(at('quoteUpdateDetails'), findsNothing);
      expect(at('priceAccept'), findsNothing);
      expect(at('priceNewAfterDecline'), findsNothing);
    });

    testWidgets('the HIRED offer a cancel ended says it too: W5, «ملغي», and no commission note nor «العميل قبل عرضك»', (WidgetTester tester) async {
      final OfferTestQuotes quotes = OfferTestQuotes()..mine = own(status: 'approved');
      await pumpOfferPage(tester, quotes, OfferTestEdits(), row: offerTestRow(status: 'inProgress'));
      expect(tester.widget<Text>(at('myQuoteLock')).data, _w5);
      expect(find.text(_approvedTitle, skipOffstage: false), findsNothing);
      expect(find.textContaining('عمولة مقاولون', skipOffstage: false), findsNothing);
      expect(at('offerPathSetPrice'), findsNothing);
      expect(at('quoteUpdateDetails'), findsNothing);
    });

    testWidgets('a refused offer keeps its own lock line and step, and a hire that stands has none (CONTROLS)', (WidgetTester tester) async {
      final OfferTestQuotes quotes = OfferTestQuotes()..mine = own(mark: false);
      await pumpOfferPage(tester, quotes, OfferTestEdits());
      expect(tester.widget<Text>(at('myQuoteLock')).data, _refusedLock);
      expect(find.text(_w5, skipOffstage: false), findsNothing);
      quotes.mine = own(status: 'approved', mark: false);
      await pumpOfferPage(tester, quotes, OfferTestEdits(), row: offerTestRow(status: 'inProgress'));
      expect(at('myQuoteLock'), findsNothing);
      expect(find.text(_approvedTitle, skipOffstage: false), findsOneWidget);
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

    PageRow row(String id, String? chip, String summary, {String status = 'pending', bool mark = false, bool block = false}) => PageRow(id: 'q-$id', data: <String, dynamic>{
          'contractorPhone': _me, 'contractorName': 'مقاول', 'status': status, 'message': 'عرض', 'price': 42000,
          'projectApiId': '01a0c1d2-0000-7000-8000-0000000000$id', 'date': '2026-11-1${id.substring(1)}T08:00:00.000Z',
          'projectSummary': summary, 'chip': chip, if (mark) 'cancelledByModerator': true, if (block) 'closedByBlock': true,
        });

    String key(String n) => 'api:01a0c1d2-0000-7000-8000-0000000000$n';

    Future<_Offers> open(WidgetTester tester, List<PageRow> rows) async {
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
        builder: (BuildContext context, Widget? _) => MaterialApp(
          navigatorKey: _nav,
          home: BlocProvider<UsersCubit>.value(value: users, child: const MyOffersPage()),
        ),
      ));
      await frames(tester, 20);
      return quotes;
    }

    testWidgets('a moderator-cancelled offer, pending or hired, is «ملغي» and its card says W5 under the pill; a refused offer is «مرفوض» and says nothing more',
        (WidgetTester tester) async {
      await open(tester, <PageRow>[
        row('01', 'cancelled', 'ترميم دورة مياه', status: 'rejected', mark: true),
        row('02', 'cancelled', 'تركيب مظلة سيارات', status: 'approved', mark: true),
        row('03', 'notAccepted', 'دهان واجهة', status: 'rejected'),
      ]);
      for (final String n in <String>['01', '02']) {
        expect(find.descendant(of: keyed('offerStatus:${key(n)}'), matching: find.text('ملغي')), findsOneWidget, reason: n);
        expect(tester.widget<Text>(keyed('offerModCancelled:${key(n)}')).data, _w5, reason: n);
      }
      expect(find.descendant(of: keyed('offerStatus:${key('03')}'), matching: find.text('مرفوض')), findsOneWidget);
      expect(keyed('offerModCancelled:${key('03')}'), findsNothing);
      expect(find.text(_w5), findsNWidgets(2), reason: 'said once on each of the two cards');
      expect(keyed('offerMessageCustomer:${key('02')}'), findsNothing, reason: 'the hired offer is not won work any more: no «مراسلة العميل»');
    });

    testWidgets('AGAINST AN OLD SERVER (no mark): a hired offer under «ملغي» for another reason (the customer cancelled the project) says nothing more, and a refused one is as it was',
        (WidgetTester tester) async {
      await open(tester, <PageRow>[
        row('04', 'cancelled', 'ترميم دورة مياه', status: 'approved'),
        row('05', 'cancelled', 'ترميم مطبخ', status: 'rejected', block: true),
      ]);
      expect(find.descendant(of: keyed('offerStatus:${key('04')}'), matching: find.text('ملغي')), findsOneWidget);
      expect(keyed('offerModCancelled:${key('04')}'), findsNothing);
      expect(find.text(_w5), findsNothing);
      expect(keyed('offerBlockClosed:${key('05')}'), findsOneWidget, reason: 'CONTROL: a block\'s card still says its own line');
      expect(keyed('offerModCancelled:${key('05')}'), findsNothing);
    });

    testWidgets('a row with NO `chip` (a store that sends none) places the marked offers under «ملغي» by their own status, the hired one too',
        (WidgetTester tester) async {
      await open(tester, <PageRow>[
        row('06', null, 'ترميم دورة مياه', status: 'rejected', mark: true),
        row('07', null, 'تركيب مظلة', status: 'approved', mark: true),
        row('08', null, 'دهان', status: 'approved'),
      ]);
      expect(find.descendant(of: keyed('offerStatus:${key('06')}'), matching: find.text('ملغي')), findsOneWidget);
      expect(find.descendant(of: keyed('offerStatus:${key('07')}'), matching: find.text('ملغي')), findsOneWidget);
      expect(find.descendant(of: keyed('offerStatus:${key('08')}'), matching: find.text('مقبول - جارٍ')), findsOneWidget, reason: 'CONTROL');
    });

    testWidgets('EVERY ACTION UPDATES ITS PAGE: «عروضي» open on a waiting offer reads again when a push is heard, and the offer a moderator cancelled is «ملغي» with W5, with no tap',
        (WidgetTester tester) async {
      final _Offers quotes = await open(tester, <PageRow>[row('09', 'open', 'ترميم دورة مياه')]);
      expect(find.descendant(of: keyed('offerStatus:${key('09')}'), matching: find.text('نشط')), findsOneWidget, reason: 'CONTROL: waiting when opened');
      expect(find.text(_w5), findsNothing);
      final int reads = quotes.reads;
      // The moderator takes the project down: the server holds the offer rejected and marked, and the push reaches the open page.
      quotes.rows = <PageRow>[row('09', 'cancelled', 'ترميم دورة مياه', status: 'rejected', mark: true)];
      ShownPageNudge.pushHeard();
      await frames(tester, 12);
      expect(quotes.reads, greaterThan(reads), reason: 'the page read its list again');
      expect(find.descendant(of: keyed('offerStatus:${key('09')}'), matching: find.text('ملغي')), findsOneWidget);
      expect(tester.widget<Text>(keyed('offerModCancelled:${key('09')}')).data, _w5);
    });

    testWidgets('and when it is shown again: a page above pops, and the page reads its list again', (WidgetTester tester) async {
      final _Offers quotes = await open(tester, <PageRow>[row('10', 'open', 'ترميم دورة مياه')]);
      unawaited(_nav.currentState!.push(MaterialPageRoute<void>(builder: (_) => const Scaffold(body: Text('صفحة فوقها')))));
      await frames(tester, 12);
      expect(find.text('صفحة فوقها'), findsOneWidget);
      final int reads = quotes.reads;
      quotes.rows = <PageRow>[row('10', 'cancelled', 'ترميم دورة مياه', status: 'approved', mark: true)];
      _nav.currentState!.pop();
      await frames(tester, 12);
      expect(quotes.reads, greaterThan(reads));
      expect(tester.widget<Text>(keyed('offerModCancelled:${key('10')}')).data, _w5);
    });
  });

  group('THE MODERATOR\'S PAGE', () {
    Future<void> open(WidgetTester tester, _Moderator queue) async {
      // A fresh page each time: the same type at the same place would keep its state and its first read.
      await tester.pumpWidget(const SizedBox());
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(home: ModeratorOfferPage(offerId: 'q-1', queue: queue)),
      ));
      await frames(tester, 4);
    }

    testWidgets('the offer\'s word in its header is W6 for an offer a moderator\'s cancel ended, rejected or hired', (WidgetTester tester) async {
      await open(tester, _Moderator(status: 'rejected', mark: true));
      expect(find.textContaining(_w6), findsOneWidget);
      expect(find.textContaining('رفضه العميل أو اختير غيره'), findsNothing);
      await open(tester, _Moderator(status: 'approved', mark: true));
      expect(find.textContaining(_w6), findsOneWidget);
      expect(find.textContaining('تم قبول العرض'), findsNothing);
    });

    testWidgets('and the old words for a refused offer and a hire that stands (CONTROLS)', (WidgetTester tester) async {
      await open(tester, _Moderator(status: 'rejected', mark: false));
      expect(find.textContaining('رفضه العميل أو اختير غيره'), findsOneWidget);
      expect(find.textContaining(_w6), findsNothing);
      await open(tester, _Moderator(status: 'approved', mark: false));
      expect(find.textContaining('تم قبول العرض'), findsOneWidget);
      expect(find.textContaining(_w6), findsNothing);
    });

    testWidgets('EVERY ACTION UPDATES ITS PAGE: the moderator\'s offer page reads again when a push is heard, and W6 replaces the hire\'s word', (WidgetTester tester) async {
      final _Moderator queue = _Moderator(status: 'approved', mark: false);
      await open(tester, queue);
      expect(find.textContaining('تم قبول العرض'), findsOneWidget);
      queue.mark = true;
      ShownPageNudge.pushHeard();
      await frames(tester, 6);
      expect(find.textContaining(_w6), findsOneWidget);
      expect(find.textContaining('تم قبول العرض'), findsNothing);
    });
  });

  group('THE CONTRACTOR\'S QUOTE PAGE READS AGAIN', () {
    offerTestHooks();

    ServiceApplication wire(String status, {bool mark = false}) => ServiceApplication.fromJson(<String, dynamic>{
          'apiId': 'q-1', 'contractorPhone': offerTestMe, 'status': status, 'price': 40000, 'filedPrice': 40000,
          'message': 'عرض تفصيلي للمشروع بكامل التفاصيل', 'date': '2026-10-25T10:00:00.000Z', 'negotiation': 'none', 'rounds': <dynamic>[],
          'durationDays': 30, 'priceMode': 'total', 'startsOn': '2026-12-01', 'endsOn': '2026-12-31',
          if (mark) 'cancelledByModerator': true,
        });

    Future<OfferTestQuotes> openQuotePage(WidgetTester tester, ServiceApplication first) async {
      tester.view.physicalSize = const Size(1080, 2400);
      tester.view.devicePixelRatio = 2.625;
      addTearDown(tester.view.reset);
      final OfferTestQuotes quotes = OfferTestQuotes()..mine = first;
      final OfferTestContractor cubit = OfferTestContractor(quotes, OfferTestEdits());
      addTearDown(cubit.close);
      await tester.pumpWidget(const SizedBox());
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          home: Directionality(
            textDirection: TextDirection.rtl,
            child: BlocProvider<UsersCubit>.value(
              value: cubit,
              child: BlocProvider<ChatCubit>(create: (_) => ChatCubit(), child: MyQuotePage(askedService: offerTestRow())),
            ),
          ),
        ),
      ));
      await frames(tester, 8);
      return quotes;
    }

    Finder lock() => find.byKey(const ValueKey<String>('myQuoteLock'), skipOffstage: false);

    testWidgets('EVERY ACTION UPDATES ITS PAGE: «عرضي على هذا المشروع» open on a waiting offer reads the offer again when a push is heard after the cancel (D12 asks no project, so a hidden one answers), and it says W5 with no «حدد السعر» or «تحديث التفاصيل»',
        (WidgetTester tester) async {
      final OfferTestQuotes quotes = await openQuotePage(tester, wire('pending'));
      expect(lock(), findsNothing, reason: 'CONTROL: a waiting offer of an open project has no lock');
      expect(find.byKey(const ValueKey<String>('quoteUpdateDetails'), skipOffstage: false), findsOneWidget, reason: 'CONTROL: its doors are open');
      final int reads = quotes.reads;
      quotes.mine = wire('rejected', mark: true);
      ShownPageNudge.pushHeard();
      await frames(tester, 12);
      expect(quotes.reads, greaterThan(reads), reason: 'the section read the offer again');
      expect(tester.widget<Text>(lock()).data, _w5);
      expect(find.byKey(const ValueKey<String>('quoteUpdateDetails'), skipOffstage: false), findsNothing);
      expect(find.byKey(const ValueKey<String>('offerPathSetPrice'), skipOffstage: false), findsNothing);
    });

    testWidgets('and the hired offer\'s page, the same push: the hire is cancelled, W5 is drawn under it and the hire\'s words are gone',
        (WidgetTester tester) async {
      final OfferTestQuotes quotes = await openQuotePage(tester, wire('approved'));
      expect(lock(), findsNothing, reason: 'CONTROL: a hire that stands has no lock');
      expect(find.text(_approvedTitle, skipOffstage: false), findsOneWidget, reason: 'CONTROL');
      quotes.mine = wire('approved', mark: true);
      ShownPageNudge.pushHeard();
      await frames(tester, 12);
      expect(tester.widget<Text>(lock()).data, _w5);
      expect(find.text(_approvedTitle, skipOffstage: false), findsNothing);
    });
  });

  group('EVERY PAGE THAT DRAWS THE MARK MIXES IN `ReadsAgainWhenShown` (AGENTS.md: every action updates the page that shows it)', () {
    // The eight pages the plan names: the contractor's «عروضي», the quote page, the customer's project offers, the chats list and room, the accepted
    // offer, the notices and the moderator's offer. A page that loses the mixin stops reading again when a push is heard and when it is shown again.
    for (final (String file, String state) in <(String, String)>[
      ('my_offers_page', '_MyOffersPageState'),
      ('my_quote_page', '_MyQuotePageState'),
      ('project_offers_page', '_ProjectOffersPageState'),
      ('chats_page', '_ChatsPageState'),
      ('chat_room_page', '_ChatRoomPageState'),
      ('accepted_offer_page', '_AcceptedOfferPageState'),
      ('notifications_page', '_NotificationsPageState'),
      ('moderator_offer_page', '_ModeratorOfferPageState'),
    ]) {
      test('$file: $state mixes in ReadsAgainWhenShown and overrides readAgain', () {
        final String src = File('lib/ui/pages/$file.dart').readAsStringSync();
        expect(RegExp('class $state extends State<\\w+>[^{]*\\bReadsAgainWhenShown<\\w+>').hasMatch(src), isTrue, reason: '$state lost its mixin');
        expect(src, contains('Future<void> readAgain()'), reason: '$file reads nothing again');
      });
    }
  });
}

final GlobalKey<NavigatorState> _nav = GlobalKey<NavigatorState>();

void unawaited(Future<void> f) {}

/// «عروضي»'s store: every chip answers [rows]; each read of the list is counted.
class _Offers implements ContractorQuotes {
  _Offers(this.rows);
  List<PageRow> rows;
  int reads = 0;
  @override
  Future<QueryPage> fetchMyOffers(
      {required String contractorPhone, bool reset = false, OfferFilter filter = OfferFilter.all, OfferSort sort = OfferSort.latest}) async {
    reads++;
    return OffersPage(rows, exhausted: true, counts: reset ? OfferCounts.fromJson(<String, int>{'all': rows.length}) : null);
  }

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

/// The moderator's read of one offer; [status] and [mark] may move between reads.
class _Moderator implements ReportQueueApi {
  _Moderator({required this.status, required this.mark});
  String status;
  bool mark;
  @override
  Future<ModeratorOffer> offer(String id) async => ModeratorOffer.fromJson(<String, dynamic>{
        'quote': <String, dynamic>{
          'id': 'q-1', 'status': status, 'price': 40000, 'filedAt': '2026-11-20T10:00:00.000Z',
          'contractor': <String, dynamic>{'name': 'مقاول'}, if (mark) 'cancelledByModerator': true,
        },
        'request': <String, dynamic>{'id': _p1, 'status': 'closed', 'deleted': true, 'customerName': 'عميل'},
        'rounds': <dynamic>[],
        'steps': <dynamic>[],
        'messages': <dynamic>[],
      });
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}
