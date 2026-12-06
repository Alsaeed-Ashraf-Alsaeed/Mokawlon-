// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The first send when it is REFUSED or never answers (offrw B2, push 4a; plan §13.1 items 6, 7, 8; APP-RE, APP-RE-STUCK,
// APP-FAIL-TIMEOUT, L15): every 409 reason says its sentence, closes the sheet and the page reads ONCE; a 429 keeps the sheet,
// reads nothing and makes the send wait; no answer reads BEFORE it speaks («تم إرسال عرضك» when the offer is there, the failed
// line when it is not); and the very send just refused is not offered again over a state that did not change, for a refusal that is a
// fact of the offer. A `not_open` is NOT remembered (A-R2): the page's read brings the offer, not the project, and a project that closed
// under the sheet loses its «تقديم عرض سعر» door, which is the page's own; when it reopens the kept draft is sent again.

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart' show ApiException;
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/api/contractor_quotes.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/my_offer.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/widgets/applications_section.dart';
import 'package:real_state/ui/widgets/quotes/offer_door_run.dart';
import 'package:real_state/ui/widgets/quotes/quote_form.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160052';
const String _p1 = '01a0c1d2-0000-7000-8000-00000000ee03';
const String _message = 'أنفذ العمل خلال شهر بجودة عالية';
const String _messageHint = 'خبرتك، وكيف ستنفذ المشروع، وما يشمله السعر وما لا يشمله';

class _Quotes implements ContractorQuotes {
  ServiceApplication? mine;
  int filed = 0;

  /// What the page read: `fetchMyQuote`.
  int reads = 0;
  ApiException? failWith;

  /// The offer lands on the server, and then no answer comes.
  bool landThenSilent = false;

  /// What the server does as it refuses (a project that moves under the page).
  void Function()? onRefusal;
  void Function()? onRead;

  @override
  Future<ServiceApplication?> fetchMyQuote(AskedService project, {required String contractorPhone}) async {
    reads++;
    onRead?.call();
    return mine;
  }

  @override
  Future<bool> fileQuote(AskedService project, ServiceApplication application) async {
    filed++;
    if (failWith != null) {
      onRefusal?.call();
      throw failWith!;
    }
    if (landThenSilent) {
      mine = ServiceApplication.fromJson(<String, dynamic>{
        'apiId': 'q-1', 'contractorPhone': _me, 'message': application.message, 'price': application.price, 'status': 'pending',
        'date': '2026-09-25T10:00:00.000Z', 'negotiation': 'none',
      });
      throw const ApiException(0, 'network');
    }
    return true;
  }

  @override
  Future<QueryPage> fetchMyOffers(
          {required String contractorPhone, bool reset = false, OfferFilter filter = OfferFilter.all, OfferSort sort = OfferSort.latest}) async =>
      QueryPage.end;
  @override
  Future<void> withdrawOffer(MyOffer offer) async {}
}

class _Contractor extends UsersCubit {
  _Contractor(_Quotes quotes) : super() {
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

AskedService _row({String status = 'open'}) => AskedService.fromJson(<String, dynamic>{
      'apiId': _p1, 'customerPhone': '', 'date': '2026-09-24T10:00:00.000Z', 'serviceDetails': 'ترميم مطبخ',
      'status': status, 'isOpen': status == 'open', 'services': <String>['سباكة'],
    });

Future<void> _frames(WidgetTester tester, [int n = 8]) async {
  for (int i = 0; i < n; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// [keep]: the same cubit (its memory and its drafts) over a new page, as the project changes under it; [status]: what the page reads.
Future<_Contractor> _pump(WidgetTester tester, _Quotes quotes, {_Contractor? keep, String status = 'open'}) async {
  tester.view.physicalSize = const Size(1080, 2400);
  tester.view.devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
  final _Contractor cubit = keep ?? _Contractor(quotes);
  await tester.pumpWidget(const SizedBox());
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: BlocProvider<UsersCubit>.value(
          value: cubit,
          child: BlocProvider<ChatCubit>(
            create: (_) => ChatCubit(),
            child: Scaffold(body: SingleChildScrollView(child: ApplicationsSection(askedService: _row(status: status)))),
          ),
        ),
      ),
    ),
  ));
  await _frames(tester, 4);
  return cubit;
}

Finder _keyed(String key) => find.byKey(ValueKey<String>(key));
Finder _hinted(String hint) => find.byWidgetPredicate((Widget w) => w is TextField && w.decoration?.hintText == hint);

Future<void> _typeIn(WidgetTester tester, Finder f, String text) async {
  await tester.ensureVisible(f);
  await tester.enterText(f, text);
  await tester.pump();
}

Future<void> _openSheet(WidgetTester tester) async {
  final Finder door = find.text('تقديم عرض سعر');
  await tester.scrollUntilVisible(door, 200);
  await tester.tap(door);
  await _frames(tester);
  expect(find.byType(QuoteFormSheet), findsOneWidget, reason: 'the sheet rose');
}

Future<void> _fillAndSend(WidgetTester tester, {String message = _message}) async {
  await _typeIn(tester, _hinted(_messageHint), message);
  await _typeIn(tester, _keyed('quote-total'), '150000');
  await tester.tap(find.text('إرسال العرض'));
  await _frames(tester, 8);
}

/// Whether the sheet's send can be pressed: its InkWell has a tap.
bool _pressable(WidgetTester tester) {
  final Finder ink = find.ancestor(of: _keyed('quote-send'), matching: find.byType(InkWell));
  return tester.widget<InkWell>(ink.first).onTap != null;
}

ApiException _conflict(String reason) => ApiException(409, 'conflict', extra: <String, dynamic>{'reason': reason});

void main() {
  late bool wasGuest;
  late String? wasPhone;
  setUp(() {
    wasGuest = isGuestUser;
    wasPhone = userPhone;
    isGuestUser = false;
    userPhone = _me;
    SharedPreferences.setMockInitialValues(<String, Object>{});
  });
  tearDown(() {
    isGuestUser = wasGuest;
    userPhone = wasPhone;
  });

  testWidgets('EVERY 409 of the first send says ITS sentence, closes the sheet and costs exactly ONE read (APP-RE, RR7)',
      (WidgetTester tester) async {
    for (final String reason in kApiConflictMessages.keys) {
      final _Quotes quotes = _Quotes()..failWith = _conflict(reason);
      await _pump(tester, quotes);
      await _openSheet(tester);
      final int before = quotes.reads;
      await _fillAndSend(tester);
      expect(quotes.filed, 1, reason: '$reason: the door was asked once');
      // BL3: for `apply_i_blocked` the app says S6 (the table's entry) and S7 after it, a space between: the owner's words, written out.
      final String said = reason == 'apply_i_blocked'
          ? 'لا يمكنك تقديم عرض على هذا المشروع لأنك حظرت صاحبه. يمكنك إلغاء الحظر من: حسابي\u00A0←\u00A0الإعدادات\u00A0←\u00A0الحسابات المحظورة.'
          : kApiConflictMessages[reason]!;
      expect(find.text(said), findsOneWidget, reason: '$reason: its sentence is on screen');
      expect(find.byType(QuoteFormSheet), findsNothing, reason: '$reason: the sheet is gone');
      expect(quotes.reads - before, 1, reason: '$reason: ONE read, by the page, after the sheet');
      await tester.pumpWidget(const SizedBox());
      await tester.pump(const Duration(seconds: 5));
    }
  });

  testWidgets('A 404 reads again too; the sentence does not wait for the read', (WidgetTester tester) async {
    final _Quotes quotes = _Quotes()..failWith = const ApiException(404, 'not_found');
    await _pump(tester, quotes);
    await _openSheet(tester);
    final int before = quotes.reads;
    await _fillAndSend(tester);
    expect(find.text(kApiMessages['not_found']!), findsOneWidget);
    expect(find.byType(QuoteFormSheet), findsNothing);
    expect(quotes.reads - before, 1);
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(seconds: 5));
  });

  testWidgets('A 429 keeps the sheet, says the sentence, reads NOTHING, and the send waits kMeterWait before it works again',
      (WidgetTester tester) async {
    final _Quotes quotes = _Quotes()..failWith = const ApiException(429, 'rate_limited');
    await _pump(tester, quotes);
    await _openSheet(tester);
    final int before = quotes.reads;
    await _fillAndSend(tester);
    expect(find.text(kApiMessages['rate_limited']!), findsOneWidget);
    expect(find.byType(QuoteFormSheet), findsOneWidget, reason: 'the sheet stays');
    expect(quotes.reads - before, 0, reason: 'a meter says nothing moved');
    expect(_pressable(tester), isFalse, reason: 'the send waits');
    await tester.pump(kMeterWait - const Duration(seconds: 2));
    expect(_pressable(tester), isFalse);
    await tester.pump(const Duration(seconds: 3));
    expect(_pressable(tester), isTrue, reason: 'pressable again; nothing sent it for the person');
    expect(quotes.filed, 1, reason: 'no automatic retry');
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(seconds: 5));
  });

  testWidgets('A 422 keeps today\'s behaviour: the sentence, the sheet stays, no read, no wait', (WidgetTester tester) async {
    final _Quotes quotes = _Quotes()..failWith = const ApiException(422, 'price_required');
    await _pump(tester, quotes);
    await _openSheet(tester);
    final int before = quotes.reads;
    await _fillAndSend(tester);
    expect(find.byType(QuoteFormSheet), findsOneWidget);
    expect(quotes.reads - before, 0);
    expect(_pressable(tester), isTrue);
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(seconds: 5));
  });

  testWidgets('THE OFFER LANDED AND THE ANSWER NEVER CAME: the page reads first, finds it, says «تم إرسال عرضك» and never the failed line '
      '(L15, APP-FAIL-TIMEOUT)', (WidgetTester tester) async {
    final _Quotes quotes = _Quotes()..landThenSilent = true;
    await _pump(tester, quotes);
    await _openSheet(tester);
    final List<bool> spokenAtRead = <bool>[];
    quotes.onRead = () => spokenAtRead.add(find.text(kApiMessages['network']!).evaluate().isNotEmpty);
    final int before = quotes.reads;
    await _fillAndSend(tester);
    await _frames(tester, 12);
    expect(quotes.filed, 1, reason: 'sent once, not again');
    expect(quotes.reads - before, 1, reason: 'one read: the door\'s own, before it spoke; none again after the sheet (A-F6)');
    expect(spokenAtRead.first, isFalse, reason: 'the first read began before the failed line could be said');
    expect(find.text(kApiMessages['network']!), findsNothing, reason: 'the failed line is never said over an offer that landed');
    expect(find.text('تم إرسال عرضك للعميل'), findsOneWidget, reason: 'the page says it went, as for any send');
    expect(find.byType(QuoteFormSheet), findsNothing);
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(seconds: 5));
  });

  testWidgets('NO ANSWER AND NOTHING WRITTEN: the read shows no offer, so the failed line is said, the sheet stays and nothing is '
      'claimed sent', (WidgetTester tester) async {
    final _Quotes quotes = _Quotes()..failWith = const ApiException(0, 'network');
    await _pump(tester, quotes);
    await _openSheet(tester);
    final List<bool> spokenAtRead = <bool>[];
    quotes.onRead = () => spokenAtRead.add(find.text(kApiMessages['network']!).evaluate().isNotEmpty);
    final int before = quotes.reads;
    await _fillAndSend(tester);
    expect(quotes.reads - before, 1, reason: 'read BEFORE speaking');
    expect(spokenAtRead, <bool>[false]);
    expect(find.text(kApiMessages['network']!), findsOneWidget);
    expect(find.text('تم إرسال عرضك'), findsNothing);
    expect(find.text('تم إرسال عرضك للعميل'), findsNothing);
    expect(find.byType(QuoteFormSheet), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(seconds: 5));
  });

  testWidgets('THE SAME SEND IS NOT OFFERED AGAIN over a state the read did not change; other words make it a new send '
      '(APP-RE-STUCK, a refusal that is a fact of the offer)', (WidgetTester tester) async {
    final _Quotes quotes = _Quotes()..failWith = _conflict('quote_refused');
    await _pump(tester, quotes);
    await _openSheet(tester);
    expect(_keyed('offerStuckLine'), findsNothing, reason: 'CONTROL: not said before anything was refused');
    await _fillAndSend(tester);
    expect(find.byType(QuoteFormSheet), findsNothing);
    // The draft was kept: the same sheet, the same words, over the same state.
    await _openSheet(tester);
    expect(find.text(kStuckLine), findsOneWidget);
    expect(_pressable(tester), isFalse, reason: 'the very send just refused');
    await _typeIn(tester, _hinted(_messageHint), 'كلمات أخرى تمامًا للعميل');
    expect(_keyed('offerStuckLine'), findsNothing);
    expect(_pressable(tester), isTrue, reason: 'another message is another send');
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(seconds: 5));
  });

  testWidgets('A `not_open` REFUSAL IS NOT REMEMBERED at the first send: the project closes, REOPENS, and the kept draft shows its words '
      'again with the send on; the door answers again, with its sentence (A-R2, A-F4)', (WidgetTester tester) async {
    final _Quotes quotes = _Quotes()..failWith = _conflict('not_open');
    final _Contractor cubit = await _pump(tester, quotes);
    await _openSheet(tester);
    await _fillAndSend(tester);
    expect(find.text(kApiConflictMessages['not_open']!), findsOneWidget, reason: 'the refusal says its sentence');
    expect(find.byType(QuoteFormSheet), findsNothing, reason: 'and the sheet closed');
    await tester.pump(const Duration(seconds: 5));
    // The page reads the project and sees it closed: no send door.
    await _pump(tester, quotes, keep: cubit, status: 'closed');
    expect(find.text('تقديم عرض سعر'), findsNothing, reason: 'CONTROL: a closed project has no send door');
    // The customer reopens it, and the page reads it again.
    await _pump(tester, quotes, keep: cubit, status: 'open');
    await _openSheet(tester);
    expect(find.text(_message), findsOneWidget, reason: 'the draft was kept: its words are in the field');
    expect(find.text(kStuckLine), findsNothing, reason: 'the cause cleared with the project: nothing says the draft is stuck');
    expect(_keyed('offerStuckLine'), findsNothing);
    expect(_pressable(tester), isTrue, reason: 'the kept draft can be sent again');
    await tester.tap(find.text('إرسال العرض'));
    await _frames(tester, 8);
    expect(quotes.filed, 2, reason: 'the send went to the door again');
    expect(find.text(kApiConflictMessages['not_open']!), findsOneWidget, reason: 'and the door says its sentence again');
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(seconds: 5));
  });

  // offrw's block batch, BL0 (BL2; the owner approved the words 27 Nov 2026): a blocked contractor's first send is refused `apply_blocked` (the customer blocked
  // him) or `apply_i_blocked` (he blocked the customer). Each says its own sentence (S5, S6), and each is a fact of the PAIR, so an unblock lifts it and the kept
  // draft is sent again: the stuck memory does not hold it. An offer a block ended (`quote_blocked`) is a fact of the offer, closed for good: it stays remembered.
  // BL3: S6 is said with S7 after it (a space between), where he lifts the block, built from the blocked list's path: «حسابي ← الإعدادات ← الحسابات المحظورة».
  for (final ({String reason, String sentence, bool stuck}) c in <({String reason, String sentence, bool stuck})>[
    (reason: 'apply_blocked', sentence: 'لا يمكنك تقديم عرض على هذا المشروع بسبب حظر صاحبه لك. يمكنك التقديم على مشاريع أخرى.', stuck: false),
    (
      reason: 'apply_i_blocked',
      sentence: 'لا يمكنك تقديم عرض على هذا المشروع لأنك حظرت صاحبه. يمكنك إلغاء الحظر من: حسابي\u00A0←\u00A0الإعدادات\u00A0←\u00A0الحسابات المحظورة.',
      stuck: false,
    ),
    (
      reason: 'quote_blocked',
      sentence: 'أُلغي عرضك بسبب حظر العميل لك، فلا يمكن تعديله أو إرسال عرض آخر على هذا المشروع',
      stuck: true,
    ),
  ]) {
    testWidgets('THE BLOCK\'S REFUSAL «${c.reason}» at the first send says its sentence, and the kept draft ${c.stuck ? 'is NOT offered again' : 'CAN be sent again'}',
        (WidgetTester tester) async {
      WidgetController.hitTestWarningShouldBeFatal = true;
      addTearDown(() => WidgetController.hitTestWarningShouldBeFatal = false);
      final _Quotes quotes = _Quotes()..failWith = _conflict(c.reason);
      await _pump(tester, quotes);
      await _openSheet(tester);
      await _fillAndSend(tester);
      expect(find.text(c.sentence), findsOneWidget, reason: 'its sentence, the owner\'s words');
      expect(find.byType(QuoteFormSheet), findsNothing);
      await tester.pump(const Duration(seconds: 5));
      await _openSheet(tester);
      expect(find.text(_message), findsOneWidget, reason: 'the draft was kept');
      expect(find.text(kStuckLine), c.stuck ? findsOneWidget : findsNothing);
      expect(_pressable(tester), !c.stuck, reason: c.stuck ? 'the very send just refused, over an offer closed for good' : 'the pair\'s block can be lifted: the same send is a new send');
      await tester.pumpWidget(const SizedBox());
      await tester.pump(const Duration(seconds: 5));
    });
  }
  // BL3 review, L-2: S6 + S7 is 112 characters and ends in a path of three labels, said in a snack bar as the sheet closes: four seconds read about nine words of it.
  // It stays eight seconds, as BL0's «تراجع» refusal (the long one); every other refusal of the first send keeps the usual four.
  for (final ({String reason, int seconds}) c in <({String reason, int seconds})>[
    (reason: 'apply_i_blocked', seconds: 8),
    (reason: 'apply_blocked', seconds: 4),
    (reason: 'quote_blocked', seconds: 4),
    (reason: 'not_open', seconds: 4),
  ]) {
    testWidgets('THE SNACK BAR of «${c.reason}» at the first send stays ${c.seconds} seconds: still there a second before, gone after',
        (WidgetTester tester) async {
      WidgetController.hitTestWarningShouldBeFatal = true;
      addTearDown(() => WidgetController.hitTestWarningShouldBeFatal = false);
      final _Quotes quotes = _Quotes()..failWith = _conflict(c.reason);
      await _pump(tester, quotes);
      await _openSheet(tester);
      await _fillAndSend(tester);
      final Finder bar = find.byType(SnackBar);
      expect(bar, findsOneWidget, reason: 'the refusal is said in the page\'s snack bar');
      expect(tester.widget<SnackBar>(bar).duration, Duration(seconds: c.seconds), reason: 'the duration the bar asks for');
      // About 0.8 s have passed since it appeared (the send's frames); the bar's own clock starts when it is in.
      await tester.pump(Duration(seconds: c.seconds - 1));
      expect(bar, findsOneWidget, reason: 'a second before ${c.seconds} s it is still on screen');
      await tester.pump(const Duration(seconds: 2));
      await tester.pump(const Duration(seconds: 1));
      expect(bar, findsNothing, reason: 'and after it is gone');
      await tester.pumpWidget(const SizedBox());
      await tester.pump(const Duration(seconds: 5));
    });
  }
}
