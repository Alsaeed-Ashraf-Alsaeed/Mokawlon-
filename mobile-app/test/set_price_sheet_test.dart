// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «حدد السعر» (offrw B2, push 4a; plan §3.3 A6, §6.5d, §13.1 B2+B5 items 10-12; B4a's door, B4A-SITE-HALF.md §0 item 5 and §1.1):
// the sheet an offer sent with its price or its period blank is given them with, after the site visit. APP-PS (what is editable and
// what is only drawn, what is sent), APP-LOCK (the project closed, taken down, a block), APP-NAFATH, APP-DT-RIYADH-TODAY,
// APP-LEGACY-DURATION, and the door's refusals and its silence (APP-RE, APP-RE-STUCK, APP-FAIL-TIMEOUT).

import 'dart:io' show File;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart' show RenderEditable;
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart' show ApiException;
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/api/contractor_quotes.dart';
import 'package:real_state/data/api/offer_edits.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/quote_failure.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/my_offer.dart';
import 'package:real_state/data/models/offer_change_model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/data/nafath/nafath_gate.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/widgets/applications_section.dart';
import 'package:real_state/ui/widgets/quotes/offer_actions_lock.dart';
import 'package:real_state/ui/widgets/quotes/offer_door_run.dart';
import 'package:real_state/ui/widgets/quotes/quote_form.dart';
import 'package:real_state/ui/widgets/quotes/quote_terms.dart';
import 'package:real_state/ui/widgets/quotes/set_price.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160052';
const String _p1 = '01a0c1d2-0000-7000-8000-00000000ee03';

/// A day the whole file stands on, so the dates picked are the same on any day the tests run.
final DateTime _phoneNow = DateTime.utc(2026, 11, 1, 9, 0);

class _Gate implements NafathGateSource {
  _Gate(this.on);
  final bool on;
  @override
  Future<Map<String, dynamic>?> read() async => <String, dynamic>{'requiredForPublishers': on};
}

class _Quotes implements ContractorQuotes {
  ServiceApplication? mine;

  /// What the page read: `fetchMyQuote`.
  int reads = 0;

  @override
  Future<ServiceApplication?> fetchMyQuote(AskedService project, {required String contractorPhone}) async {
    reads++;
    return mine;
  }

  @override
  Future<bool> fileQuote(AskedService project, ServiceApplication application) async => true;
  @override
  Future<QueryPage> fetchMyOffers(
          {required String contractorPhone, bool reset = false, OfferFilter filter = OfferFilter.all, OfferSort sort = OfferSort.latest}) async =>
      QueryPage.end;
  @override
  Future<void> withdrawOffer(MyOffer offer) async {}
}

/// The three doors of 0513, «حدد السعر» recorded.
class _Edits implements OfferEdits {
  final List<OfferPriceDraft> sent = <OfferPriceDraft>[];
  ApiException? failWith;

  /// What the server does as it takes the write (the offer changes under the page).
  void Function(OfferPriceDraft draft)? onLand;

  /// The write lands, and then no answer comes.
  bool landThenSilent = false;

  @override
  Future<List<OfferChange>> setPrice(AskedService project, OfferPriceDraft draft) async {
    if (failWith != null) throw failWith!;
    sent.add(draft);
    onLand?.call(draft);
    if (landThenSilent) throw const ApiException(0, 'network');
    return <OfferChange>[
      const OfferChange(ordinal: 1, kind: OfferChangeKind.priced, at: '2026-11-24T10:00:00.000Z', changed: <String>['price']),
    ];
  }

  @override
  Future<List<OfferChange>> setDetails(AskedService project, OfferDetailsDraft draft) => throw UnimplementedError();
  @override
  Future<List<OfferChange>> resplit(AskedService project, {List<StageAmount>? stageAmounts, List<num>? lineAmounts}) =>
      throw UnimplementedError();
}

class _Contractor extends UsersCubit {
  _Contractor(_Quotes quotes, _Edits edits, {bool verified = true}) : super() {
    contractorQuotes = quotes;
    offerEdits = edits;
    currentUserModel = UserModel(
      name: 'مقاول', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '', services: <dynamic>[],
      comments: <dynamic>[], phone: _me, stars: '0', wasCustomer: false, jobsDone: <dynamic>[], assessments: <dynamic>[],
      imageUrl: '', hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[],
    )..nafathVerified = verified;
  }
  @override
  String get phone => _me;
}

AskedService _row({String status = 'open', bool takenDown = false, bool blocked = false}) => AskedService.fromJson(<String, dynamic>{
      'apiId': _p1, 'customerPhone': '', 'date': '2026-09-24T10:00:00.000Z', 'serviceDetails': 'ترميم مطبخ',
      'status': status, 'isOpen': status == 'open', 'services': <String>['سباكة'],
      if (takenDown) 'takenDown': true,
      if (blocked) 'customerBlockedByCaller': true,
    });

List<Map<String, dynamic>> _stages({List<String> ends = const <String>['', ''], int days = 0}) => <Map<String, dynamic>>[
      <String, dynamic>{'id': 'k1', 'title': 'الحفر', 'amount': 25000, 'durationDays': days == 0 ? 0 : 7, 'note': 'أعمال الحفر', 'endsOn': ends[0]},
      <String, dynamic>{'id': 'k2', 'title': 'التشطيب', 'amount': 15000, 'durationDays': days == 0 ? 0 : 14, 'note': '', 'endsOn': ends[1]},
    ];

/// The contractor's own offer, as D12 answers it: a short message (the first send's message rule must NOT be asked here).
ServiceApplication _offer({
  num price = 0,
  String starts = '',
  String ends = '',
  int days = 0,
  List<Map<String, dynamic>> stages = const <Map<String, dynamic>>[],
  List<Map<String, dynamic>> lines = const <Map<String, dynamic>>[],
  String mode = 'total',
  String status = 'pending',
  List<Map<String, dynamic>> changes = const <Map<String, dynamic>>[],
}) =>
    ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'q-1', 'contractorPhone': _me, 'status': status, 'price': price, 'filedPrice': price, 'message': 'عرض',
      'date': '2026-10-25T10:00:00.000Z', 'negotiation': 'none', 'rounds': <Map<String, dynamic>>[],
      'durationDays': days, 'priceMode': mode,
      if (starts.isNotEmpty) 'startsOn': starts,
      if (ends.isNotEmpty) 'endsOn': ends,
      if (stages.isNotEmpty) 'proposedStages': stages,
      if (lines.isNotEmpty) 'priceLines': lines,
      if (changes.isNotEmpty) 'changes': changes,
    });

Future<void> _frames(WidgetTester tester, [int n = 6]) async {
  for (int i = 0; i < n; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// [textScale] null: the phone's own text size (`platformDispatcher.textScaleFactorTestValue`), which a test may change with the sheet open.
Future<_Contractor> _pump(WidgetTester tester, _Quotes quotes, _Edits edits,
    {AskedService? row, bool verified = true, Size size = const Size(1080, 2400), double dpr = 2.625, double? textScale = 1}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = dpr;
  addTearDown(tester.view.reset);
  final _Contractor cubit = _Contractor(quotes, edits, verified: verified);
  await tester.pumpWidget(const SizedBox());
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      builder: textScale == null
          ? null
          : (BuildContext c, Widget? child) =>
              MediaQuery(data: MediaQuery.of(c).copyWith(textScaler: TextScaler.linear(textScale)), child: child!),
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: BlocProvider<UsersCubit>.value(
          value: cubit,
          child: BlocProvider<ChatCubit>(
            create: (_) => ChatCubit(),
            child: Scaffold(body: SingleChildScrollView(child: ApplicationsSection(askedService: row ?? _row()))),
          ),
        ),
      ),
    ),
  ));
  await _frames(tester, 4);
  return cubit;
}

Finder _keyed(String key) => find.byKey(ValueKey<String>(key));

Future<void> _tap(WidgetTester tester, Finder f) async {
  // A field just typed in scrolls its caret into view, and a scroll in motion ignores pointers: let it come to rest, then bring the
  // target in and tap it.
  await tester.pumpAndSettle(const Duration(milliseconds: 50));
  await tester.ensureVisible(f);
  await tester.pumpAndSettle(const Duration(milliseconds: 50));
  await tester.tap(f);
  await _frames(tester);
}

Future<void> _typeIn(WidgetTester tester, Finder f, String text) async {
  await tester.ensureVisible(f);
  await tester.enterText(f, text);
  await tester.pump();
}

/// «حدد السعر», the pseudo-step's button (or «حدد مواعيد التنفيذ» under a length), and the sheet that rises.
Future<void> _open(WidgetTester tester, {bool dates = false}) async {
  final Finder door = dates ? _keyed('quoteSetDates') : _keyed('offerPathSetPrice');
  await tester.scrollUntilVisible(door, 200);
  await tester.tap(door);
  await _frames(tester, 8);
  expect(find.byType(QuoteFormSheet), findsOneWidget, reason: 'the sheet rose');
}

/// [text] drawn by the sheet itself (the pseudo-step under it draws its own copy of some lines).
Finder _inSheet(String text) => find.descendant(of: find.byType(QuoteFormSheet), matching: find.text(text));

/// A day on the start / the end button: the picker opens on its month; [day] is its number, null = the day it opens on.
Future<void> _pickDay(WidgetTester tester, String button, {int? day}) async {
  await _tap(tester, _keyed(button));
  await tester.pump(const Duration(milliseconds: 400));
  expect(find.byType(DatePickerDialog), findsOneWidget, reason: '$button: the picker opened');
  if (day != null) await tester.tap(find.text('$day').hitTestable());
  await tester.pump();
  await tester.tap(find.text('تم'));
  await tester.pump(const Duration(milliseconds: 400));
}

Future<void> _send(WidgetTester tester) async {
  await _tap(tester, _keyed('quote-send'));
  await _frames(tester, 10);
  // «تحديد السعر» / «تحديد المواعيد» asks first (the walk of 7 Dec 2026, N2): answered «إرسال» here, so a test of what is SENT stays one; the
  // confirm's own pins (what it says, «تعديل» sends nothing) are in set_price_sheet_test.dart.
  final Finder confirm = _keyed('setPriceConfirmSend');
  if (confirm.evaluate().isNotEmpty) {
    // `_tap` and ten frames: the same time from the press that sends as before the confirm (the ✓'s hold has run out after it).
    await _tap(tester, confirm);
    await _frames(tester, 10);
  }
}

/// The press alone: the confirm stays up, for the tests of the confirm itself.
Future<void> _pressOnly(WidgetTester tester) async {
  await _tap(tester, _keyed('quote-send'));
  await _frames(tester, 10);
}

String _text(WidgetTester tester, Finder f) => tester.widget<Text>(f).data!;

/// The sheet's own sentence (red box above the send).
Finder _sentence(String text) => find.descendant(of: find.byType(QuoteFormSheet), matching: find.text(text));

bool _pressable(WidgetTester tester) {
  final Finder ink = find.ancestor(of: _keyed('quote-send'), matching: find.byType(InkWell));
  return tester.widget<InkWell>(ink.first).onTap != null;
}

ApiException _conflict(String reason) => ApiException(409, 'conflict', extra: <String, dynamic>{'reason': reason});

// ---------------------------------------------------------------- the amount boxes at the phone's large text (NUMBER-BOX-FIT)

/// A phone: its name, its size in dp, its pixel ratio, what `.r` is on it against the app's 400x800 design, and the text sizes at which a line's
/// amount goes under its name (measured through this sheet, offrw-plan/followups/boxfit/probes/run4-stack.out).
typedef _Phone = ({String name, Size size, double dpr, double r, List<double> stacks});

const List<_Phone> _phones = <_Phone>[
  (name: '411 dp (Pixel)', size: Size(1080 / 2.625, 2400 / 2.625), dpr: 2.625, r: (1080 / 2.625) / 400, stacks: <double>[1.5, 2.0]),
  (name: '360x800', size: Size(360, 800), dpr: 2.0, r: 0.9, stacks: <double>[1.3, 1.5, 2.0]),
];

/// The user's text sizes, in the order a user changes them with the sheet open: up, and back to ×1.0.
const List<double> _scales = <double>[1.0, 1.3, 1.5, 2.0, 1.0];

/// The repo's face, so widths are the app's and not the test font's (which draws every glyph 1 em wide).
Future<void> _fonts() async {
  final ByteData font = ByteData.sublistView(File('assets/fonts/font.ttf').readAsBytesSync());
  for (final String family in <String>['font', 'Roboto']) {
    await (FontLoader(family)..addFont(Future<ByteData>.value(font))).load();
  }
}

Future<void> _scale(WidgetTester tester, double scale) async {
  tester.platformDispatcher.textScaleFactorTestValue = scale;
  await tester.pumpAndSettle();
}

RenderEditable _editable(WidgetTester tester, Finder field) =>
    tester.state<EditableTextState>(find.descendant(of: field, matching: find.byType(EditableText))).renderEditable;

/// How wide [text] is in the field at [fontSize], everything else as the field draws it now.
double _widthAt(WidgetTester tester, Finder field, String text, double fontSize) {
  final RenderEditable re = _editable(tester, field);
  final TextPainter tp = TextPainter(
    text: TextSpan(text: text, style: (re.text! as TextSpan).style!.copyWith(fontSize: fontSize)),
    textDirection: TextDirection.ltr,
    textScaler: re.textScaler,
  )..layout();
  final double w = tp.width;
  tp.dispose();
  return w;
}

/// The field's text with every digit written as the face's widest digit: the widest text of its shape, measured here digit by digit.
String _widestShape(WidgetTester tester, Finder field) {
  final String text = (_editable(tester, field).text! as TextSpan).toPlainText();
  String widest = '0';
  double most = -1;
  for (final String d in '0123456789'.split('')) {
    final double w = _widthAt(tester, field, d, 17);
    if (w > most) {
      most = w;
      widest = d;
    }
  }
  return text.replaceAll(RegExp('[0-9]'), widest);
}

/// What the LIVE field draws is whole: nothing scrolled out of sight, the text inside the width the field gives it (its width less the caret); [base] at
/// ×1.0, never above it, never below [base] / scale; the widest text of its shape fits too. Where the digits are smaller than [base], the CONTROL (at [base]
/// the widest text of the shape would be cut) and less than 1 px left over (the fit judged the box's room as the box has it). Returns whether it shrank.
bool _expectWhole(WidgetTester tester, Finder field, {required double base, required double scale, required String where}) {
  final RenderEditable re = _editable(tester, field);
  final EditableTextState state = tester.state<EditableTextState>(find.descendant(of: field, matching: find.byType(EditableText)));
  final double fontSize = state.widget.style.fontSize!;
  final double room = re.size.width - 1 - re.cursorWidth;
  final String text = (re.text! as TextSpan).toPlainText();
  final String at = '$where at text ×$scale';
  expect(re.maxScrollExtent, 0, reason: '$at: the field can scroll ${re.maxScrollExtent} px: part of «$text» is out of sight');
  expect(re.offset.pixels, 0, reason: '$at: the field is scrolled');
  expect(_widthAt(tester, field, text, fontSize), lessThanOrEqualTo(room), reason: '$at: «$text» is wider than its room ($room)');
  if (scale == 1.0) expect(fontSize, base, reason: '$at: a phone at ×1.0 draws the design size, exactly as before');
  expect(fontSize, lessThanOrEqualTo(base), reason: '$at: never above the design size');
  expect(fontSize, greaterThanOrEqualTo(base / scale - 1e-9), reason: '$at: never below the design size the user\'s scale draws');
  final String widest = _widestShape(tester, field);
  expect(_widthAt(tester, field, widest, fontSize), lessThanOrEqualTo(room), reason: '$at: the widest text of this shape «$widest» does not fit');
  final bool shrank = fontSize < base;
  if (shrank) {
    expect(_widthAt(tester, field, widest, base), greaterThan(room), reason: '$at: CONTROL: at the design size «$widest» would be cut, or the box shrank for nothing');
    final double left = room - _widthAt(tester, field, widest, fontSize);
    expect(left, lessThan(1.0), reason: '$at: the digits shrank more than the box needs ($left px left): the room is misjudged');
  }
  return shrank;
}

/// A line's amount is under its name (its own line) rather than beside it.
bool _stacked(WidgetTester tester, int i) =>
    tester.getRect(_keyed('quote-line-amount-$i')).top >= tester.getRect(_keyed('quote-line-label-$i')).bottom - 1;

void main() {
  late bool wasGuest;
  late String? wasPhone;
  setUp(() {
    wasGuest = isGuestUser;
    wasPhone = userPhone;
    isGuestUser = false;
    userPhone = _me;
    quoteNow = () => _phoneNow;
    // A tap that lands on nothing is a failed test, not a warning (a scroll in motion ignores pointers).
    WidgetController.hitTestWarningShouldBeFatal = true;
    SharedPreferences.setMockInitialValues(<String, Object>{});
  });
  tearDown(() {
    isGuestUser = wasGuest;
    userPhone = wasPhone;
    quoteNow = DateTime.now;
    WidgetController.hitTestWarningShouldBeFatal = false;
    NafathConfig.debugSource = null;
  });

  // ------------------------------------------------------------------------------------------------------ pure pieces

  group('what an offer owes, what the sheet opens on, what it sends', () {
    test('SetPriceNeeds: the four states, and a length with no dates is a period owed', () {
      SetPriceNeeds of(ServiceApplication o) => SetPriceNeeds.of(o);
      final SetPriceNeeds none = of(_offer(price: 40000, starts: '2026-12-01', ends: '2026-12-31'));
      expect(<bool>[none.price, none.period, none.any], <bool>[false, false, false]);
      final SetPriceNeeds price = of(_offer(starts: '2026-12-01', ends: '2026-12-31'));
      expect(<bool>[price.price, price.period, price.datesOnly], <bool>[true, false, false]);
      final SetPriceNeeds period = of(_offer(price: 40000));
      expect(<bool>[period.price, period.period, period.datesOnly], <bool>[false, true, true],
          reason: 'B-L-1: a priced offer with neither dates nor days gets dates alone: the sheet is «حدد مواعيد التنفيذ», not «حدد السعر»');
      expect(period.title, 'حدد مواعيد التنفيذ');
      expect(period.sendLabel, 'تحديد المواعيد');
      expect(period.doneLine, 'تم تحديد المواعيد');
      final SetPriceNeeds both = of(_offer());
      expect(<bool>[both.price, both.period, both.datesOnly], <bool>[true, true, false]);
      final SetPriceNeeds length = of(_offer(price: 40000, days: 21));
      expect(<bool>[length.price, length.period, length.lengthOnly, length.datesOnly], <bool>[false, true, true, true]);
      expect(length.title, 'حدد مواعيد التنفيذ');
      expect(length.sendLabel, 'تحديد المواعيد');
      expect(both.title, 'حدد السعر');
      expect(both.sendLabel, 'تحديد السعر');
      // A length and a price owed too is «حدد السعر»: the price is the first thing owed.
      expect(of(_offer(days: 21)).datesOnly, isFalse);
    });

    test('setPriceInitial: the offer as it stands, its own parts only, the first two names when the price is owed', () {
      final QuoteSheetValues v = setPriceInitial(_offer(
          price: 40000,
          starts: '2026-12-01',
          ends: '2026-12-31',
          mode: 'parts',
          lines: <Map<String, dynamic>>[
            <String, dynamic>{'label': 'المصنعية', 'amount': 25000},
            <String, dynamic>{'label': 'المواد', 'amount': 15000, 'legacy': true},
          ],
          stages: _stages(ends: <String>['2026-12-10', '2026-12-31'])));
      expect(v.total, 40000);
      expect(v.mode, QuotePriceMode.parts);
      expect(v.lines.map((QuotePriceLine l) => l.label), <String>['المصنعية'], reason: 'an old cost line is never the sheet\'s');
      expect(<String>[v.startsOn, v.endsOn], <String>['2026-12-01', '2026-12-31']);
      expect(v.stages.map((ProposedStage s) => s.id), <String>['k1', 'k2']);
      final QuoteSheetValues owed = setPriceInitial(_offer());
      expect(owed.total, 0);
      expect(owed.lines.map((QuotePriceLine l) => l.label), kFirstLineNames);
    });

    test('setPriceDraftOf: the price owed sends the price, its mode and parts, the dates not owed are not sent', () {
      final ServiceApplication offer = _offer(starts: '2026-12-01', ends: '2026-12-31');
      const QuoteSheetValues v = QuoteSheetValues(
        total: 100000,
        mode: QuotePriceMode.parts,
        lines: <QuotePriceLine>[QuotePriceLine(label: 'المصنعية', amount: 60000), QuotePriceLine(label: 'المواد', amount: 40000)],
        startsOn: '2026-12-01',
        endsOn: '2026-12-31',
      );
      final OfferPriceDraft d = setPriceDraftOf(v, offer);
      expect(d.price, 100000);
      expect(d.priceMode, QuotePriceMode.parts);
      expect(d.priceLines!.map((QuotePriceLine l) => l.amount), <num>[60000, 40000]);
      expect(<String?>[d.startsOn, d.endsOn], <String?>[null, null], reason: 'the dates stand: never sent');
      expect(d.stages, isNull, reason: 'no milestones, none sent');
    });

    test('setPriceDraftOf: a period owed sends the two days and no price; where the price stands the milestones are THE OFFER\'S OWN, '
        'only their end days new', () {
      final ServiceApplication offer = _offer(price: 40000, stages: _stages(days: 1));
      // The sheet's rows are what the contractor chose: other titles and amounts would be refused `stages_changed`, so none go.
      final QuoteSheetValues v = QuoteSheetValues(
        total: 99,
        startsOn: '2026-11-24',
        endsOn: '2026-11-30',
        stages: <ProposedStage>[
          ProposedStage(id: 'k2', title: 'غيّرت الاسم', amount: 1, endsOn: '2026-11-30'),
          ProposedStage(id: 'k1', title: 'الحفر', amount: 25000, endsOn: '2026-11-26'),
        ],
      );
      final OfferPriceDraft d = setPriceDraftOf(v, offer);
      expect(d.price, isNull);
      expect(d.priceMode, isNull);
      expect(d.priceLines, isNull);
      expect(<String?>[d.startsOn, d.endsOn], <String?>['2026-11-24', '2026-11-30']);
      expect(d.stages!.map((ProposedStage s) => '${s.id}|${s.title}|${s.amount}|${s.note}|${s.durationDays}|${s.endsOn}'), <String>[
        'k1|الحفر|25000|أعمال الحفر|7|2026-11-26',
        'k2|التشطيب|15000||14|2026-11-30',
      ]);
    });

    test('setPriceDraftOf: the price owed with milestones sends the sheet\'s split, taken away when the offer had some', () {
      final ServiceApplication priceless = _offer(starts: '2026-12-01', ends: '2026-12-31');
      final QuoteSheetValues withRows = QuoteSheetValues(
        total: 100000,
        startsOn: '2026-12-01',
        endsOn: '2026-12-31',
        stages: <ProposedStage>[
          ProposedStage(id: 'p1', title: 'أ', amount: 60000, endsOn: '2026-12-10'),
          ProposedStage(id: 'p2', title: 'ب', amount: 40000, endsOn: '2026-12-31'),
        ],
      );
      expect(setPriceDraftOf(withRows, priceless).stages!.map((ProposedStage s) => s.amount), <num>[60000, 40000]);
      final ServiceApplication staged = _offer(starts: '2026-12-01', ends: '2026-12-31', stages: _stages(ends: <String>['2026-12-10', '2026-12-31']));
      expect(setPriceDraftOf(const QuoteSheetValues(total: 100000, startsOn: '2026-12-01', endsOn: '2026-12-31'), staged).stages, isEmpty,
          reason: 'the offer had milestones and the sheet took them away: an empty list says so');
    });

    test('setPriceSentEvidence: a «priced» step beyond the opened count, or every owed dimension there as it was sent', () {
      final ServiceApplication offer = _offer();
      final SetPriceNeeds needs = SetPriceNeeds.of(offer);
      const OfferPriceDraft sent = OfferPriceDraft(price: 90000, priceMode: QuotePriceMode.total, startsOn: '2026-12-01', endsOn: '2026-12-31');
      bool evidence(ServiceApplication fresh, {int opened = 0}) => setPriceSentEvidence(fresh, needs: needs, opened: opened, sent: sent);
      expect(evidence(_offer()), isFalse, reason: 'nothing changed');
      expect(evidence(_offer(price: 90000, starts: '2026-12-01', ends: '2026-12-31')), isTrue);
      expect(evidence(_offer(price: 80000, starts: '2026-12-01', ends: '2026-12-31')), isFalse, reason: 'another price is not the send');
      expect(evidence(_offer(price: 90000, starts: '2026-12-02', ends: '2026-12-31')), isFalse, reason: 'another day is not the send');
      expect(evidence(_offer(price: 90000)), isFalse, reason: 'the price without the period is half of it');
      const Map<String, dynamic> step = <String, dynamic>{'ordinal': 1, 'kind': 'priced', 'changed': <String>['price'], 'at': '2026-11-24T10:00:00.000Z'};
      expect(evidence(_offer(changes: <Map<String, dynamic>>[step])), isTrue, reason: 'a priced step beyond what the sheet opened on');
      expect(evidence(_offer(changes: <Map<String, dynamic>>[step]), opened: 1), isFalse, reason: 'the step was there already');
    });

    test('layoutStageEnds: from their own lengths, clamped to the period, distinct, an end already given kept', () {
      List<String> ends(List<ProposedStage> s) => <String>[for (final ProposedStage x in s) x.endsOn];
      ProposedStage st(String id, int days, [String end = '']) => ProposedStage(id: id, title: id, amount: 1, durationDays: days, endsOn: end);
      expect(ends(layoutStageEnds(<ProposedStage>[st('a', 7), st('b', 14)], startsOn: '2026-11-01', endsOn: '2026-11-30')),
          <String>['2026-11-07', '2026-11-21']);
      // A period shorter than the lengths: never past the last day, and never two on one day.
      expect(ends(layoutStageEnds(<ProposedStage>[st('a', 7), st('b', 14)], startsOn: '2026-11-01', endsOn: '2026-11-10')),
          <String>['2026-11-07', '2026-11-10']);
      expect(ends(layoutStageEnds(<ProposedStage>[st('a', 30), st('b', 30)], startsOn: '2026-11-01', endsOn: '2026-11-10')),
          <String>['2026-11-10', '2026-11-09'], reason: 'the second cannot share the last day: it takes the day before');
      // One that has an end keeps it; a milestone with no length is left for the contractor.
      expect(ends(layoutStageEnds(<ProposedStage>[st('a', 7, '2026-11-05'), st('b', 0), st('c', 3)], startsOn: '2026-11-01', endsOn: '2026-11-30')),
          <String>['2026-11-05', '', '2026-11-08']);
      // No period yet: nothing laid out.
      expect(ends(layoutStageEnds(<ProposedStage>[st('a', 7)], startsOn: '', endsOn: '')), <String>['']);
      expect(ends(layoutStageEnds(<ProposedStage>[st('a', 7)], startsOn: '2026-11-10', endsOn: '2026-11-01')), <String>['']);
    });

    test('quoteSheetProblem in «حدد السعر»: no message asked, what is owed is required, a standing price is not the sheet\'s to check', () {
      const SetPriceNeeds both = SetPriceNeeds(price: true, period: true, lengthOnly: false);
      const SetPriceNeeds periodOnly = SetPriceNeeds(price: false, period: true, lengthOnly: false);
      String? problem(QuoteSheetValues v, SetPriceNeeds n, {num standing = 0}) =>
          quoteSheetProblem(v, today: '2026-11-01', datesChanged: true, setting: n, standingPrice: standing);
      expect(problem(const QuoteSheetValues(), both), 'اكتب السعر الذي تحدده لهذا العرض', reason: 'set_price_required, and no message sentence');
      expect(problem(const QuoteSheetValues(total: 5000), both), 'اختر تاريخ البدء وتاريخ الانتهاء معًا');
      expect(problem(const QuoteSheetValues(total: 5000, startsOn: '2026-11-02', endsOn: '2026-11-09'), both), isNull);
      expect(problem(const QuoteSheetValues(total: 5000, startsOn: '2026-10-30', endsOn: '2026-11-09'), both), 'تاريخ البدء مضى، اختر تاريخًا جديدًا',
          reason: 'a start this call sets is held to today');
      // The price stands: whatever the sheet holds for it (nothing) is not checked; the period is.
      expect(problem(const QuoteSheetValues(), periodOnly, standing: 40000), 'اختر تاريخ البدء وتاريخ الانتهاء معًا');
      expect(problem(const QuoteSheetValues(startsOn: '2026-11-02', endsOn: '2026-11-09'), periodOnly, standing: 40000), isNull);
      // Milestones over a standing price: their amounts do not have to add up (a legacy row never did), their days do.
      final QuoteSheetValues staged = QuoteSheetValues(startsOn: '2026-11-02', endsOn: '2026-11-09', stages: <ProposedStage>[
        ProposedStage(id: 'k1', title: 'أ', amount: 1, endsOn: '2026-11-05'),
        ProposedStage(id: 'k2', title: 'ب', amount: 0, endsOn: ''),
      ]);
      expect(problem(staged, periodOnly, standing: 40000), 'اختر تاريخ انتهاء كل مرحلة');
      final QuoteSheetValues same = QuoteSheetValues(startsOn: '2026-11-02', endsOn: '2026-11-09', stages: <ProposedStage>[
        ProposedStage(id: 'k1', title: 'أ', amount: 1, endsOn: '2026-11-05'),
        ProposedStage(id: 'k2', title: 'ب', amount: 0, endsOn: '2026-11-05'),
      ]);
      expect(problem(same, periodOnly, standing: 40000), 'لكل مرحلة تاريخ انتهاء مختلف');
      final QuoteSheetValues outside = QuoteSheetValues(startsOn: '2026-11-02', endsOn: '2026-11-09', stages: <ProposedStage>[
        ProposedStage(id: 'k1', title: 'أ', amount: 1, endsOn: '2026-11-05'),
        ProposedStage(id: 'k2', title: 'ب', amount: 1, endsOn: '2026-11-12'),
      ]);
      expect(problem(outside, periodOnly, standing: 40000), 'تاريخ انتهاء «ب» خارج مدة التنفيذ');
      final QuoteSheetValues valid = QuoteSheetValues(startsOn: '2026-11-02', endsOn: '2026-11-09', stages: <ProposedStage>[
        ProposedStage(id: 'k1', title: 'أ', amount: 1, endsOn: '2026-11-05'),
        ProposedStage(id: 'k2', title: 'ب', amount: 0, endsOn: '2026-11-09'),
      ]);
      expect(problem(valid, periodOnly, standing: 40000), isNull,
          reason: 'milestones that never added up to a standing price are given their days all the same');
      // Where the price is being set the milestones are the sheet's: they must add up.
      final QuoteSheetValues split = QuoteSheetValues(total: 100, startsOn: '2026-11-02', endsOn: '2026-11-09', stages: <ProposedStage>[
        ProposedStage(id: 'k1', title: 'أ', amount: 30, endsOn: '2026-11-05'),
        ProposedStage(id: 'k2', title: 'ب', amount: 30, endsOn: '2026-11-08'),
      ]);
      expect(problem(split, both), startsWith('مجموع المراحل'));
    });

    test('every code the door can answer has its sentence (B4A-SITE-HALF §1.2), the 409 reasons in the conflict table', () {
      const List<String> conflicts = <String>[
        'not_open', 'blocked', 'already_approved', 'quote_refused', 'quote_withdrawn', 'not_picked', 'already_priced', 'round_open',
        'stages_mismatch', 'stages_changed',
      ];
      const List<String> codes = <String>[
        'set_price_required', 'period_incomplete', 'period_backwards', 'period_too_long', 'start_in_past', 'start_too_far',
        'stages_undated', 'stage_unpriced', 'stage_outside_period', 'stage_same_end', 'lines_required', 'lines_mismatch', 'line_unnamed',
        'line_amount', 'too_many_lines', 'total_required', 'duplicate_stage', 'too_many_stages',
      ];
      for (final String r in conflicts) {
        expect(kApiConflictMessages[r], isNotNull, reason: '409 $r has its sentence');
      }
      for (final String c in codes) {
        expect(kApiMessages[c], isNotNull, reason: '422 $c has its sentence');
      }
    });

    test('offerActionsLock: only a pending offer, and the three locks say why', () {
      final ServiceApplication open = _offer(price: 40000);
      expect(offerActionsLock(open, _row()), isNull);
      expect(offerMayChange(open, _row()), isTrue);
      expect(offerActionsLock(open, _row(status: 'closed')), kOfferProjectClosedLine);
      expect(offerActionsLock(open, _row(status: 'completed')), kOfferProjectClosedLine);
      expect(offerActionsLock(open, _row(takenDown: true)), kOfferProjectGoneLine);
      expect(offerActionsLock(open, _row(blocked: true)), kOfferBlockedLine);
      for (final String status in <String>['approved', 'rejected', 'withdrawn']) {
        final ServiceApplication closed = _offer(price: 40000, status: status);
        expect(offerMayChange(closed, _row()), isFalse, reason: '$status: no doors');
        expect(offerActionsLock(closed, _row(status: 'closed')), isNull, reason: '$status: it says its own state elsewhere');
      }
    });

    test('riyadhToday reads the phone\'s clock through one seam, on Riyadh\'s calendar (a phone on UTC at 23:30 is already tomorrow)', () {
      quoteNow = () => DateTime.utc(2026, 11, 24, 23, 30);
      expect(riyadhToday(), '2026-11-25');
      quoteNow = () => DateTime.utc(2026, 11, 24, 20, 59);
      expect(riyadhToday(), '2026-11-24');
      quoteNow = () => DateTime.utc(2026, 11, 24, 21, 0);
      expect(riyadhToday(), '2026-11-25', reason: 'the day changes at 21:00 UTC');
      expect(riyadhToday(DateTime.utc(2026, 1, 1, 22, 0)), '2026-01-02', reason: 'an explicit clock is read the same way');
    });
  });

  // ------------------------------------------------------------------------------------------------------------- sheet

  group('the sheet over an offer', () {
    testWidgets('PRICE OWED, period given: the price and its parts are the sheet\'s, the days are drawn and not typed over, no message, '
        'no warranty, no send-once note; the offer\'s short message is never asked for', (WidgetTester tester) async {
      final _Quotes quotes = _Quotes()..mine = _offer(starts: '2026-12-01', ends: '2026-12-31');
      final _Edits edits = _Edits();
      await _pump(tester, quotes, edits);
      expect(find.text('السعر بعد المعاينة'), findsWidgets, reason: 'the pseudo-step says what is owed');
      await _open(tester);
      expect(_text(tester, _keyed('quote-sheet-title')), 'حدد السعر');
      expect(_inSheet('يُبلَّغ العميل عند تحديده'), findsOneWidget, reason: 'B-R-3: under «حدد السعر» the price is «تحديده»');
      expect(_inSheet('يُبلَّغ العميل عند تحديدها'), findsNothing);
      expect(_keyed('quote-total'), findsOneWidget, reason: 'the price is the sheet\'s');
      expect(_keyed('quote-starts-on'), findsNothing, reason: 'the days stand: no picker');
      expect(_keyed('quote-ends-on'), findsNothing);
      expect(find.byKey(const ValueKey<String>('setPriceStandingPeriod')), findsOneWidget);
      expect(_text(tester, _keyed('setPriceStandingPeriod')), contains('1 ديسمبر'));
      expect(_keyed('quote-message'), findsNothing);
      expect(_keyed('quote-warranty'), findsNothing);
      expect(_keyed('quote-send-once-note'), findsNothing, reason: 'the first send\'s alone');
      await _send(tester);
      expect(_sentence('اكتب السعر الذي تحدده لهذا العرض'), findsOneWidget, reason: 'set_price_required before anything is sent');
      expect(edits.sent, isEmpty);
      await _typeIn(tester, _keyed('quote-total'), '150000');
      await _send(tester);
      expect(edits.sent, hasLength(1));
      final OfferPriceDraft d = edits.sent.single;
      expect(<Object?>[d.price, d.priceMode, d.startsOn, d.endsOn, d.stages, d.priceLines],
          <Object?>[150000, QuotePriceMode.total, null, null, null, null]);
      await tester.pump(kQuoteSentHold + const Duration(seconds: 1));
      expect(find.byType(QuoteFormSheet), findsNothing, reason: 'the ✓ held, then the sheet closed');
    });

    testWidgets('PRICE OWED in «سعر بالبنود»: the parts are sent and their sum is the price; «وزّع تلقائيًا» lays a total over the parts',
        (WidgetTester tester) async {
      final _Quotes quotes = _Quotes()..mine = _offer(starts: '2026-12-01', ends: '2026-12-31');
      final _Edits edits = _Edits();
      await _pump(tester, quotes, edits);
      await _open(tester);
      await _typeIn(tester, _keyed('quote-total'), '100000');
      expect(_keyed('setPriceAutoParts'), findsOneWidget, reason: 'a total and two named rows: the parts can be laid out');
      await _typeIn(tester, _keyed('quote-line-amount-0'), '10000');
      await _typeIn(tester, _keyed('quote-line-amount-1'), '10000');
      await _tap(tester, _keyed('setPriceAutoParts'));
      expect(tester.widget<TextField>(_keyed('quote-line-amount-0')).controller!.text, '50,000');
      expect(tester.widget<TextField>(_keyed('quote-line-amount-1')).controller!.text, '50,000');
      await _tap(tester, find.text('سعر بالبنود'));
      await _send(tester);
      expect(edits.sent, hasLength(1));
      final OfferPriceDraft d = edits.sent.single;
      expect(<Object?>[d.price, d.priceMode], <Object?>[100000, QuotePriceMode.parts]);
      expect(d.priceLines!.map((QuotePriceLine l) => '${l.label}=${l.amount}'), <String>['المصنعية=50000', 'المواد=50000']);
    });

    testWidgets('PERIOD OWED, price standing: the price is drawn and not typed over, the two days are the sheet\'s and are REQUIRED, and '
        'only the days are sent, as «YYYY-MM-DD»', (WidgetTester tester) async {
      final _Quotes quotes = _Quotes()..mine = _offer(price: 40000);
      final _Edits edits = _Edits();
      await _pump(tester, quotes, edits);
      expect(find.text('المدة بعد المعاينة'), findsWidgets);
      await _open(tester);
      expect(_text(tester, _keyed('quote-sheet-title')), 'حدد مواعيد التنفيذ', reason: 'B-L-1: only the dates are set, so it does not say it sets the price');
      expect(_inSheet('يُبلَّغ العميل عند تحديدها'), findsOneWidget, reason: 'B-R-3: under «حدد مواعيد التنفيذ» the dates are «تحديدها»');
      expect(_inSheet('يُبلَّغ العميل عند تحديده'), findsNothing);
      expect(find.descendant(of: _keyed('quote-send'), matching: find.text('تحديد المواعيد')), findsOneWidget, reason: 'the button says dates');
      expect(find.text('تحديد السعر'), findsNothing);
      expect(_keyed('quote-total'), findsNothing, reason: 'the price stands: not typed over');
      expect(_text(tester, _keyed('setPriceStandingPrice')), '40,000 ريال');
      expect(_keyed('quote-starts-on'), findsOneWidget);
      expect(_keyed('quote-ends-on'), findsOneWidget);
      expect(_keyed('quote-stage-k1'), findsNothing, reason: 'no milestones, and none can be given here');
      await _send(tester);
      expect(_sentence('اختر تاريخ البدء وتاريخ الانتهاء معًا'), findsOneWidget, reason: 'owed, so required');
      expect(edits.sent, isEmpty);
      await _pickDay(tester, 'quote-starts-on');
      await _send(tester);
      expect(_sentence('اختر تاريخ البدء وتاريخ الانتهاء معًا'), findsOneWidget, reason: 'one day is half a period');
      await _pickDay(tester, 'quote-ends-on', day: 30);
      await _send(tester);
      expect(edits.sent, hasLength(1));
      final OfferPriceDraft d = edits.sent.single;
      expect(<Object?>[d.price, d.priceMode, d.priceLines, d.startsOn, d.endsOn, d.stages],
          <Object?>[null, null, null, '2026-11-01', '2026-11-30', null]);
    });

    testWidgets('ONE CONFIRM before «تحديد السعر» (the walk of 7 Dec 2026, N2): the price in figures and in words, and that it is not taken '
        'back; «تعديل» keeps the sheet and sends nothing, «إرسال» sends', (WidgetTester tester) async {
      final _Quotes quotes = _Quotes()..mine = _offer(starts: '2026-12-01', ends: '2026-12-31');
      final _Edits edits = _Edits();
      await _pump(tester, quotes, edits);
      await _open(tester);
      await _typeIn(tester, _keyed('quote-total'), '150000');
      await _pressOnly(tester);
      expect(_keyed('setPriceConfirm'), findsOneWidget, reason: 'asked first');
      expect(find.descendant(of: _keyed('setPriceConfirm'), matching: find.text('تحديد السعر')), findsOneWidget, reason: 'titled as the button');
      expect(_text(tester, _keyed('setPriceConfirmFigure')), '150,000 ريال');
      expect(_text(tester, _keyed('setPriceConfirmWords')), 'مئة وخمسون ألف ريال');
      expect(find.text('لا يمكن سحب السعر بعد إرساله.'), findsOneWidget);
      expect(_keyed('setPriceConfirmPeriod'), findsNothing, reason: 'the days stand: they are not set here');
      expect(_keyed('setPriceConfirmParts'), findsNothing, reason: 'no parts typed: no question about them');
      expect(edits.sent, isEmpty, reason: 'nothing goes before the answer');
      await _tap(tester, _keyed('setPriceConfirmEdit'));
      await _frames(tester, 10);
      expect(_keyed('setPriceConfirm'), findsNothing);
      expect(find.byType(QuoteFormSheet), findsOneWidget, reason: '«تعديل» keeps the sheet');
      expect(tester.widget<TextField>(_keyed('quote-total')).controller!.text, '150,000', reason: 'and what was typed');
      expect(edits.sent, isEmpty, reason: '«تعديل» sends nothing');
      await _pressOnly(tester);
      await _tap(tester, _keyed('setPriceConfirmSend'));
      await _frames(tester, 10);
      expect(edits.sent.map((OfferPriceDraft d) => d.price), <num>[150000], reason: '«إرسال» sends, once');
      await tester.pump(kQuoteSentHold + const Duration(seconds: 1));
      expect(find.byType(QuoteFormSheet), findsNothing, reason: 'the ✓ held, then the sheet closed');
    });

    testWidgets('…the confirm before «تحديد المواعيد» says the period and its length, that it is not taken back, and no price', (WidgetTester tester) async {
      final _Quotes quotes = _Quotes()..mine = _offer(price: 40000);
      final _Edits edits = _Edits();
      await _pump(tester, quotes, edits);
      await _open(tester);
      await _pickDay(tester, 'quote-starts-on');
      await _pickDay(tester, 'quote-ends-on', day: 30);
      await _pressOnly(tester);
      expect(find.descendant(of: _keyed('setPriceConfirm'), matching: find.text('تحديد المواعيد')), findsOneWidget);
      expect(_text(tester, _keyed('setPriceConfirmPeriod')), 'من 1 نوفمبر إلى 30 نوفمبر · 30 يومًا');
      expect(find.text('لا يمكن سحب الموعد بعد إرساله.'), findsOneWidget);
      expect(_keyed('setPriceConfirmFigure'), findsNothing, reason: 'the price stands: it is not set here');
      expect(_keyed('setPriceConfirmWords'), findsNothing);
      expect(edits.sent, isEmpty);
      await _tap(tester, _keyed('setPriceConfirmSend'));
      await _frames(tester, 10);
      expect(edits.sent.map((OfferPriceDraft d) => '${d.startsOn}..${d.endsOn}'), <String>['2026-11-01..2026-11-30']);
      await tester.pump(kQuoteSentHold + const Duration(seconds: 1));
    });

    testWidgets('…and parts that do not add up to the price are asked INSIDE the one confirm (one dialog, not two), sent as they are on «إرسال كما هو»',
        (WidgetTester tester) async {
      final _Quotes quotes = _Quotes()..mine = _offer(starts: '2026-12-01', ends: '2026-12-31');
      final _Edits edits = _Edits();
      await _pump(tester, quotes, edits);
      await _open(tester);
      await _typeIn(tester, _keyed('quote-total'), '100000');
      await _typeIn(tester, _keyed('quote-line-amount-0'), '10000');
      await _typeIn(tester, _keyed('quote-line-amount-1'), '10000');
      await _pressOnly(tester);
      expect(find.byType(AlertDialog), findsOneWidget, reason: 'one dialog');
      expect(find.descendant(of: _keyed('setPriceConfirm'), matching: find.text('مجموع البنود لا يساوي المبلغ المعلن')), findsOneWidget);
      expect(_keyed('setPriceConfirmParts'), findsOneWidget);
      expect(find.descendant(of: _keyed('setPriceConfirmSend'), matching: find.text('إرسال كما هو')), findsOneWidget);
      await _tap(tester, _keyed('setPriceConfirmSend'));
      await _frames(tester, 10);
      expect(find.byType(AlertDialog), findsNothing, reason: 'no second question after the answer');
      expect(edits.sent.map((OfferPriceDraft d) => d.price), <num>[100000]);
      await tester.pump(kQuoteSentHold + const Duration(seconds: 1));
    });

    testWidgets('PERIOD OWED over MILESTONES: they are the offer\'s own (names and amounts drawn, not typed), each needs an end day inside '
        'the period and distinct, and the body is the same keys at the same amounts with only the end days new',
        (WidgetTester tester) async {
      final _Quotes quotes = _Quotes()..mine = _offer(price: 40000, stages: _stages(days: 1));
      final _Edits edits = _Edits();
      await _pump(tester, quotes, edits);
      await _open(tester);
      expect(_keyed('stage-title-0'), findsNothing, reason: 'a name is not typed over');
      expect(_keyed('stage-amount-0'), findsNothing, reason: 'an amount is not typed over');
      expect(_keyed('quote-add-stage'), findsNothing, reason: 'nothing can be added where the price stands');
      expect(_keyed('setPriceAutoStages'), findsNothing);
      expect(_text(tester, _keyed('setPriceStageTitle-0')), 'الحفر');
      expect(_text(tester, _keyed('setPriceStageAmount-0')), '25,000 ريال');
      expect(_text(tester, _keyed('setPriceStageTitle-1')), 'التشطيب');
      await _pickDay(tester, 'quote-starts-on');
      await _pickDay(tester, 'quote-ends-on', day: 30);
      // Their lengths were 7 and 14 days: laid out from them as a starting suggestion, so both are dated already.
      await _send(tester);
      expect(edits.sent, hasLength(1), reason: 'the suggestion is a valid schedule');
      final List<ProposedStage> st = edits.sent.single.stages!;
      expect(st.map((ProposedStage s) => '${s.id}|${s.title}|${s.amount}|${s.note}|${s.durationDays}|${s.endsOn}'),
          <String>['k1|الحفر|25000|أعمال الحفر|7|2026-11-07', 'k2|التشطيب|15000||14|2026-11-21']);
      expect(<String?>[edits.sent.single.startsOn, edits.sent.single.endsOn], <String?>['2026-11-01', '2026-11-30']);
    });

    testWidgets('PERIOD OWED over undated milestones with no lengths: each end is the contractor\'s to pick, a missing one is refused by '
        'name, two on one day too', (WidgetTester tester) async {
      final _Quotes quotes = _Quotes()..mine = _offer(price: 40000, stages: _stages());
      final _Edits edits = _Edits();
      await _pump(tester, quotes, edits);
      await _open(tester);
      await _pickDay(tester, 'quote-starts-on');
      await _pickDay(tester, 'quote-ends-on', day: 30);
      await _send(tester);
      expect(_sentence('اختر تاريخ انتهاء كل مرحلة'), findsOneWidget);
      await _pickDay(tester, 'stage-ends-0', day: 10);
      await _pickDay(tester, 'stage-ends-1', day: 10);
      await _send(tester);
      expect(_sentence('لكل مرحلة تاريخ انتهاء مختلف'), findsOneWidget);
      expect(edits.sent, isEmpty);
      await _pickDay(tester, 'stage-ends-1', day: 30);
      await _send(tester);
      expect(edits.sent, hasLength(1));
      expect(edits.sent.single.stages!.map((ProposedStage s) => s.endsOn), <String>['2026-11-10', '2026-11-30']);
    });

    testWidgets('BOTH OWED: price, parts, days and milestones are the sheet\'s; milestones must add up to the price, «وزّع تلقائيًا» '
        'splits it by what they hold, and the split is what is sent', (WidgetTester tester) async {
      final _Quotes quotes = _Quotes()..mine = _offer();
      final _Edits edits = _Edits();
      await _pump(tester, quotes, edits);
      expect(find.text('السعر والمدة بعد المعاينة'), findsWidgets);
      await _open(tester);
      expect(_keyed('quote-total'), findsOneWidget);
      expect(_keyed('quote-starts-on'), findsOneWidget);
      await _typeIn(tester, _keyed('quote-total'), '100000');
      await _pickDay(tester, 'quote-starts-on');
      await _pickDay(tester, 'quote-ends-on', day: 30);
      await _tap(tester, _keyed('quote-add-stage'));
      await _tap(tester, _keyed('quote-add-stage'));
      await _typeIn(tester, _keyed('stage-title-0'), 'الهيكل');
      await _typeIn(tester, _keyed('stage-title-1'), 'التشطيب');
      await _typeIn(tester, _keyed('stage-amount-0'), '20000');
      await _typeIn(tester, _keyed('stage-amount-1'), '10000');
      await _pickDay(tester, 'stage-ends-0', day: 10);
      await _pickDay(tester, 'stage-ends-1', day: 30);
      expect(_text(tester, _keyed('quote-stages-sum')), contains('المتبقي'));
      await _send(tester);
      expect(find.textContaining('مجموع المراحل'), findsWidgets);
      expect(edits.sent, isEmpty, reason: 'milestones that do not add up send nothing');
      await _tap(tester, _keyed('setPriceAutoStages'));
      expect(tester.widget<TextField>(_keyed('stage-amount-0')).controller!.text, '66,667');
      expect(tester.widget<TextField>(_keyed('stage-amount-1')).controller!.text, '33,333');
      await _send(tester);
      expect(edits.sent, hasLength(1));
      final OfferPriceDraft d = edits.sent.single;
      expect(d.price, 100000);
      expect(<String?>[d.startsOn, d.endsOn], <String?>['2026-11-01', '2026-11-30']);
      expect(d.stages!.map((ProposedStage s) => '${s.title}=${s.amount}@${s.endsOn}'), <String>['الهيكل=66667@2026-11-10', 'التشطيب=33333@2026-11-30']);
    });

    testWidgets('A LENGTH AND NO DATES (an offer from before the period): «حدد مواعيد التنفيذ», the length said, the milestones laid out '
        'from their own lengths once the days are picked, the price drawn', (WidgetTester tester) async {
      final _Quotes quotes = _Quotes()..mine = _offer(price: 40000, days: 21, stages: _stages(days: 1));
      final _Edits edits = _Edits();
      await _pump(tester, quotes, edits);
      expect(find.text('حدد السعر'), findsNothing, reason: 'no pseudo-step: a length is not blank');
      await _open(tester, dates: true);
      expect(_text(tester, _keyed('quote-sheet-title')), 'حدد مواعيد التنفيذ');
      expect(_inSheet('يُبلَّغ العميل عند تحديدها'), findsOneWidget, reason: 'B-R-3, a length with no dates too');
      expect(find.descendant(of: _keyed('quote-send'), matching: find.text('تحديد المواعيد')), findsOneWidget);
      expect(_text(tester, _keyed('setPriceLength')), 'المدة: 21 يومًا');
      expect(_keyed('quote-total'), findsNothing);
      await _pickDay(tester, 'quote-starts-on');
      await _pickDay(tester, 'quote-ends-on', day: 30);
      await _send(tester);
      expect(edits.sent, hasLength(1));
      expect(edits.sent.single.stages!.map((ProposedStage s) => s.endsOn), <String>['2026-11-07', '2026-11-21']);
    });
  });

  // ------------------------------------------------------------------------------------------------------- the date

  group('the first selectable day is today on Riyadh\'s clock (APP-DT-RIYADH-TODAY, LY11)', () {
    testWidgets('a phone on UTC at 23:30 is already on the 25th in Riyadh: the picker starts there, and ends a year on',
        (WidgetTester tester) async {
      quoteNow = () => DateTime.utc(2026, 11, 24, 23, 30);
      final _Quotes quotes = _Quotes()..mine = _offer(price: 40000);
      await _pump(tester, quotes, _Edits());
      await _open(tester);
      await _tap(tester, _keyed('quote-starts-on'));
      await tester.pump(const Duration(milliseconds: 400));
      final CalendarDatePicker picker = tester.widget<CalendarDatePicker>(find.byType(CalendarDatePicker));
      expect(<int>[picker.firstDate.year, picker.firstDate.month, picker.firstDate.day], <int>[2026, 11, 25]);
      expect(<int>[picker.initialDate!.year, picker.initialDate!.month, picker.initialDate!.day], <int>[2026, 11, 25]);
      expect(<int>[picker.lastDate.year, picker.lastDate.month, picker.lastDate.day], <int>[2027, 11, 25]);
      await tester.tap(find.text('تم'));
      await tester.pump(const Duration(milliseconds: 400));
      await _pickDay(tester, 'quote-ends-on', day: 30);
      await _send(tester);
      expect(_sentence('تاريخ البدء مضى، اختر تاريخًا جديدًا'), findsNothing, reason: 'the 25th is today in Riyadh');
    });
  });

  // -------------------------------------------------------------------------------------------- refusals and silence

  group('the door refused, or silent', () {
    Future<_Quotes> openWithPrice(WidgetTester tester, _Edits edits) async {
      final _Quotes quotes = _Quotes()..mine = _offer(starts: '2026-12-01', ends: '2026-12-31');
      await _pump(tester, quotes, edits);
      await _open(tester);
      await _typeIn(tester, _keyed('quote-total'), '150000');
      return quotes;
    }

    testWidgets('EVERY 409 reason says ITS sentence, closes the sheet, and costs exactly ONE read (APP-RE, RR7)',
        (WidgetTester tester) async {
      for (final String reason in kApiConflictMessages.keys) {
        final _Edits edits = _Edits()..failWith = _conflict(reason);
        final _Quotes quotes = await openWithPrice(tester, edits);
        final int before = quotes.reads;
        await _send(tester);
        expect(find.text(kApiConflictMessages[reason]!), findsOneWidget, reason: '$reason: its sentence is on screen');
        expect(find.byType(QuoteFormSheet), findsNothing, reason: '$reason: the sheet is gone');
        expect(quotes.reads - before, 1, reason: '$reason: ONE read, by the page, after the sheet');
        await tester.pumpWidget(const SizedBox());
        await tester.pump(const Duration(seconds: 5));
      }
    });

    testWidgets('A 404 (the offer is gone) reads again too', (WidgetTester tester) async {
      final _Edits edits = _Edits()..failWith = const ApiException(404, 'not_found');
      final _Quotes quotes = await openWithPrice(tester, edits);
      final int before = quotes.reads;
      await _send(tester);
      expect(find.byType(QuoteFormSheet), findsNothing);
      expect(quotes.reads - before, 1);
    });

    testWidgets('A 422 keeps the sheet, says the sentence and reads nothing', (WidgetTester tester) async {
      final _Edits edits = _Edits()..failWith = const ApiException(422, 'stage_same_end');
      final _Quotes quotes = await openWithPrice(tester, edits);
      final int before = quotes.reads;
      await _send(tester);
      expect(_sentence(kApiMessages['stage_same_end']!), findsOneWidget);
      expect(find.byType(QuoteFormSheet), findsOneWidget);
      expect(quotes.reads - before, 0);
      expect(_pressable(tester), isTrue, reason: 'nothing waits: it was not a meter');
    });

    testWidgets('A 429 keeps the sheet, says the sentence, reads NOTHING, and the send waits kMeterWait; nothing retries for the person',
        (WidgetTester tester) async {
      final _Edits edits = _Edits()..failWith = const ApiException(429, 'details_limit');
      final _Quotes quotes = await openWithPrice(tester, edits);
      final int before = quotes.reads;
      await _send(tester);
      expect(_sentence(kApiMessages['details_limit']!), findsOneWidget);
      expect(find.byType(QuoteFormSheet), findsOneWidget);
      expect(quotes.reads - before, 0, reason: 'a meter says nothing moved');
      expect(_pressable(tester), isFalse, reason: 'the send waits');
      await tester.pump(kMeterWait - const Duration(seconds: 2));
      expect(_pressable(tester), isFalse);
      await tester.pump(const Duration(seconds: 3));
      expect(_pressable(tester), isTrue);
      expect(edits.sent, isEmpty);
    });

    testWidgets('NO ANSWER after the write landed: the page reads BEFORE it speaks, finds «حدد السعر» done and says «تم الإرسال» '
        '(APP-FAIL-TIMEOUT)', (WidgetTester tester) async {
      final _Edits edits = _Edits()..landThenSilent = true;
      final _Quotes quotes = await openWithPrice(tester, edits);
      edits.onLand = (OfferPriceDraft d) => quotes.mine = _offer(price: d.price!, starts: '2026-12-01', ends: '2026-12-31');
      final int before = quotes.reads;
      await _send(tester);
      expect(quotes.reads - before, 1, reason: 'it read once: the door\'s own read, and no second one after the sheet (A-F6)');
      expect(find.text(kSentLine), findsOneWidget, reason: 'the offer shows what was sent: «تم الإرسال»');
      expect(find.text('تعذر حفظ ما كتبته، حاول مرة أخرى'), findsNothing);
      expect(find.byType(QuoteFormSheet), findsNothing, reason: 'the sheet closed');
      expect(edits.sent, hasLength(1), reason: 'sent once, not again');
    });

    testWidgets('NO ANSWER and nothing written: the read shows nothing sent, the failed sentence is said, the sheet stays',
        (WidgetTester tester) async {
      final _Edits edits = _Edits()..failWith = const ApiException(0, 'network');
      final _Quotes quotes = await openWithPrice(tester, edits);
      final int before = quotes.reads;
      await _send(tester);
      expect(quotes.reads - before, 1, reason: 'it read before it spoke');
      expect(_sentence(QuoteFailure.of(const ApiException(0, 'network')).sentence), findsOneWidget, reason: 'the failure\'s own sentence');
      expect(find.byType(QuoteFormSheet), findsOneWidget);
      expect(find.text(kSentLine), findsNothing);
    });

    testWidgets('THE VERY SAME SEND, refused, is not offered again over an offer that did not change (APP-RE-STUCK); a different body is',
        (WidgetTester tester) async {
      final _Edits edits = _Edits()..failWith = _conflict('round_open');
      final _Quotes quotes = await openWithPrice(tester, edits);
      await _send(tester);
      expect(find.byType(QuoteFormSheet), findsNothing);
      await tester.pump(const Duration(seconds: 5));
      edits.failWith = null;
      await _open(tester);
      await _typeIn(tester, _keyed('quote-total'), '150000');
      expect(_keyed('offerStuckLine'), findsOneWidget);
      expect(_text(tester, _keyed('offerStuckLine')), kStuckLine);
      expect(_pressable(tester), isFalse, reason: 'the same send against the same offer');
      await _typeIn(tester, _keyed('quote-total'), '160000');
      expect(_keyed('offerStuckLine'), findsNothing, reason: 'another body');
      expect(_pressable(tester), isTrue);
      expect(quotes.mine, isNotNull);
    });
  });

  // ------------------------------------------------------------------------------------------------ doors and locks

  group('where the door is, and where it is shut', () {
    testWidgets('APP-NAFATH: an account that has not verified is asked first and no sheet rises; verified, it opens',
        (WidgetTester tester) async {
      NafathConfig.debugSource = _Gate(true);
      final _Quotes quotes = _Quotes()..mine = _offer(price: 40000);
      final _Edits edits = _Edits();
      await _pump(tester, quotes, edits, verified: false);
      final Finder door = _keyed('offerPathSetPrice');
      await tester.scrollUntilVisible(door, 200);
      await tester.tap(door);
      await _frames(tester, 8);
      expect(find.byType(QuoteFormSheet), findsNothing, reason: 'no sheet before Nafath');
      expect(_keyed('nafathId'), findsOneWidget, reason: 'Nafath asks first');
      expect(edits.sent, isEmpty);
    });

    testWidgets('A PENDING OFFER ON AN OPEN PROJECT draws its door in the pseudo-step, and no lock line: «حدد السعر» where the price is owed', (WidgetTester tester) async {
      await _pump(tester, _Quotes()..mine = _offer(), _Edits());
      expect(_keyed('offerPathSetPrice'), findsOneWidget);
      expect(find.descendant(of: _keyed('offerPathSetPrice'), matching: find.text('حدد السعر')), findsOneWidget);
      expect(_keyed('offerPathLock'), findsNothing);
    });

    testWidgets('…and «حدد مواعيد التنفيذ» where only the PERIOD is owed on a priced offer, as the sheet it opens is called (B3 re-check B, NIT)',
        (WidgetTester tester) async {
      await _pump(tester, _Quotes()..mine = _offer(price: 40000), _Edits());
      expect(_keyed('offerPathSetPrice'), findsOneWidget);
      expect(find.descendant(of: _keyed('offerPathSetPrice'), matching: find.text('حدد مواعيد التنفيذ')), findsOneWidget);
      expect(find.descendant(of: _keyed('offerPathSetPrice'), matching: find.text('حدد السعر')), findsNothing);
      expect(_keyed('offerPathLock'), findsNothing);
    });

    for (final (String name, AskedService Function() row, String line) lock in <(String, AskedService Function(), String)>[
      ('closed', () => _row(status: 'closed'), kOfferProjectClosedLine),
      ('completed', () => _row(status: 'completed'), kOfferProjectClosedLine),
      ('taken down', () => _row(takenDown: true), kOfferProjectGoneLine),
      ('a customer the contractor blocked', () => _row(blocked: true), kOfferBlockedLine),
    ]) {
      testWidgets('APP-LOCK: the project is ${lock.$1}: the pseudo-step says why, in place of the button, and no sheet can rise',
          (WidgetTester tester) async {
        final _Quotes quotes = _Quotes()..mine = _offer(price: 40000);
        await _pump(tester, quotes, _Edits(), row: lock.$2());
        expect(find.byKey(const ValueKey<String>('offerPathSetPrice')), findsNothing, reason: 'no button');
        expect(_keyed('offerPathLock'), findsOneWidget);
        expect(find.descendant(of: _keyed('offerPathLock'), matching: find.text(lock.$3)), findsOneWidget);
      });
    }

    testWidgets('APP-LOCK for a length with no dates: its «حدد مواعيد التنفيذ» is the lock line on a closed project, the button on an '
        'open one', (WidgetTester tester) async {
      await _pump(tester, _Quotes()..mine = _offer(price: 40000, days: 21), _Edits(), row: _row(status: 'closed'));
      expect(_keyed('quoteSetDates'), findsNothing);
      expect(_keyed('quoteSetDatesLock'), findsOneWidget);
      await _pump(tester, _Quotes()..mine = _offer(price: 40000, days: 21), _Edits());
      expect(_keyed('quoteSetDates'), findsOneWidget);
      expect(_keyed('quoteSetDatesLock'), findsNothing);
    });

    testWidgets('NOTHING OWED, NO DOOR: a fully priced offer with its days draws no «حدد السعر» (and no pseudo-step) on an open project',
        (WidgetTester tester) async {
      await _pump(tester, _Quotes()..mine = _offer(price: 40000, starts: '2026-12-01', ends: '2026-12-31'), _Edits());
      expect(_keyed('offerPathSetPrice'), findsNothing);
      expect(_keyed('offerPathPending'), findsNothing);
      expect(_keyed('offerPathLock'), findsNothing);
    });

    for (final String status in <String>['approved', 'rejected', 'withdrawn']) {
      testWidgets('A $status offer, price blank, draws no «حدد السعر»', (WidgetTester tester) async {
        await _pump(tester, _Quotes()..mine = _offer(status: status), _Edits());
        expect(_keyed('offerPathSetPrice'), findsNothing);
        expect(_keyed('offerPathLock'), findsNothing);
      });
    }
  });

  // --------------------------------------------------------------------------------------------------------- layout

  group('the sheet fits (LY16, APP-SCALE)', () {
    for (final (double w, double scale) size in <(double, double)>[(320, 1.0), (320, 1.3), (360, 1.0), (360, 1.3)]) {
      testWidgets('width ${size.$1} at text ×${size.$2}: nothing overflows, over a priceless offer with milestones and parts, and over a '
          'length with no dates', (WidgetTester tester) async {
        for (final ServiceApplication offer in <ServiceApplication>[
          _offer(stages: _stages(days: 1)),
          _offer(price: 40000, days: 21, stages: _stages(days: 1)),
        ]) {
          final bool lengthOnly = offer.hasPrice;
          await _pump(tester, _Quotes()..mine = offer, _Edits(), size: Size(size.$1, 800), dpr: 1, textScale: size.$2);
          await _open(tester, dates: lengthOnly);
          await _pickDay(tester, 'quote-starts-on');
          expect(tester.takeException(), isNull, reason: 'no overflow at ${size.$1} × ${size.$2}');
          await tester.pumpWidget(const SizedBox());
          await tester.pump(const Duration(seconds: 5));
        }
      });
    }
  });

  // --------------------------------------------------------------------------------------------------------- the amount boxes at the phone's large text

  // offrw NUMBER-BOX-FIT (6 Dec 2026): a line's and a stage's amount box share their row (a line's name and its delete button; a stage's end date), and
  // at the phone's large text a box kept the caret's end in sight and scrolled the FRONT digits away, so «100,000,000» read as another number (from ×1.3
  // on both phones; at 360 dp ×2.0 even «25,000» was cut). Driven through the real «حدد السعر» sheet, both price modes, two phones, the user's text
  // changed with the sheet open, in the repo's face. What is asserted is what the LIVE field draws (offrw-plan/followups/boxfit/PLAN.md).
  group('every amount box draws its whole amount at the phone\'s large text (NUMBER-BOX-FIT)', () {
    for (final _Phone phone in _phones) {
      for (final String mode in <String>['parts', 'total']) {
        testWidgets('${phone.name}, «$mode»: each line and stage box holds «100,000,000» whole at ×1.0, ×1.3, ×1.5, ×2.0 and back; the total keeps '
            'its size; a line\'s amount goes under its name only at large text', (WidgetTester tester) async {
          await _fonts();
          addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
          final _Quotes quotes = _Quotes()
            ..mine = _offer(starts: '2026-12-01', ends: '2026-12-31', mode: mode, stages: _stages(ends: <String>['2026-12-10', '2026-12-31']));
          await _pump(tester, quotes, _Edits(), size: phone.size * phone.dpr, dpr: phone.dpr, textScale: null);
          await _open(tester);
          expect(_keyed('quote-total'), mode == 'total' ? findsOneWidget : findsNothing, reason: 'a total is typed in «$mode» only where it is the price');
          const List<String> boxes = <String>['quote-line-amount-0', 'quote-line-amount-1', 'stage-amount-0', 'stage-amount-1'];
          for (final String id in <String>[...boxes, if (mode == 'total') 'quote-total']) {
            await _typeIn(tester, _keyed(id), '100000000');
          }
          FocusManager.instance.primaryFocus?.unfocus();
          final Set<double> shrankAt = <double>{};
          final Set<double> stackedAt = <double>{};
          for (final double scale in _scales) {
            await _scale(tester, scale);
            for (final String id in boxes) {
              await tester.ensureVisible(_keyed(id));
              await tester.pumpAndSettle();
              expect(tester.widget<TextField>(_keyed(id)).controller!.text, '100,000,000', reason: '$id holds the ceiling at ×$scale');
              if (_expectWhole(tester, _keyed(id), base: 14 * phone.r, scale: scale, where: '«$mode» $id')) shrankAt.add(scale);
            }
            if (mode == 'total') {
              final Finder total = _keyed('quote-total');
              await tester.ensureVisible(total);
              await tester.pumpAndSettle();
              final EditableTextState state = tester.state<EditableTextState>(find.descendant(of: total, matching: find.byType(EditableText)));
              expect(state.widget.style.fontSize, 18 * phone.r, reason: 'the total keeps its 18.r at ×$scale: it has the sheet\'s width');
              expect(_editable(tester, total).maxScrollExtent, 0, reason: 'the total is whole at ×$scale');
            }
            expect(_stacked(tester, 1), _stacked(tester, 0), reason: 'both lines are laid out alike at ×$scale');
            if (_stacked(tester, 0)) {
              stackedAt.add(scale);
              for (final int i in <int>[0, 1]) {
                final Rect amount = tester.getRect(_keyed('quote-line-amount-$i'));
                final Rect name = tester.getRect(_keyed('quote-line-label-$i'));
                expect(amount.top, greaterThanOrEqualTo(name.bottom), reason: 'line $i\'s amount is under its name at ×$scale');
                expect(amount.width, greaterThan(name.width), reason: 'line $i\'s amount has the row\'s whole width at ×$scale, more than its name beside '
                    'the delete button (beside the name it had 4/9 of the row)');
              }
            }
          }
          expect(stackedAt.toList()..sort(), phone.stacks, reason: 'a line\'s amount goes under its name exactly where its 4/9 of the row cannot hold the ceiling even at '
              'the size ×1.0 draws, and never at ×1.0');
          expect(shrankAt, isNotEmpty, reason: 'somewhere a box sized its digits down to fit (the fit ran)');
        });
      }
    }

    testWidgets('a line stacked under its name (360x800, text ×1.3) is still removed by its own «حذف البند», and the other line stays', (WidgetTester tester) async {
      await _fonts();
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      tester.platformDispatcher.textScaleFactorTestValue = 1.3;
      final _Phone phone = _phones.last;
      final _Quotes quotes = _Quotes()..mine = _offer(starts: '2026-12-01', ends: '2026-12-31', mode: 'parts');
      await _pump(tester, quotes, _Edits(), size: phone.size * phone.dpr, dpr: phone.dpr, textScale: null);
      await _open(tester);
      expect(<String>[for (final int i in <int>[0, 1]) tester.widget<TextField>(_keyed('quote-line-label-$i')).controller!.text], <String>['المصنعية', 'المواد']);
      expect(<bool>[_stacked(tester, 0), _stacked(tester, 1)], <bool>[true, true], reason: 'both lines stacked');
      await _tap(tester, _keyed('quote-line-remove-0'));
      expect(_keyed('quote-line-label-1'), findsNothing, reason: 'one line left');
      expect(tester.widget<TextField>(_keyed('quote-line-label-0')).controller!.text, 'المواد', reason: 'the line removed is the one whose button was tapped');
      expect(_stacked(tester, 0), isTrue, reason: 'the line left is still stacked');
    });
  });
}
