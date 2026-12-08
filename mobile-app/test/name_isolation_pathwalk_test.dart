// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// pathwalk NAME-ISO (6 Dec 2026; offrw's NAME-SWEEP, review answer 10, «other lanes»): a person's name said inside an Arabic sentence is ONE
// isolate, U+2068 … U+2069, so a Latin name such as «Al Waha Contracting & Maintenance Est.» keeps its full stop at its own end instead of
// the Arabic run's (the render RF1c showed «… Al Waha Contracting & .Maintenance Est»). The name is trimmed first, '' stays '' (no pair
// around nothing), and it is never isolated twice: every row below counts EXACTLY one U+2068 and one U+2069 per name it says.
//
// The places, in pathwalk's files:
//   * the property/goods deal in the chat (`deal_strip.dart`): its sentences take the name from ONE binding, [dealSaidName], which
//     the strip's `_name` and the answer dialog use; the builders and the rating sheet (`deal_review_sheet.dart`) say it as handed, so
//     the binding is held here THROUGH the drawn strip, the drawn dialog and the drawn sheet, and the sheet's title must hold one pair;
//   * the closed property's trail (`deal_outcome.dart`): «قيّمك … على هذا العقار» and the taker's bold name after «تم البيع إلى»;
//   * a person's ratings page (`public_profile_page.dart`): its title «تقييمات …» and «رد …»;
//   * the verification queue (`verification_queue_api_page.dart`): the removal line and the confirm dialog's «على حساب …»;
//   * the block (`report_sheet.dart`'s dialog title «حظر …», `moderation_menu.dart`'s two toasts «تم حظر …»);
//   * the idea photo's «أعمال …» handed to the request form (`idea_photo_page.dart`), and the property queue's «المعلن: … (…)».
// The rows that are not driven here are held by the tests that draw those screens, their pins spelled with the escapes.
//
// The expectations are SPELLED with the escapes and never built with `isolated()` or `isolatedPersonName()`: an expectation derived from the
// code under test would stay green with the isolate taken out of it.
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/deals_api.dart';
import 'package:real_state/data/api/places_api.dart' show PlaceNames;
import 'package:real_state/data/api/properties_owner.dart';
import 'package:real_state/data/models/idea_model.dart';
import 'package:real_state/data/models/property_model.dart';
import 'package:real_state/logic/deal_cubit/deal_cubit.dart';
import 'package:real_state/ui/pages/idea_photo_page.dart' show ideaInspirationSource;
import 'package:real_state/ui/pages/verification_queue_api_page.dart' show queueRemoveMessage;
import 'package:real_state/ui/widgets/chat/deal_review_sheet.dart' show dealReviewTitle;
import 'package:real_state/ui/widgets/chat/deal_strip.dart';
import 'package:real_state/ui/widgets/moderation/report_sheet.dart' show confirmBlock;
import 'package:real_state/ui/widgets/properties/deal_outcome.dart';

const String _fsi = '\u2068';
const String _pdi = '\u2069';

/// The name the render showed wrong, and an Arabic one, so the isolate is shown to be said whatever the script.
const String _latin = 'Al Waha Contracting & Maintenance Est.';
const String _arabic = 'مؤسسة الواحة';

/// [_latin] as ONE isolate, spelled.
const String _latinIso = '\u2068Al Waha Contracting & Maintenance Est.\u2069';

int _count(String text, String part) => part.allMatches(text).length;

/// [text] says [times] names, each as exactly one pair, and no pair is open inside another.
void _holds(String text, {int times = 1, String? reason}) {
  expect(_count(text, _fsi), times, reason: '${reason ?? text}: U+2068 count');
  expect(_count(text, _pdi), times, reason: '${reason ?? text}: U+2069 count');
  int depth = 0;
  for (final int r in text.runes) {
    if (r == 0x2068) depth++;
    if (r == 0x2069) depth--;
    expect(depth, inInclusiveRange(0, 1), reason: '${reason ?? text}: a pair inside a pair');
  }
}

/// The text of the one [Text] or [RichText] under [finder], whatever its spans.
String _drawn(WidgetTester tester, Finder finder) {
  final Widget w = tester.widget(finder);
  if (w is Text) return w.data ?? w.textSpan!.toPlainText();
  if (w is RichText) return w.text.toPlainText();
  throw StateError('not a text: $w');
}

// ---- the deal in the chat ----

const String _chat = 'chat-1';

Deal _deal({DealPhase phase = DealPhase.proposed, DealSide mine = DealSide.owner, bool canRate = false, String title = ''}) => Deal(
    id: 'd-1',
    thing: DealThing.property,
    advertId: 'a-1',
    advertTitle: title,
    phase: phase,
    mine: mine,
    proposedAt: DateTime.utc(2026, 11, 10, 10),
    canRate: canRate);

class _Store implements DealStore {
  ThreadDeal thread = const ThreadDeal();

  @override
  Future<ThreadDeal> threadDeal(String chatId) async => thread;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

Widget _app(Widget home) => ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        builder: (BuildContext context, Widget? child) => Directionality(textDirection: TextDirection.rtl, child: child!),
        home: home,
      ),
    );

Future<DealCubit> _pumpStrip(WidgetTester tester, _Store store, String name) async {
  tester.view.physicalSize = const Size(1080, 2400);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  final DealCubit cubit = DealCubit(store, _chat);
  addTearDown(cubit.close);
  await cubit.load();
  await tester.pumpWidget(_app(Scaffold(
    body: Column(children: <Widget>[DealStrip(cubit: cubit, otherName: name), const Expanded(child: SizedBox())]),
  )));
  await tester.pump();
  return cubit;
}

// ---- the closed property's trail ----

const String _thread = '01a1cfd3-2f24-73e0-aa5c-e3ba08f3c316';
const String _seller = '+966552170078'; // backend/etl/fixtures/known-numbers.txt
final String _future = DateTime.now().add(const Duration(days: 30)).toString();

Property _closed(String name) => Property.fromJson(
      propertyJsonFromMine(<String, dynamic>{
        'id': 'p1', 'slug': 's-p1', 'title': 'فيلا', 'propertyType': 'apartment', 'offerType': 'sale', 'offerGroup': 'sale',
        'price': 900000, 'status': 'approved', 'reviewNote': '', 'dealStatus': 'closed', 'isActive': true, 'ownerVisible': true,
        'adLicenseNumber': '7000000012', 'adLicenseExpiry': '2999-01-01', 'licenceLapsed': false, 'coverImage': null, 'photos': 3,
        'views': 4, 'postedAt': '2026-11-01T10:00:00.000Z', 'expiresAt': _future, 'takenDown': false,
        'taker': <String, Object>{'name': name, 'threadId': _thread},
        'rating': <String, Object>{'rate': 4.5, 'body': 'تعامل راقٍ', 'raterName': name, 'writtenAt': '2026-11-12T12:54:46.356Z'},
      }, PlaceNames.fromJson(const <String, dynamic>{}), phone: _seller),
      id: 'p1',
      isCard: true,
    );

void main() {
  group('the deal in the chat takes its name from ONE binding (dealSaidName)', () {
    test('a name is trimmed and isolated once; a room with no name says «الطرف الآخر» bare', () {
      expect(dealSaidName(_latin), _latinIso);
      expect(dealSaidName('  $_latin \n'), _latinIso, reason: 'trimmed INSIDE the pair');
      expect(dealSaidName(_arabic), '\u2068مؤسسة الواحة\u2069');
      expect(dealSaidName(''), 'الطرف الآخر');
      expect(dealSaidName('   '), 'الطرف الآخر');
      _holds(dealSaidName('الطرف الآخر'), reason: 'a person NAMED «الطرف الآخر» is still a name');
    });

    test('each of the deal\'s sentences, fed by the binding, says one pair per name and keeps its words', () {
      final String who = dealSaidName(_latin);
      final Map<String, String> said = <String, String>{
        'dealProposeTitle': dealProposeTitle(who),
        'dealDialogBody': dealDialogBody(who),
        'dealWaitingText (no title)': dealWaitingText(who, ''),
        'dealWaitingText (a title)': dealWaitingText(who, 'فيلا'),
        'dealAnswerTitle': dealAnswerTitle(who),
        'dealConfirmedOwner': dealConfirmedOwner(who, 'فيلا'),
        'dealDeclinedOwner': dealDeclinedOwner(who, 'فيلا'),
        'dealRateTitle': dealRateTitle(who),
        'dealRatedByMe': dealRatedByMe(who),
        'dealRatedMe': dealRatedMe(who),
        'dealReviewTitle': dealReviewTitle(who),
        // goods PT2a's dialog and PT2b's amount sentences take the same binding.
        'dealDialogHowMuch': dealDialogHowMuch(who, 'أسمنت'),
        'dealDialogPartBody': dealDialogPartBody(who, '380 كيسًا', '120 كيسًا'),
        'dealWaitingAmount': dealWaitingAmount(who, 'أسمنت', '120 كيسًا'),
        'dealAnswerAmount': dealAnswerAmount(who, '', '120 كيسًا'),
        'dealDeclinedAmount': dealDeclinedAmount(who, 'أسمنت', '120 كيسًا'),
        'dealConfirmedOwnerAll': dealConfirmedOwnerAll(who, 'أسمنت', '500 كيس'),
        'dealConfirmedOwnerPart': dealConfirmedOwnerPart(who, 'أسمنت', '120 كيسًا', '380 كيسًا'),
      };
      for (final MapEntry<String, String> e in said.entries) {
        _holds(e.value, reason: e.key);
      }
      expect(said['dealProposeTitle'], 'اتفقت مع \u2068Al Waha Contracting & Maintenance Est.\u2069؟');
      expect(said['dealAnswerTitle'], '\u2068Al Waha Contracting & Maintenance Est.\u2069 يؤكد أنك أخذت العقار. هل هذا صحيح؟');
      expect(said['dealRatedMe'], '\u2068Al Waha Contracting & Maintenance Est.\u2069 قيّمك');
      expect(said['dealReviewTitle'], 'قيّم \u2068Al Waha Contracting & Maintenance Est.\u2069');
      expect(said['dealAnswerAmount'], '\u2068Al Waha Contracting & Maintenance Est.\u2069 يؤكد أنك أخذت 120 كيسًا. هل هذا صحيح؟');
      expect(said['dealConfirmedOwnerPart'],
          'تم الاتفاق مع \u2068Al Waha Contracting & Maintenance Est.\u2069 على 120 كيسًا من «أسمنت»، وبقي في إعلانك 380 كيسًا');
    });

    testWidgets('DRAWN: the publisher\'s question «اتفقت مع …؟» holds the name once', (WidgetTester tester) async {
      final _Store store = _Store()..thread = const ThreadDeal(candidates: <DealCandidate>[DealCandidate(advertId: 'a-1', title: 'فيلا')]);
      await _pumpStrip(tester, store, '  $_latin ');
      expect(find.text('اتفقت مع \u2068Al Waha Contracting & Maintenance Est.\u2069؟'), findsOneWidget);
      expect(tester.takeException(), isNull);
    });

    testWidgets('DRAWN: the publisher\'s wait «بانتظار تأكيد …» holds the name once', (WidgetTester tester) async {
      final _Store store = _Store()..thread = ThreadDeal(deal: _deal());
      await _pumpStrip(tester, store, _latin);
      final Finder wait = find.text('بانتظار تأكيد \u2068Al Waha Contracting & Maintenance Est.\u2069 لأخذ العقار');
      expect(wait, findsOneWidget);
      _holds(_drawn(tester, wait));
    });

    testWidgets('DRAWN: a confirmed deal\'s «قيّم …» and the rating sheet it opens hold the name once each (never nested)',
        (WidgetTester tester) async {
      final _Store store = _Store()..thread = ThreadDeal(deal: _deal(phase: DealPhase.confirmed, mine: DealSide.taker, canRate: true));
      await _pumpStrip(tester, store, _latin);
      final Finder rate = find.text('قيّم \u2068Al Waha Contracting & Maintenance Est.\u2069');
      expect(rate, findsOneWidget, reason: 'the band\'s title');
      await tester.tap(rate, warnIfMissed: false);
      await tester.pumpAndSettle();
      final Finder button = find.widgetWithText(ElevatedButton, 'قيّم');
      if (find.byType(BottomSheet).evaluate().isEmpty && button.evaluate().isNotEmpty) {
        await tester.tap(button.first);
        await tester.pumpAndSettle();
      }
      expect(find.byType(BottomSheet), findsOneWidget, reason: 'the rating sheet is open');
      final Finder sheetTitle = find.descendant(of: find.byType(BottomSheet), matching: find.textContaining('قيّم '));
      expect(sheetTitle, findsOneWidget);
      _holds(_drawn(tester, sheetTitle), reason: 'the sheet\'s title');
    });

    testWidgets('DRAWN: the question put to the person named, asked in its own dialog, holds the name once', (WidgetTester tester) async {
      final _Store store = _Store()..thread = ThreadDeal(deal: _deal(mine: DealSide.taker));
      final DealCubit cubit = DealCubit(store, _chat);
      addTearDown(cubit.close);
      await cubit.load();
      await tester.pumpWidget(_app(Scaffold(
        body: Builder(
          builder: (BuildContext context) => TextButton(
            onPressed: () => showDealAnswerDialog(context, cubit: cubit, deal: _deal(mine: DealSide.taker), name: ' $_latin '),
            child: const Text('open'),
          ),
        ),
      )));
      await tester.tap(find.text('open'));
      await tester.pumpAndSettle();
      final Finder title = find.text('\u2068Al Waha Contracting & Maintenance Est.\u2069 يؤكد أنك أخذت العقار. هل هذا صحيح؟');
      expect(title, findsWidgets);
      expect(find.descendant(of: find.byType(AlertDialog), matching: title), findsOneWidget);
    });

    testWidgets('DRAWN: the dialog with no name says «الطرف الآخر» bare', (WidgetTester tester) async {
      final _Store store = _Store()..thread = ThreadDeal(deal: _deal(mine: DealSide.taker));
      final DealCubit cubit = DealCubit(store, _chat);
      addTearDown(cubit.close);
      await cubit.load();
      await tester.pumpWidget(_app(Scaffold(
        body: Builder(
          builder: (BuildContext context) => TextButton(
            onPressed: () => showDealAnswerDialog(context, cubit: cubit, deal: _deal(mine: DealSide.taker), name: '  '),
            child: const Text('open'),
          ),
        ),
      )));
      await tester.tap(find.text('open'));
      await tester.pumpAndSettle();
      expect(find.descendant(of: find.byType(AlertDialog), matching: find.text('الطرف الآخر يؤكد أنك أخذت العقار. هل هذا صحيح؟')),
          findsOneWidget);
    });
  });

  group('the closed property\'s trail (deal_outcome.dart)', () {
    test('«قيّمك … على هذا العقار» says the rater once', () {
      final String line = dealRatedBy(const PropertyDealRating(rate: 4, body: '', raterName: '  $_latin '));
      expect(line, 'قيّمك \u2068Al Waha Contracting & Maintenance Est.\u2069 على هذا العقار');
      _holds(dealRatedBy(const PropertyDealRating(rate: 4, body: '', raterName: _arabic)));
    });

    testWidgets('DRAWN: «تم البيع إلى …» holds the taker once, and «قيّمك …» the rater once', (WidgetTester tester) async {
      tester.view.physicalSize = const Size(1080, 2400);
      tester.view.devicePixelRatio = 3;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(_app(Scaffold(body: DealOutcome(property: _closed(_latin), openChat: (_, __) {}))));
      await tester.pump();
      final String taker = _drawn(tester, find.byKey(const ValueKey<String>('dealOutcomeTaker')));
      expect(taker, 'تم البيع إلى \u2068Al Waha Contracting & Maintenance Est.\u2069');
      _holds(taker);
      expect(find.textContaining('قيّمك \u2068Al Waha Contracting & Maintenance Est.\u2069 على هذا العقار', findRichText: true), findsOneWidget);
    });
  });

  group('the verification queue and the block', () {
    test('the removal line «… من حساب … لدى الجميع» says the account once; a name with no letters is not wrapped', () {
      expect(queueRemoveMessage(' $_latin '),
          'سيختفي شعار «موثّق» من حساب \u2068Al Waha Contracting & Maintenance Est.\u2069 لدى الجميع، وسيصله إشعار بالإزالة وسببها.');
      expect(queueRemoveMessage(''), 'سيختفي شعار «موثّق» من حساب  لدى الجميع، وسيصله إشعار بالإزالة وسببها.',
          reason: "'' stays '': no pair around nothing");
    });

    for (final String name in <String>[_latin, _arabic]) {
      testWidgets('DRAWN: the block dialog\'s title «حظر …» holds «$name» once; no name, «حظر هذا الحساب» bare', (WidgetTester tester) async {
        await tester.pumpWidget(_app(Scaffold(
          body: Builder(
            builder: (BuildContext context) => Column(children: <Widget>[
              TextButton(onPressed: () => confirmBlock(context, phone: '', displayName: ' $name '), child: const Text('named')),
              TextButton(onPressed: () => confirmBlock(context, phone: '', displayName: '  '), child: const Text('nameless')),
            ]),
          ),
        )));
        await tester.tap(find.text('named'));
        await tester.pumpAndSettle();
        expect(find.descendant(of: find.byType(AlertDialog), matching: find.text('حظر $_fsi$name$_pdi')), findsOneWidget);
        Navigator.of(tester.element(find.byType(AlertDialog))).pop(false);
        await tester.pumpAndSettle();
        await tester.tap(find.text('nameless'));
        await tester.pumpAndSettle();
        expect(find.descendant(of: find.byType(AlertDialog), matching: find.text('حظر هذا الحساب')), findsOneWidget);
      });
    }
  });

  group('the idea photo\'s «أعمال …», handed to the request form (drawn there as «من …», idea_request_prefill_test.dart)', () {
    IdeaPhoto photo(String name) => IdeaPhoto(
        imageUrl: 'https://files.example.invalid/ideas/1.webp', title: 'مجلس', note: '', contractorPhone: '', contractorName: name,
        contractorImageUrl: '', contractorLocation: 'الخرج');

    test('the contractor is said once, trimmed; a photo that names nobody hands no source', () {
      expect(ideaInspirationSource(photo(' $_latin ')), 'أعمال \u2068Al Waha Contracting & Maintenance Est.\u2069');
      _holds(ideaInspirationSource(photo(_arabic))!);
      expect(ideaInspirationSource(photo('')), isNull);
      expect(ideaInspirationSource(photo('   ')), isNull);
    });
  });
}
