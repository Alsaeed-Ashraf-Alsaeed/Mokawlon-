// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The offer sheet's batch A1b (.git/mokawlon-2a/phone/PLAN-offer-form.md §1.4b items 3, 4 and 7, and §14.8): the customer's
// budget beside the price with the verdict the customer will read under the total, the customer's «موعد البدء» over the period,
// and the draft kept on the phone — keyed by the account AND the project, dropped once the offer changed (an edit, a round, a
// decision), after seven days, and at sign-out. Every word is asserted as a literal, never read back from the code.
// Fixtures: backend/etl/fixtures/known-numbers.txt (+966552160052, +966500000001).
import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart' show ApiException;
import 'package:real_state/data/api/api_messages.dart' show kApiConflictMessages, kApiGenericMessage;
import 'package:real_state/data/api/contractor_quotes.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/my_offer.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, resetToGuest, userPhone;
import 'package:real_state/ui/widgets/applications_section.dart';
import 'package:real_state/ui/widgets/quotes/quote_form.dart';
import 'package:real_state/ui/widgets/request/budget_chip.dart';
import 'package:shared_preferences/shared_preferences.dart';

const String _me = '+966552160052';
const String _other = '+966500000001';
const String _p1 = '01a0c1d2-0000-7000-8000-00000000ee03';
const String _p2 = '01a0c1d2-0000-7000-8000-00000000ee04';
const String _message = 'أنفذ العمل خلال شهر بجودة عالية';
const String _messageHint = 'خبرتك، وكيف ستنفذ المشروع، وما يشمله السعر وما لا يشمله';
const String _restored = 'استعدنا مسودة عرضك غير المرسل';

class _Quotes implements ContractorQuotes {
  ServiceApplication? mine;
  int filed = 0;

  /// What the page read of the contractor's own offer (`fetchMyQuote`): the count a refusal that moves the offer is compared by.
  int reads = 0;
  Completer<bool>? gate;

  /// What the server does as it refuses a send: the offer that is on it already, read by the page afterwards.
  void Function()? onRefused;

  /// What the server refuses the send with, when it does.
  ApiException? failWith;
  @override
  Future<ServiceApplication?> fetchMyQuote(AskedService project, {required String contractorPhone}) async {
    reads++;
    return mine;
  }

  @override
  Future<bool> fileQuote(AskedService project, ServiceApplication application) async {
    filed++;
    if (failWith != null) {
      onRefused?.call();
      throw failWith!;
    }
    if (gate == null) return true;
    return gate!.future;
  }

  @override
  Future<QueryPage> fetchMyOffers({required String contractorPhone, bool reset = false, OfferFilter filter = OfferFilter.all, OfferSort sort = OfferSort.latest}) async =>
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

AskedService _row({String id = _p1, num budgetMin = 0, num budgetMax = 0, String? startWindow, Map<String, dynamic>? specs}) =>
    AskedService.fromJson(<String, dynamic>{
      'apiId': id, 'customerPhone': '', 'date': '2026-09-24T10:00:00.000Z', 'serviceDetails': 'ترميم مطبخ',
      'status': 'open', 'isOpen': true, 'services': <String>['سباكة'], 'budgetMin': budgetMin, 'budgetMax': budgetMax,
      if (startWindow != null) 'startWindow': startWindow,
      if (specs != null) 'specs': specs,
    });

/// A filed offer, as D12 maps it; [change] edits the map first.
ServiceApplication _filed([void Function(Map<String, dynamic> m)? change]) {
  final Map<String, dynamic> m = <String, dynamic>{
    'apiId': 'q-1', 'contractorPhone': _me, 'message': _message, 'price': 90000, 'status': 'pending',
    'date': '2026-09-25T10:00:00.000Z', 'negotiation': 'none', 'priceMode': 'total',
    'priceLines': <Map<String, dynamic>>[<String, dynamic>{'label': 'المصنعية', 'amount': 90000}],
    'warranty': 'سنة على السباكة',
  };
  change?.call(m);
  return ServiceApplication.fromJson(m);
}

/// A draft as the phone keeps it, written by hand: the store's shape, and nothing read back from it. [base] is the old shape's
/// (a draft begun over a sent offer, from before an offer was sent once): the store no longer writes one.
String _stored({String? base, num total = 150000, DateTime? savedAt}) => jsonEncode(<String, dynamic>{
      'savedAt': (savedAt ?? DateTime.now()).toUtc().toIso8601String(),
      if (base != null) 'base': base,
      'values': <String, dynamic>{
        'message': _message,
        'total': total,
        'mode': 'total',
        'lines': <Map<String, dynamic>>[
          <String, dynamic>{'label': 'المصنعية', 'amount': 90000},
          <String, dynamic>{'label': 'المواد', 'amount': 0},
        ],
        'startsOn': '',
        'endsOn': '',
        'stages': <dynamic>[],
        'warranty': 'سنتان على العزل',
      },
    });

Future<void> _frames(WidgetTester tester, [int n = 8]) async {
  for (int i = 0; i < n; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Future<void> _pump(WidgetTester tester, AskedService row, _Quotes quotes, {double width = 1080, double scale = 1}) async {
  tester.view.physicalSize = Size(width, 2400);
  tester.view.devicePixelRatio = 2.625;
  tester.platformDispatcher.textScaleFactorTestValue = scale;
  addTearDown(tester.view.reset);
  addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
  // A fresh page each time: the same tree pumped again keeps the section's state, and with it the offer it read first.
  await tester.pumpWidget(const SizedBox());
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: BlocProvider<UsersCubit>.value(
          value: _Contractor(quotes),
          child: BlocProvider<ChatCubit>(
            create: (_) => ChatCubit(),
            child: Scaffold(body: SingleChildScrollView(child: ApplicationsSection(askedService: row))),
          ),
        ),
      ),
    ),
  ));
  await _frames(tester, 4);
}

/// Taps the section's door («تقديم عرض سعر»: the first send's, the only one: an offer is sent once) and lets the sheet rise.
Future<void> _openSheet(WidgetTester tester) async {
  final Finder door = find.text('تقديم عرض سعر');
  await tester.scrollUntilVisible(door, 200);
  await tester.tap(door);
  await _frames(tester);
  expect(find.byType(QuoteFormSheet), findsOneWidget, reason: 'the sheet rose');
}

/// The app's own Arabic font in place of the test font, which draws every glyph a full square: a claim about what fits on a
/// line is measured in letters a phone draws (as negotiation_screens_test.dart and complaints_intake_api_test.dart do).
Future<void> _arabicFace() async {
  final ByteData font = ByteData.sublistView(File('assets/fonts/font.ttf').readAsBytesSync());
  for (final String family in <String>['font', 'Roboto']) {
    await (FontLoader(family)..addFont(Future<ByteData>.value(font))).load();
  }
}

Finder _inSheet(Finder f) => find.descendant(of: find.byType(QuoteFormSheet), matching: f);
Finder _keyed(String key) => find.byKey(ValueKey<String>(key));
Finder _hinted(String hint) => find.byWidgetPredicate((Widget w) => w is TextField && w.decoration?.hintText == hint);
String _textOf(WidgetTester tester, Finder f) => tester.widget<TextField>(f).controller!.text;

Future<void> _typeIn(WidgetTester tester, Finder f, String text) async {
  await tester.ensureVisible(f);
  await tester.enterText(f, text);
  await tester.pump();
}

/// The sheet's ✕, and its closing frames.
Future<void> _close(WidgetTester tester) async {
  await tester.tap(_inSheet(find.byTooltip('إغلاق')));
  await _frames(tester);
  expect(find.byType(QuoteFormSheet), findsNothing, reason: 'the sheet closed');
}

/// The draft kept for [project] by [account], as stored; null where none is.
Future<Map<String, dynamic>?> _kept(String account, String project) async {
  final String? raw = (await SharedPreferences.getInstance()).getString('quoteDraft|$account|$project');
  return raw == null ? null : jsonDecode(raw) as Map<String, dynamic>;
}

Future<Set<String>> _draftKeys() async =>
    (await SharedPreferences.getInstance()).getKeys().where((String k) => k.startsWith('quoteDraft|')).toSet();

String _verdictText(WidgetTester tester) => tester
    .widgetList<Text>(find.descendant(of: _keyed('quote-budget-verdict'), matching: find.byType(Text)))
    .map((Text t) => t.data ?? '')
    .join();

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

  group('THE CUSTOMER\'S BUDGET in the sheet (§1.4b item 3)', () {
    testWidgets('beside «السعر الإجمالي», on its line, in the project page\'s words; nothing where the customer stated none',
        (WidgetTester tester) async {
      await _arabicFace();
      await _pump(tester, _row(budgetMin: 20000, budgetMax: 40000), _Quotes());
      await _openSheet(tester);
      final Finder budget = _inSheet(_keyed('quote-budget'));
      expect(tester.widget<Text>(budget).data, 'ميزانية العميل: من 20,000 إلى 40,000 ريال');
      final Rect label = tester.getRect(_inSheet(find.text('السعر الإجمالي')));
      final Rect line = tester.getRect(budget);
      expect((line.center.dy - label.center.dy).abs(), lessThan(4), reason: 'beside the label, on its line');
      expect(line.right, lessThan(label.left), reason: 'at the line\'s end: the left, in Arabic');
      expect(tester.getRect(budget).bottom, lessThan(tester.getRect(_inSheet(_keyed('quote-total'))).top));
      await _close(tester);

      await _pump(tester, _row(), _Quotes());
      await _openSheet(tester);
      expect(_inSheet(_keyed('quote-budget')), findsNothing);
      expect(_inSheet(find.textContaining('ميزانية العميل')), findsNothing);
      expect(_inSheet(find.text('السعر الإجمالي')), findsOneWidget);
    });

    testWidgets('UNDER THE TOTAL, the verdict the customer will read, as it is typed: within, over by how much, under; none '
        'without a price; «سعر بالبنود» judged on its lines\' sum', (WidgetTester tester) async {
      await _pump(tester, _row(budgetMin: 20000, budgetMax: 40000), _Quotes());
      await _openSheet(tester);
      expect(_inSheet(_keyed('quote-budget-verdict')), findsNothing, reason: 'no price yet');
      final Map<String, String> said = <String, String>{};
      for (final String typed in <String>['30000', '40000', '45000', '10000']) {
        await _typeIn(tester, _keyed('quote-total'), typed);
        said[typed] = _verdictText(tester);
      }
      expect(said, <String, String>{
        '30000': 'ضمن الميزانية',
        '40000': 'ضمن الميزانية',
        '45000': 'أعلى من الميزانية بـ 5,000 ريال',
        '10000': 'أقل من الميزانية المحددة',
      });
      final Rect total = tester.getRect(_keyed('quote-total'));
      final Rect verdict = tester.getRect(_keyed('quote-budget-verdict'));
      expect(verdict.top, greaterThanOrEqualTo(total.bottom), reason: 'under the total');
      expect(verdict.bottom, lessThan(tester.getRect(_inSheet(find.text('تفصيل السعر (اختياري)'))).top));
      await _typeIn(tester, _keyed('quote-total'), '');
      expect(_inSheet(_keyed('quote-budget-verdict')), findsNothing, reason: 'the price after the visit has no verdict');

      await tester.ensureVisible(_inSheet(find.text('سعر بالبنود')));
      await tester.tap(_inSheet(find.text('سعر بالبنود')));
      await tester.pump();
      expect(_keyed('quote-parts-total'), findsOneWidget, reason: '«سعر بالبنود» chosen');
      await _typeIn(tester, _keyed('quote-line-amount-0'), '25000');
      await _typeIn(tester, _keyed('quote-line-amount-1'), '20000');
      expect(_verdictText(tester), 'أعلى من الميزانية بـ 5,000 ريال', reason: 'the lines\' sum, 45,000, is the price sent');
    });

    testWidgets('THE SAME WORDS AS THE CUSTOMER\'S CARD: the offer at that price reads the same verdict on the customer\'s side',
        (WidgetTester tester) async {
      final AskedService project = _row(budgetMin: 20000, budgetMax: 40000);
      final Map<num, String> card = <num, String>{};
      for (final num price in <num>[30000, 45000, 10000]) {
        await tester.pumpWidget(ScreenUtilInit(
          designSize: const Size(400, 800),
          builder: (BuildContext context, Widget? _) => MaterialApp(
            home: Scaffold(body: BudgetVerdict(askedService: project, application: _filed((Map<String, dynamic> m) => m['price'] = price))),
          ),
        ));
        card[price] = tester.widgetList<Text>(find.byType(Text)).map((Text t) => t.data ?? '').join();
      }
      expect(card, <num, String>{
        30000: 'ضمن الميزانية',
        45000: 'أعلى من الميزانية بـ 5,000 ريال',
        10000: 'أقل من الميزانية المحددة',
      });
    });

    testWidgets('THE VERDICT\'S PILL breaks between its words where its row is narrower than they are, and runs past nothing '
        '(the card\'s and the sheet\'s, at twice the text)', (WidgetTester tester) async {
      await _arabicFace();
      tester.platformDispatcher.textScaleFactorTestValue = 2;
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          home: Directionality(
            textDirection: TextDirection.rtl,
            child: Scaffold(
              body: Align(
                alignment: Alignment.topRight,
                child: SizedBox(
                  width: 160,
                  child: Align(
                    alignment: AlignmentDirectional.centerStart,
                    child: BudgetVerdictPill(verdict: budgetVerdictOf(_row(budgetMax: 40000), 999999999)!),
                  ),
                ),
              ),
            ),
          ),
        ),
      ));
      expect(tester.takeException(), isNull, reason: 'nothing runs past the row');
      final Finder words = find.text('أعلى من الميزانية بـ 999,959,999 ريال');
      expect(words, findsOneWidget);
      expect(tester.getRect(find.byType(BudgetVerdictPill)).width, lessThanOrEqualTo(160));
      expect(tester.getSize(words).height, greaterThan(tester.getSize(find.byType(Icon)).height * 1.5),
          reason: 'on more than one line');
    });

    test('the verdict\'s rules, bound by bound: a range, a floor alone, a ceiling alone, none, and no price', () {
      String? said(AskedService s, num price) => budgetVerdictOf(s, price)?.label;
      final AskedService range = _row(budgetMin: 20000, budgetMax: 40000);
      expect(<String?>[said(range, 20000), said(range, 19999), said(range, 40001), said(range, 0)],
          <String?>['ضمن الميزانية', 'أقل من الميزانية المحددة', 'أعلى من الميزانية بـ 1 ريال', null]);
      final AskedService floor = _row(budgetMin: 30000);
      expect(<String?>[said(floor, 29000), said(floor, 900000)], <String?>['أقل من الميزانية المحددة', 'ضمن الميزانية']);
      final AskedService ceiling = _row(budgetMax: 40000);
      expect(<String?>[said(ceiling, 50000), said(ceiling, 10)], <String?>['أعلى من الميزانية بـ 10,000 ريال', 'ضمن الميزانية']);
      expect(said(_row(), 50000), isNull, reason: 'no budget stated');
    });

    testWidgets('A NARROW PHONE AT TWICE THE TEXT: the budget goes under the label and the verdict breaks between its words; '
        'nothing runs past the sheet', (WidgetTester tester) async {
      await _arabicFace();
      await _pump(tester, _row(budgetMin: 120000, budgetMax: 340000), _Quotes(), width: 840, scale: 2);
      await _openSheet(tester);
      await _typeIn(tester, _keyed('quote-total'), '99999999');
      expect(tester.takeException(), isNull);
      final Rect sheet = tester.getRect(find.byType(QuoteFormSheet));
      for (final String key in <String>['quote-budget', 'quote-budget-verdict']) {
        final Rect r = tester.getRect(_inSheet(_keyed(key)));
        expect(r.left, greaterThanOrEqualTo(sheet.left), reason: key);
        expect(r.right, lessThanOrEqualTo(sheet.right), reason: key);
      }
      expect(tester.getRect(_inSheet(_keyed('quote-budget'))).top,
          greaterThanOrEqualTo(tester.getRect(_inSheet(find.text('السعر الإجمالي'))).bottom - 1),
          reason: 'under the label where the two do not fit on one line');
      expect(_verdictText(tester), 'أعلى من الميزانية بـ 99,659,999 ريال');
    });
  });

  group('THE CUSTOMER\'S «موعد البدء» over the period (§1.4b item 4)', () {
    testWidgets('the board row\'s, else the project\'s own answer; none for «غير محدد» or none; inside «مدة التنفيذ», over the '
        'two days', (WidgetTester tester) async {
      final Map<String, String?> said = <String, String?>{};
      final Map<String, AskedService> rows = <String, AskedService>{
        'board': _row(startWindow: 'خلال أسبوع'),
        'specs': _row(specs: <String, dynamic>{'startWindow': 'خلال شهر'}),
        'undecided': _row(startWindow: 'غير محدد'),
        'none': _row(),
      };
      for (final MapEntry<String, AskedService> e in rows.entries) {
        await _pump(tester, e.value, _Quotes());
        await _openSheet(tester);
        final Finder line = _inSheet(_keyed('quote-start-window'));
        said[e.key] = line.evaluate().isEmpty ? null : tester.widget<Text>(line).data;
        if (e.key == 'board') {
          final Rect title = tester.getRect(_inSheet(find.text('مدة التنفيذ')));
          expect(tester.getRect(line).top, greaterThanOrEqualTo(title.bottom), reason: 'in the period\'s section');
          expect(tester.getRect(line).bottom, lessThanOrEqualTo(tester.getRect(_keyed('quote-starts-on')).top),
              reason: 'read before the days are picked');
        }
        await _close(tester);
      }
      expect(said, <String, String?>{
        'board': 'موعد البدء الذي طلبه العميل: خلال أسبوع',
        'specs': 'موعد البدء الذي طلبه العميل: خلال شهر',
        'undecided': null,
        'none': null,
      });
    });
  });

  group('THE DRAFT kept on the phone (§1.4b item 7, §14.8)', () {
    testWidgets('A SWIPE DOWN KEEPS WHAT WAS TYPED, at once, and the sheet opens on it again, saying so', (WidgetTester tester) async {
      await _pump(tester, _row(), _Quotes());
      await _openSheet(tester);
      expect(_inSheet(find.text(_restored)), findsNothing, reason: 'nothing kept yet');
      await _typeIn(tester, _hinted(_messageHint), _message);
      await _typeIn(tester, _keyed('quote-total'), '150000');
      await _typeIn(tester, _keyed('quote-warranty'), 'سنتان على العزل');
      // No wait for the moment after the last change: the swipe keeps it.
      await tester.fling(_inSheet(find.text('تقديم عرض سعر')), const Offset(0, 900), 3000);
      await _frames(tester);
      expect(find.byType(QuoteFormSheet), findsNothing, reason: 'swiped away');
      final Map<String, dynamic>? kept = await _kept(_me, _p1);
      expect(kept, isNotNull);
      expect(kept!.containsKey('base'), isFalse, reason: 'a draft is begun before any offer was filed: nothing to be begun over');
      expect(<Object?>[kept['values']['message'], kept['values']['total'], kept['values']['warranty']],
          <Object?>[_message, 150000, 'سنتان على العزل']);

      await _openSheet(tester);
      expect(_inSheet(find.text(_restored)), findsOneWidget);
      expect(_inSheet(find.text('تجاهل')), findsOneWidget);
      expect(<String>[_textOf(tester, _hinted(_messageHint)), _textOf(tester, _keyed('quote-total')), _textOf(tester, _keyed('quote-warranty'))],
          <String>[_message, '150,000', 'سنتان على العزل']);
    });

    testWidgets('KEPT A MOMENT AFTER THE LAST CHANGE, and at once when the app leaves the screen (a call, the app switcher)',
        (WidgetTester tester) async {
      await _pump(tester, _row(), _Quotes());
      await _openSheet(tester);
      await _typeIn(tester, _keyed('quote-total'), '150000');
      await tester.pump(const Duration(milliseconds: 300));
      expect(await _kept(_me, _p1), isNull, reason: 'not on every keystroke');
      await tester.pump(const Duration(milliseconds: 400));
      expect((await _kept(_me, _p1))?['values']['total'], 150000);

      await _typeIn(tester, _keyed('quote-total'), '160000');
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
      await tester.pump();
      expect((await _kept(_me, _p1))?['values']['total'], 160000, reason: 'kept as the app goes, with no moment to wait');
      for (final AppLifecycleState s in <AppLifecycleState>[AppLifecycleState.hidden, AppLifecycleState.paused,
          AppLifecycleState.hidden, AppLifecycleState.inactive, AppLifecycleState.resumed]) {
        tester.binding.handleAppLifecycleStateChanged(s);
        await tester.pump();
      }
      expect(find.byType(QuoteFormSheet), findsOneWidget, reason: 'back on the sheet as it was');
      expect(_textOf(tester, _keyed('quote-total')), '160,000');
    });

    testWidgets('NOTHING IS KEPT of a sheet left as it opened, or typed back to it', (WidgetTester tester) async {
      await _pump(tester, _row(), _Quotes());
      await _openSheet(tester);
      await _close(tester);
      expect(await _draftKeys(), isEmpty, reason: 'opened and closed');

      await _openSheet(tester);
      await _typeIn(tester, _keyed('quote-total'), '5');
      await _frames(tester);
      expect(await _kept(_me, _p1), isNotNull, reason: 'the control: a change is kept');
      await _typeIn(tester, _keyed('quote-total'), '');
      await _close(tester);
      expect(await _draftKeys(), isEmpty, reason: 'typed back to what it opened on');
    });

    testWidgets('A SENT OFFER KEEPS NO DRAFT: the next sheet opens on the offer, not on what was typed', (WidgetTester tester) async {
      final _Quotes quotes = _Quotes();
      await _pump(tester, _row(), quotes);
      await _openSheet(tester);
      await _typeIn(tester, _hinted(_messageHint), _message);
      await _typeIn(tester, _keyed('quote-total'), '150000');
      await _frames(tester);
      expect(await _kept(_me, _p1), isNotNull, reason: 'kept while typed');
      await tester.tap(find.text('إرسال العرض'));
      await tester.pump(kQuoteSentHold);
      await _frames(tester);
      expect(quotes.filed, 1);
      expect(find.byType(QuoteFormSheet), findsNothing, reason: 'closed after the ✓');
      expect(await _draftKeys(), isEmpty, reason: 'neither the send nor the closing sheet wrote it back');
      await _openSheet(tester);
      expect(_inSheet(find.text(_restored)), findsNothing);
      expect(_textOf(tester, _keyed('quote-total')), '');
    });

    testWidgets('A SEND THAT FAILS KEEPS EVERY FIELD, typed the moment before the tap included', (WidgetTester tester) async {
      final _Quotes quotes = _Quotes()..gate = Completer<bool>();
      await _pump(tester, _row(), quotes);
      await _openSheet(tester);
      await _typeIn(tester, _hinted(_messageHint), _message);
      await _typeIn(tester, _keyed('quote-total'), '150000');
      await tester.tap(find.text('إرسال العرض'));
      await tester.pump();
      expect((await _kept(_me, _p1))?['values']['total'], 150000,
          reason: 'kept as it goes, with no moment after the last change to wait for');
      await tester.pump(const Duration(milliseconds: 100));
      quotes.gate!.completeError(Exception('network'));
      await _frames(tester, 6);
      expect(find.text('تعذر إرسال عرضك، حاول مرة أخرى'), findsOneWidget);
      expect((await _kept(_me, _p1))?['values']['total'], 150000);
      await _close(tester);
      expect((await _kept(_me, _p1))?['values']['message'], _message);
    });

    testWidgets('KEYED BY THE ACCOUNT AND THE PROJECT: another account\'s draft, and this account\'s on another project, are '
        'not opened, and stay theirs', (WidgetTester tester) async {
      SharedPreferences.setMockInitialValues(<String, Object>{
        'quoteDraft|$_other|$_p1': _stored(total: 111000),
        'quoteDraft|$_me|$_p2': _stored(total: 222000),
      });
      await _pump(tester, _row(), _Quotes());
      await _openSheet(tester);
      expect(_inSheet(find.text(_restored)), findsNothing);
      expect(_textOf(tester, _keyed('quote-total')), '');
      await _close(tester);
      expect(await _draftKeys(), <String>{'quoteDraft|$_other|$_p1', 'quoteDraft|$_me|$_p2'});

      // The control: this account's own draft on this project opens.
      await _pump(tester, _row(id: _p2), _Quotes());
      await _openSheet(tester);
      expect(_inSheet(find.text(_restored)), findsOneWidget);
      expect(_textOf(tester, _keyed('quote-total')), '222,000');
    });

    testWidgets('NOBODY SIGNED IN keeps and opens nothing', (WidgetTester tester) async {
      userPhone = null;
      final String nobodys = _stored();
      SharedPreferences.setMockInitialValues(<String, Object>{'quoteDraft||$_p1': nobodys});
      await _pump(tester, _row(), _Quotes());
      await _openSheet(tester);
      expect(_inSheet(find.text(_restored)), findsNothing);
      await _typeIn(tester, _keyed('quote-total'), '170000');
      await _frames(tester);
      await _close(tester);
      expect(await _draftKeys(), <String>{'quoteDraft||$_p1'});
      expect((await SharedPreferences.getInstance()).getString('quoteDraft||$_p1'), nobodys, reason: 'read by nobody, written by nobody');
    });

    testWidgets('A DRAFT BEGUN OVER A SENT OFFER (an edit\'s, from before an offer was sent once) is nobody\'s to open: it is forgotten '
        'when a sheet opens', (WidgetTester tester) async {
      SharedPreferences.setMockInitialValues(<String, Object>{'quoteDraft|$_me|$_p1': _stored(base: '["q-1","2026-09-25"]')});
      await _pump(tester, _row(), _Quotes());
      await _openSheet(tester);
      expect(_inSheet(find.text(_restored)), findsNothing);
      expect(_textOf(tester, _keyed('quote-total')), '');
      expect(await _draftKeys(), isEmpty, reason: 'an orphan is dropped, not left on the phone for a week');
      // The control: the same draft with no base opens.
      await _close(tester);
      SharedPreferences.setMockInitialValues(<String, Object>{'quoteDraft|$_me|$_p1': _stored()});
      await _pump(tester, _row(), _Quotes());
      await _openSheet(tester);
      expect(_inSheet(find.text(_restored)), findsOneWidget);
    });

    // An offer is sent once (the owner, 23 Nov 2026): a draft of the first send over a project the page READS an offer on is an
    // orphan, and the read is what forgets it — not the opening of a sheet, which an offer never has.
    testWidgets('THE PAGE\'S READ FORGETS A DRAFT OVER AN OFFER: with no sheet opened the stored draft is gone, and no other project\'s '
        'or account\'s is touched; a read that finds none leaves it', (WidgetTester tester) async {
      Map<String, Object> drafts() => <String, Object>{
            'quoteDraft|$_me|$_p1': _stored(total: 111000),
            'quoteDraft|$_me|$_p2': _stored(total: 222000),
            'quoteDraft|$_other|$_p1': _stored(total: 333000),
          };
      // The control: the read finds no offer, and the draft stays.
      SharedPreferences.setMockInitialValues(drafts());
      await _pump(tester, _row(), _Quotes());
      await _frames(tester);
      expect(find.byType(QuoteFormSheet), findsNothing, reason: 'no sheet was opened in this test');
      expect(await _draftKeys(), <String>{'quoteDraft|$_me|$_p1', 'quoteDraft|$_me|$_p2', 'quoteDraft|$_other|$_p1'},
          reason: 'CONTROL: a read that finds no offer forgets nothing');

      // The read finds an offer: this account\'s draft of THIS project goes.
      SharedPreferences.setMockInitialValues(drafts());
      await _pump(tester, _row(), _Quotes()..mine = _filed());
      await _frames(tester);
      expect(find.byType(QuoteFormSheet), findsNothing, reason: 'no sheet was opened in this test');
      expect(await _draftKeys(), <String>{'quoteDraft|$_me|$_p2', 'quoteDraft|$_other|$_p1'});

      // And it is gone, not hidden: were the offer not there to be read, the sheet would open on nothing.
      await _pump(tester, _row(), _Quotes());
      await _openSheet(tester);
      expect(_inSheet(find.text(_restored)), findsNothing);
      expect(_textOf(tester, _keyed('quote-total')), '');
    });

    testWidgets('«أرسلت عرضك من قبل» (`quote_sent_once`, B3\'s refusal) FORGETS THE DRAFT, and the sheet, closed by the refusal, '
        'keeps nothing back: the offer is on the server', (WidgetTester tester) async {
      final _Quotes quotes = _Quotes()
        ..failWith = const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'quote_sent_once'});
      await _pump(tester, _row(), quotes);
      await _openSheet(tester);
      await _typeIn(tester, _hinted(_messageHint), _message);
      await _typeIn(tester, _keyed('quote-total'), '150000');
      await _frames(tester);
      expect(await _kept(_me, _p1), isNotNull, reason: 'CONTROL: kept while typed');
      final int readsBefore = quotes.reads;
      await tester.tap(find.text('إرسال العرض'));
      await _frames(tester, 8);
      expect(quotes.filed, 1);
      expect(find.byType(QuoteFormSheet), findsNothing, reason: 'a 409 closes the sheet: the offer is not what the page showed');
      expect(find.text(kApiConflictMessages['quote_sent_once']!), findsOneWidget, reason: 'the refusal is said in its own sentence (0515)');
      expect(find.text(kApiGenericMessage), findsNothing, reason: 'and not as the generic line it was before the server had this reason');
      expect(await _draftKeys(), isEmpty, reason: 'the offer exists: no draft of it, and the closing sheet hands over none to keep');
      expect(quotes.reads, readsBefore + 1, reason: 'the page reads ONCE after the refusal (the server holds an offer it did not know)');
    });

    testWidgets('«أرسلت عرضك من قبل» reads the page, and the page then shows the offer: the first-send door is gone, and no draft came back',
        (WidgetTester tester) async {
      final _Quotes quotes = _Quotes()
        ..failWith = const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'quote_sent_once'});
      await _pump(tester, _row(), quotes);
      await _openSheet(tester);
      await _typeIn(tester, _hinted(_messageHint), _message);
      await _typeIn(tester, _keyed('quote-total'), '150000');
      await _frames(tester);
      // THE SERVER already holds the contractor's offer (sent from another phone) as it refuses this one.
      quotes.onRefused = () => quotes.mine = _filed();
      await tester.tap(find.text('إرسال العرض'));
      await _frames(tester, 8);
      expect(quotes.filed, 1);
      expect(find.text('تقديم عرض سعر'), findsNothing, reason: 'the page read the offer: there is no first send to offer over it');
      expect(find.text(kApiConflictMessages['quote_sent_once']!), findsOneWidget);
      expect(await _draftKeys(), isEmpty, reason: 'no draft of an offer that exists');
    });

    testWidgets('ANOTHER REFUSAL KEEPS THE DRAFT, as it did: only a refusal that says the offer exists forgets it, and the sheet a '
        '409 closes hands its words over to be kept', (WidgetTester tester) async {
      final _Quotes quotes = _Quotes()..failWith = const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'not_open'});
      await _pump(tester, _row(), quotes);
      await _openSheet(tester);
      await _typeIn(tester, _hinted(_messageHint), _message);
      await _typeIn(tester, _keyed('quote-total'), '150000');
      await tester.tap(find.text('إرسال العرض'));
      await _frames(tester, 8);
      expect(quotes.filed, 1);
      expect(find.byType(QuoteFormSheet), findsNothing, reason: 'closed by the refusal');
      expect(find.text(kApiConflictMessages['not_open']!), findsOneWidget);
      expect((await _kept(_me, _p1))?['values']['total'], 150000);
      expect((await _kept(_me, _p1))?['values']['message'], _message);
    });

    testWidgets('«تجاهل» goes back to the offer as it is, and keeps no draft', (WidgetTester tester) async {
      SharedPreferences.setMockInitialValues(<String, Object>{'quoteDraft|$_me|$_p1': _stored()});
      await _pump(tester, _row(), _Quotes());
      await _openSheet(tester);
      expect(<String>[_textOf(tester, _keyed('quote-total')), _textOf(tester, _keyed('quote-line-amount-0'))], <String>['150,000', '90,000']);
      await tester.tap(_inSheet(find.text('تجاهل')));
      await _frames(tester, 3);
      expect(_inSheet(find.text(_restored)), findsNothing);
      expect(<String>[
        _textOf(tester, _keyed('quote-total')),
        _textOf(tester, _keyed('quote-line-label-0')),
        _textOf(tester, _keyed('quote-line-amount-0')),
        _textOf(tester, _keyed('quote-warranty')),
      ], <String>['', 'المصنعية', '', '']);
      expect(await _draftKeys(), isEmpty);
      await _close(tester);
      expect(await _draftKeys(), isEmpty, reason: 'the closing sheet, as it opened, keeps none');
    });

    testWidgets('KEPT SEVEN DAYS, as the app\'s other drafts: an older one is not opened, and the old and the broken of every '
        'project go when a sheet opens', (WidgetTester tester) async {
      final DateTime now = DateTime.now();
      SharedPreferences.setMockInitialValues(<String, Object>{
        'quoteDraft|$_me|$_p1': _stored(savedAt: now.subtract(const Duration(days: 8))),
        'quoteDraft|$_me|$_p2': _stored(savedAt: now.subtract(const Duration(days: 8))),
        'quoteDraft|$_other|$_p2': _stored(savedAt: now.subtract(const Duration(days: 6))),
        'quoteDraft|$_me|broken': 'not a draft',
        'requestFormDraft|$_me': '{}',
      });
      await _pump(tester, _row(), _Quotes());
      await _openSheet(tester);
      expect(_inSheet(find.text(_restored)), findsNothing);
      expect(await _draftKeys(), <String>{'quoteDraft|$_other|$_p2'});
      expect((await SharedPreferences.getInstance()).getString('requestFormDraft|$_me'), '{}', reason: 'another form\'s');
      await _close(tester);

      // The control: six days old opens.
      SharedPreferences.setMockInitialValues(<String, Object>{
        'quoteDraft|$_me|$_p1': _stored(savedAt: now.subtract(const Duration(days: 6))),
      });
      await _pump(tester, _row(), _Quotes());
      await _openSheet(tester);
      expect(_inSheet(find.text(_restored)), findsOneWidget);
    });

    testWidgets('SIGN-OUT forgets every offer draft on the phone, whoever\'s, and nothing else', (WidgetTester tester) async {
      SharedPreferences.setMockInitialValues(<String, Object>{
        'quoteDraft|$_me|$_p1': _stored(),
        'quoteDraft|$_other|$_p2': _stored(),
        'requestFormDraft|$_me': '{}',
      });
      await resetToGuest();
      expect(await _draftKeys(), isEmpty);
      expect((await SharedPreferences.getInstance()).getString('requestFormDraft|$_me'), '{}');
      expect(userPhone, isNull, reason: 'the sign-out ran');
    });
  });

  group('the draft\'s two halves', () {
    test('THE SHEET\'S VALUES go to the phone and come back field for field: an unnamed milestone stays unnamed, an amount past '
        'the bounds is kept for «إرسال العرض» to name; any other shape reads as no draft', () {
      final QuoteSheetValues v = QuoteSheetValues(
        message: _message,
        total: 150000,
        mode: QuotePriceMode.parts,
        lines: const <QuotePriceLine>[
          QuotePriceLine(label: 'المصنعية', amount: 0),
          QuotePriceLine(label: '', amount: 120000000),
        ],
        startsOn: '2026-12-01',
        endsOn: '2026-12-31',
        stages: <ProposedStage>[
          ProposedStage(id: 'p1', title: ''),
          ProposedStage(id: 'p2', title: 'التشطيب', amount: 150000, endsOn: '2026-12-31'),
        ],
        warranty: 'سنتان على العزل',
      );
      final QuoteSheetValues? back = QuoteSheetValues.fromJson(jsonDecode(jsonEncode(v.toJson())));
      expect(back, isNotNull);
      expect(jsonEncode(back!.toJson()), jsonEncode(v.toJson()));
      expect(<Object>[back.stages.first.title, back.lines[1].amount, back.mode], <Object>['', 120000000, QuotePriceMode.parts]);

      final Map<String, Object?> good = jsonDecode(jsonEncode(v.toJson())) as Map<String, Object?>;
      final Map<String, Object? Function(Map<String, Object?>)> broken = <String, Object? Function(Map<String, Object?>)>{
        'no warranty': (Map<String, Object?> m) => m..remove('warranty'),
        'a mode not known': (Map<String, Object?> m) => m..['mode'] = 'vat',
        'a day that is not one': (Map<String, Object?> m) => m..['startsOn'] = '2026-02-30',
        'lines not a list': (Map<String, Object?> m) => m..['lines'] = 'المصنعية',
        'a milestone with no id': (Map<String, Object?> m) => m..['stages'] = <Object?>[<String, Object?>{'title': 'x', 'amount': 1, 'durationDays': 0, 'note': '', 'endsOn': ''}],
        'a negative amount': (Map<String, Object?> m) => m..['total'] = -1,
        'an amount in words': (Map<String, Object?> m) => m..['total'] = '150000',
      };
      final Map<String, bool> read = <String, bool>{
        for (final MapEntry<String, Object? Function(Map<String, Object?>)> e in broken.entries)
          e.key: QuoteSheetValues.fromJson(e.value(Map<String, Object?>.of(good))) != null,
      };
      expect(read, <String, bool>{for (final String k in broken.keys) k: false});
      expect(QuoteSheetValues.fromJson('not a map'), isNull);
    });
  });
}
