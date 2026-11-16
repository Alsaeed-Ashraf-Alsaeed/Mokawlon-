// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «عروضي», DRAWN: its eight chips with their counts, the line under the chosen one, the order menu, and what a tap on
// each asks the server. The owner, 16 Nov 2026, first-hand: «in the offers page add closed , add a lof of filters like
// all, open, closed , acccepted , done , there should be all the filters … with each filter add the number of the offers
// there and the add sorting too and the default should be the latest». The page is pumped over a store that records
// every question it is asked and answers each chip with its own rows and the server's counts. Every word expected is
// written out here, never read from the page's code.
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/contractor_quotes.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/my_offer.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/ui/pages/my_offers_page.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160052';

/// The server's counts for this contractor, as D19's first page sends them.
const Map<String, int> _counts = <String, int>{
  'all': 9, 'active': 2, 'open': 1, 'accepted': 1, 'done': 1, 'notAccepted': 2, 'closed': 3, 'withdrawn': 1,
};

/// The chips' words, in order, and each one's count: written out.
const List<String> _labels = <String>['الكل', 'نشطة', 'مفتوحة', 'مقبولة', 'مكتملة', 'غير مقبولة', 'مغلقة', 'مسحوبة'];
const List<String> _wires = <String>['all', 'active', 'open', 'accepted', 'done', 'notAccepted', 'closed', 'withdrawn'];

/// One offer row as the API client builds it: the quote, its project's address and summary, and the chip.
PageRow _row(String id, String chip, String summary, {String status = 'pending'}) => PageRow(id: 'q-$id', data: <String, dynamic>{
      'contractorPhone': _me, 'contractorName': 'مقاول', 'status': status, 'message': 'عرض', 'price': 42000,
      'projectApiId': '01a0c1d2-0000-7000-8000-0000000000$id', 'date': '2026-11-1${id.substring(1)}T08:00:00.000Z',
      'projectSummary': summary, 'chip': chip,
    });

class _Quotes implements ContractorQuotes {
  /// Every question asked: «chip|order|from the top».
  final List<String> asked = <String>[];

  /// What each chip holds; a chip with no entry is empty.
  final Map<OfferFilter, List<PageRow>> byChip = <OfferFilter, List<PageRow>>{
    OfferFilter.all: <PageRow>[_row('01', 'open', 'تركيب مظلة سيارات'), _row('02', 'closed', 'ترميم دورة مياه')],
    OfferFilter.closed: <PageRow>[_row('02', 'closed', 'ترميم دورة مياه')],
  };

  @override
  Future<QueryPage> fetchMyOffers({
    required String contractorPhone,
    bool reset = false,
    OfferFilter filter = OfferFilter.all,
    OfferSort sort = OfferSort.latest,
  }) async {
    asked.add('${filter.wire}|${sort.wire}|$reset');
    return OffersPage(byChip[filter] ?? const <PageRow>[], exhausted: true, counts: reset ? OfferCounts.fromJson(_counts) : null);
  }

  @override
  Future<void> withdrawOffer(MyOffer offer) async {}
  @override
  Future<ServiceApplication?> fetchMyQuote(AskedService project, {required String contractorPhone}) async => null;
  @override
  Future<bool> fileQuote(AskedService project, ServiceApplication application) async => true;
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

Future<void> _frames(WidgetTester tester) async {
  for (int i = 0; i < 20; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// «عروضي» on a phone of [size] logical pixels at [ratio], text at [scale].
Future<_Quotes> _open(WidgetTester tester, {Size size = const Size(412, 915), double ratio = 2.625, double scale = 1}) async {
  tester.view
    ..physicalSize = Size(size.width * ratio, size.height * ratio)
    ..devicePixelRatio = ratio;
  addTearDown(tester.view.reset);
  final _Quotes quotes = _Quotes();
  final _Contractor users = _Contractor(quotes);
  addTearDown(users.close);
  // A fresh tree each time: a page kept from an earlier pump would keep the cubit its first build read.
  await tester.pumpWidget(const SizedBox());
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MediaQuery(
      data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(scale)),
      child: MaterialApp(
        home: BlocProvider<UsersCubit>.value(value: users, child: const MyOffersPage()),
      ),
    ),
  ));
  await _frames(tester);
  return quotes;
}

Finder _chip(String wire) => find.byKey(ValueKey<String>('offerChip:$wire'));

/// The chip scrolled into view (eight do not fit across a phone), then tapped: a tap that misses fails the test.
Future<void> _tapChip(WidgetTester tester, String wire) async {
  await tester.ensureVisible(_chip(wire));
  await _frames(tester);
  await tester.tap(_chip(wire));
  await _frames(tester);
}

void main() {
  setUp(() => WidgetController.hitTestWarningShouldBeFatal = true);
  tearDown(() => WidgetController.hitTestWarningShouldBeFatal = false);
  setUpAll(() async {
    // The real font, so Arabic measures as it does on a phone (the test font draws every glyph a full square).
    final ByteData font = ByteData.sublistView(File('assets/fonts/font.ttf').readAsBytesSync());
    for (final String family in <String>['font', 'Roboto']) {
      await (FontLoader(family)..addFont(Future<ByteData>.value(font))).load();
    }
  });

  testWidgets('THE EIGHT CHIPS, in the owner\'s words and this order, each with how many offers it holds; «الكل» chosen, '
      'the newest filed first, and the first question asks nothing else', (WidgetTester tester) async {
    final _Quotes quotes = await _open(tester);
    expect(quotes.asked.first, 'all|latest|true');
    double? lastRight;
    for (int i = 0; i < _labels.length; i++) {
      final Finder chip = _chip(_wires[i]);
      expect(find.descendant(of: chip, matching: find.text(_labels[i])), findsOneWidget, reason: _labels[i]);
      expect(find.descendant(of: chip, matching: find.text('${_counts[_wires[i]]}')), findsOneWidget, reason: 'the count of «${_labels[i]}»');
      // Right to left: each chip starts left of the one before it.
      final Rect at = tester.getRect(chip);
      if (lastRight != null) expect(at.right, lessThan(lastRight), reason: '«${_labels[i]}» after «${_labels[i - 1]}»');
      lastRight = at.left;
    }
    expect(find.descendant(of: _chip('accepted'), matching: find.byIcon(Icons.star_rounded)), findsOneWidget,
        reason: '«مقبولة», «the most important ones», carries the star');
    expect(tester.getSemantics(_chip('all')), isSemantics(isSelected: true, isButton: true, hasTapAction: true));
    expect(tester.getSemantics(_chip('open')), isSemantics(isSelected: false, isButton: true));
    expect(find.descendant(of: find.byKey(const ValueKey<String>('offersSort')), matching: find.text('الأحدث')), findsOneWidget);
    expect(find.text('كل عروضك على المشاريع'), findsOneWidget, reason: 'the line under «الكل»');
  });

  testWidgets('A TAP ON A CHIP asks the server for that chip from the top, keeps the order, says what the chip holds, and '
      'draws its offers; a waiting offer on a closed project says «مغلق» on its card', (WidgetTester tester) async {
    final _Quotes quotes = await _open(tester);
    expect(find.text('تركيب مظلة سيارات'), findsOneWidget, reason: 'CONTROL: «الكل» drew both');
    await _tapChip(tester, 'closed');
    expect(quotes.asked.last, 'closed|latest|true');
    expect(find.text('أُغلق المشروع قبل أن يقرر العميل'), findsOneWidget);
    expect(find.text('تركيب مظلة سيارات'), findsNothing);
    expect(find.text('ترميم دورة مياه'), findsOneWidget);
    final Finder pill = find.byKey(const ValueKey<String>('offerStatus:api:01a0c1d2-0000-7000-8000-000000000002'));
    expect(find.descendant(of: pill, matching: find.text('مغلق')), findsOneWidget);
    expect(find.descendant(of: pill, matching: find.text('قيد المراجعة')), findsNothing, reason: 'nobody will review an offer on a closed project');
    expect(find.descendant(of: _chip('closed'), matching: find.text('3')), findsOneWidget, reason: 'the counts stay every chip\'s');
  });

  testWidgets('AN EMPTY CHIP names itself', (WidgetTester tester) async {
    await _open(tester);
    await _tapChip(tester, 'done');
    expect(find.text('لا توجد عروض مكتملة'), findsOneWidget);
    await _tapChip(tester, 'accepted');
    expect(find.text('لا توجد عروض مقبولة بعد'), findsOneWidget);
  });

  testWidgets('THE ORDER MENU holds the four orders, the newest first the default; a pick asks the server from the top '
      'under the same chip', (WidgetTester tester) async {
    final _Quotes quotes = await _open(tester);
    await _tapChip(tester, 'closed');
    await tester.tap(find.byKey(const ValueKey<String>('offersSort')));
    await _frames(tester);
    for (final String word in <String>['الأقدم', 'الأعلى سعرًا', 'الأقل سعرًا']) {
      expect(find.text(word), findsOneWidget, reason: word);
    }
    expect(find.text('الأحدث'), findsNWidgets(2), reason: 'on the button and in the menu');
    await tester.tap(find.byKey(const ValueKey<String>('offersSort:priceLow')));
    await _frames(tester);
    expect(quotes.asked.last, 'closed|priceLow|true');
    expect(find.descendant(of: find.byKey(const ValueKey<String>('offersSort')), matching: find.text('الأقل سعرًا')), findsOneWidget);
  });

  testWidgets('ON A SMALL PHONE WITH LARGE TEXT the chips scroll sideways, nothing overflows, and the last chip is reached '
      'and taken', (WidgetTester tester) async {
    for (final double scale in <double>[1, 1.3, 2]) {
      final _Quotes quotes = await _open(tester, size: const Size(320, 568), ratio: 2, scale: scale);
      expect(tester.takeException(), isNull, reason: 'text at $scale');
      await _tapChip(tester, 'withdrawn');
      expect(quotes.asked.last, 'withdrawn|latest|true', reason: 'text at $scale');
      expect(tester.takeException(), isNull, reason: 'text at $scale, after the tap');
      final Rect screen = Offset.zero & const Size(320, 568);
      for (final String key in <String>['offersSort', 'offerChipHint']) {
        final Rect r = tester.getRect(find.byKey(ValueKey<String>(key)));
        expect(screen.contains(r.topLeft) && r.right <= screen.right + 0.01, isTrue, reason: '$key inside the screen at $scale');
      }
    }
  });
}
