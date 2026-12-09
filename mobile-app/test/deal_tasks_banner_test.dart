// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE DEAL BANNER AT THE TOP OF THE SHELL (S-H; owner, 12 Nov 2026: "a banner on top that is always there, outside the chat too"),
// DRAWN: what it says for a question and for a rating, what its buttons send and to which deal, what a refusal says, that the rating
// sheet it opens rates the deal it was opened for, the room it takes at the top and that the tabs below keep their state when it
// comes and goes, and a phone's width at a large text size. A recorded call is not a drawn result: every assertion about words is on
// the screen.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/deal_tasks.dart';
import 'package:real_state/data/api/deals_api.dart';
import 'package:real_state/ui/widgets/deals/deal_tasks_banner.dart';

import 'deal_tasks_support.dart';

Finder _key(String k) => find.byKey(ValueKey<String>(k));
bool _enabled(WidgetTester tester, String key) {
  final Widget w = tester.widget(_key(key));
  if (w is ElevatedButton) return w.onPressed != null;
  if (w is OutlinedButton) return w.onPressed != null;
  throw StateError('$key is not a button');
}

void main() {
  late FakeTaskReads reads;
  late FakeDealStore store;
  late DealTasks tasks;

  setUp(() {
    reads = FakeTaskReads();
    store = FakeDealStore();
    tasks = DealTasks(reads.read, store);
  });

  Future<void> pump(
    WidgetTester tester, {
    double width = 360,
    double textScale = 1,
    double topInset = 0,
    Widget? below,
    void Function(BuildContext, String)? openChat,
  }) async {
    tester.view.physicalSize = Size(width * 3, 2400);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        builder: (BuildContext context, Widget? child) => MediaQuery(
          data: MediaQuery.of(context).copyWith(
            textScaler: TextScaler.linear(textScale),
            padding: EdgeInsets.only(top: topInset),
            viewPadding: EdgeInsets.only(top: topInset),
          ),
          child: Directionality(textDirection: TextDirection.rtl, child: child!),
        ),
        home: Scaffold(body: DealTasksFrame(tasks: tasks, openChat: openChat, child: below ?? const SizedBox.expand())),
      ),
    ));
    await tester.pump();
  }

  /// The list as the server holds it, read once into the banner before it is drawn.
  Future<void> serve(WidgetTester tester, DealTasksData data) async {
    reads.next = data;
    await tester.runAsync(tasks.refresh);
    await tester.pump();
  }

  group('what it says', () {
    testWidgets('nothing waits: no banner at all', (WidgetTester tester) async {
      await pump(tester);
      expect(_key('dealTaskBanner'), findsNothing);
    });

    testWidgets('A QUESTION: «هل أخذت العقار …؟», why it is asked, yes and no, and no count while it is alone', (WidgetTester tester) async {
      await pump(tester);
      await serve(tester, dataOf(ask: <String>['d-1']));
      expect(_key('dealTaskBanner'), findsOneWidget);
      expect(find.text('هل أخذت العقار «شقة للإيجار في حي الملقا»؟'), findsOneWidget);
      expect(find.text('الناشر ينتظر ردك على طلب التأكيد'), findsOneWidget);
      expect(find.text('نعم، أخذت العقار'), findsOneWidget);
      expect(find.text('لا'), findsOneWidget);
      expect(_key('dealTaskRate'), findsNothing);
      expect(_key('dealTaskMore'), findsNothing);
      expect(_enabled(tester, 'dealTaskYes'), isTrue);
      expect(_enabled(tester, 'dealTaskNo'), isTrue);
    });

    testWidgets('a question about a good says «السلعة», not «العقار»', (WidgetTester tester) async {
      await pump(tester);
      await serve(tester, DealTasksData(toAnswer: <DealTask>[taskOf('d-1', thing: DealThing.good, title: 'ثلاجة سامسونج')]));
      expect(find.text('هل أخذت السلعة «ثلاجة سامسونج»؟'), findsOneWidget);
      expect(find.text('نعم، أخذت السلعة'), findsOneWidget);
      expect(find.text('نعم، أخذت العقار'), findsNothing);
    });

    // goods B10, the rent half (RT2): a rental is asked as a rental, as the strip and the server's notice ask it (0561).
    testWidgets('a question about a RENTAL says «هل استأجرت السلعة …؟» and «نعم، استأجرت السلعة»', (WidgetTester tester) async {
      await pump(tester);
      await serve(tester, DealTasksData(toAnswer: <DealTask>[taskOf('d-1', thing: DealThing.good, title: 'حفارة كاتربيلر', rent: true)]));
      expect(find.text('هل استأجرت السلعة «حفارة كاتربيلر»؟'), findsOneWidget);
      expect(find.text('نعم، استأجرت السلعة'), findsOneWidget);
      expect(find.text('هل أخذت السلعة «حفارة كاتربيلر»؟'), findsNothing);
      expect(find.text('نعم، أخذت السلعة'), findsNothing);
    });

    // goods B10, the wanted half (0568; goods/wanted/PLAN.md §6, §1.3): a wanted post's supplier is asked «هل لبّيت الطلب …؟», and the line
    // under it says what the one-tap yes does, as the strip and the chat's dialog do; its customer is asked to rate «من لبّى طلب …».
    testWidgets('a question about a WANTED POST says «هل لبّيت الطلب …؟», what the yes does, and «نعم، لبّيت الطلب»', (WidgetTester tester) async {
      await pump(tester);
      await serve(tester, DealTasksData(toAnswer: <DealTask>[
        DealTask(dealId: 'd-1', thing: DealThing.good, title: 'مطلوب أسمنت مقاوم', threadId: 'chat-1', at: DateTime.utc(2026, 12, 9, 10), wish: true),
      ]));
      expect(find.text('هل لبّيت الطلب «مطلوب أسمنت مقاوم»؟'), findsOneWidget);
      expect(tester.widget<Text>(_key('dealTaskNote')).data, 'تأكيدك يُغلق طلبه نهائيًا ويتيح له تقييمك.');
      expect(find.text('الناشر ينتظر ردك على طلب التأكيد'), findsNothing);
      expect(find.text('نعم، لبّيت الطلب'), findsOneWidget);
    });

    testWidgets('CONTROL: a sale\'s and a rental\'s question keep «الناشر ينتظر ردك على طلب التأكيد»', (WidgetTester tester) async {
      for (final bool rent in <bool>[false, true]) {
        await pump(tester);
        await serve(tester, DealTasksData(toAnswer: <DealTask>[taskOf('d-1', thing: DealThing.good, title: 'حفارة كاتربيلر', rent: rent)]));
        expect(tester.widget<Text>(_key('dealTaskNote')).data, 'الناشر ينتظر ردك على طلب التأكيد', reason: 'rent: $rent');
      }
    });

    testWidgets('a WANTED POST to rate: its customer is asked «قيّم من لبّى طلب «…»»', (WidgetTester tester) async {
      await pump(tester);
      await serve(tester, DealTasksData(toRate: <DealTask>[
        DealTask(dealId: 'd-1', thing: DealThing.good, title: 'مطلوب أسمنت مقاوم', threadId: 'chat-1', at: DateTime.utc(2026, 12, 9, 10), wish: true),
      ]));
      expect(find.text('قيّم من لبّى طلب «مطلوب أسمنت مقاوم»'), findsOneWidget);
      expect(find.textContaining('ناشر'), findsNothing);
    });

    // goods PT2b (partial plan §3.2): a good's deal that says how much it takes asks about that amount, accusative after «أخذت» (1 and 2
    // are the counts whose words change with the case: acc «كيسًا واحدًا», «كيسين»; nom «كيس واحد», «كيسان»), and its yes says
    // «نعم، هذا صحيح». Written out by hand.
    testWidgets('A GOOD\'S AMOUNT: «هل أخذت 120 كيسًا من «…»؟», its own yes, and with no title the amount alone', (WidgetTester tester) async {
      DealTask sacks(double q, {String title = 'أسمنت', String? unitKey = 'كيس', String? unitRaw}) => DealTask(
          dealId: 'd-1', thing: DealThing.good, title: title, threadId: 'chat-1', at: DateTime.utc(2026, 12, 8, 10),
          quantity: q, unitKey: unitKey, unitRaw: unitRaw);
      final List<(DealTask, String)> cases = <(DealTask, String)>[
        (sacks(120), 'هل أخذت 120\u00A0كيسًا من «أسمنت»؟'),
        (sacks(1), 'هل أخذت كيسًا واحدًا من «أسمنت»؟'),
        (sacks(2), 'هل أخذت كيسين من «أسمنت»؟'),
        (sacks(120, title: ''), 'هل أخذت 120\u00A0كيسًا؟'),
        (sacks(12, title: 'عصير', unitKey: null, unitRaw: 'كرتونة'), 'هل أخذت 12\u00A0كرتونة من «عصير»؟'),
      ];
      for (final (DealTask task, String asked) in cases) {
        await pump(tester);
        await serve(tester, DealTasksData(toAnswer: <DealTask>[task]));
        expect(find.text(asked), findsOneWidget, reason: asked);
        expect(find.descendant(of: _key('dealTaskYes'), matching: find.text('نعم، هذا صحيح')), findsOneWidget, reason: asked);
        expect(find.textContaining('السلعة'), findsNothing, reason: 'the amount stands where «السلعة» stood: $asked');
      }
    });

    testWidgets('a row with no title asks the question without the quotes', (WidgetTester tester) async {
      await pump(tester);
      await serve(tester, DealTasksData(toAnswer: <DealTask>[taskOf('d-1', title: '')]));
      expect(find.text('هل أخذت العقار؟'), findsOneWidget);
    });

    testWidgets('A RATING: «قيّم ناشر …», the note the strip carries, and «قيّم»; no yes and no', (WidgetTester tester) async {
      await pump(tester);
      await serve(tester, dataOf(rate: <String>['r-1']));
      expect(find.text('قيّم ناشر «شقة للإيجار في حي الملقا»'), findsOneWidget);
      expect(find.text('تقييمك يظهر للجميع ويساعدهم على اختيار من يتعاملون معه'), findsOneWidget);
      expect(find.text('قيّم'), findsOneWidget);
      expect(_key('dealTaskYes'), findsNothing);
      expect(_key('dealTaskNo'), findsNothing);
      expect(_key('dealTaskMore'), findsNothing);
    });

    testWidgets('a rating of an advert with no title names the advert, not an empty pair of quotes', (WidgetTester tester) async {
      await pump(tester);
      await serve(tester, DealTasksData(toRate: <DealTask>[taskOf('r-1', title: '')]));
      expect(find.text('قيّم ناشر الإعلان'), findsOneWidget);
    });

    testWidgets('the question comes first, and the others are counted behind it: «+2 أخرى»', (WidgetTester tester) async {
      await pump(tester);
      await serve(tester, dataOf(ask: <String>['d-1'], rate: <String>['r-1', 'r-2']));
      expect(_key('dealTaskYes'), findsOneWidget, reason: 'the question, not the rating');
      expect(_key('dealTaskRate'), findsNothing);
      expect(find.text('+2 أخرى'), findsOneWidget);
    });

    testWidgets('two ratings: the first is drawn and one more is counted', (WidgetTester tester) async {
      await pump(tester);
      await serve(tester, dataOf(rate: <String>['r-1', 'r-2']));
      expect(_key('dealTaskRate'), findsOneWidget);
      expect(find.text('+1 أخرى'), findsOneWidget);
    });
  });

  group('what its buttons do', () {
    testWidgets('«نعم»: the answer goes to the deal asked about; the question leaves, and the rating it opens takes its place', (WidgetTester tester) async {
      await pump(tester);
      await serve(tester, dataOf(ask: <String>['d-1']));
      reads.next = dataOf(rate: <String>['d-1']);
      await tester.tap(_key('dealTaskYes'));
      await tester.runAsync(settle);
      await tester.pump();
      expect(store.calls, <String>['answer d-1 true']);
      expect(_key('dealTaskYes'), findsNothing);
      expect(find.text('قيّم ناشر «شقة للإيجار في حي الملقا»'), findsOneWidget, reason: 'asked to rate as soon as the server lists it');
      expect(_key('dealTaskRate'), findsOneWidget);
    });

    testWidgets('«لا»: a refusal goes to the deal asked about, and the banner goes when nothing else waits', (WidgetTester tester) async {
      await pump(tester);
      await serve(tester, dataOf(ask: <String>['d-1']));
      reads.next = const DealTasksData();
      await tester.tap(_key('dealTaskNo'));
      await tester.runAsync(settle);
      await tester.pump();
      expect(store.calls, <String>['answer d-1 false']);
      expect(_key('dealTaskBanner'), findsNothing);
    });

    testWidgets('while a call is on its way both buttons are off, and they are back when it is done', (WidgetTester tester) async {
      await pump(tester);
      await serve(tester, dataOf(ask: <String>['d-1', 'd-2']));
      store.gate = Completer<Deal>();
      await tester.tap(_key('dealTaskYes'));
      await tester.pump();
      expect(_enabled(tester, 'dealTaskYes'), isFalse);
      expect(_enabled(tester, 'dealTaskNo'), isFalse);
      reads.next = dataOf(ask: <String>['d-2']);
      store.gate!.complete(dealOf('d-1'));
      await tester.runAsync(settle);
      await tester.pump();
      expect(_enabled(tester, 'dealTaskYes'), isTrue);
      expect(store.calls, <String>['answer d-1 true']);
    });

    testWidgets('a refusal is said once, in the strip\'s words, and the row stays until the server says it is gone', (WidgetTester tester) async {
      await pump(tester);
      await serve(tester, dataOf(ask: <String>['d-1']));
      store.fails = const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'voided'});
      await tester.tap(_key('dealTaskYes'));
      await tester.pump();
      await tester.pump();
      expect(find.text('هذا الإعلان لم يعد منشورًا، فأُلغي طلب التأكيد'), findsOneWidget);
      expect(_key('dealTaskYes'), findsOneWidget, reason: 'the read after it still lists the row');
    });

    testWidgets('a tap on the question opens the chat of the row', (WidgetTester tester) async {
      final List<String> opened = <String>[];
      await pump(tester, openChat: (BuildContext _, String thread) => opened.add(thread));
      reads.next = DealTasksData(toAnswer: <DealTask>[taskOf('d-1', thread: 't-9')]);
      await tester.runAsync(tasks.refresh);
      await tester.pump();
      await tester.tap(_key('dealTaskTitle'));
      expect(opened, <String>['t-9']);
    });

    testWidgets('a tap on the rating\'s words opens the chat of that row', (WidgetTester tester) async {
      final List<String> opened = <String>[];
      await pump(tester, openChat: (BuildContext _, String thread) => opened.add(thread));
      reads.next = DealTasksData(toRate: <DealTask>[taskOf('r-1', thread: 't-5')]);
      await tester.runAsync(tasks.refresh);
      await tester.pump();
      await tester.tap(_key('dealTaskTitle'));
      expect(opened, <String>['t-5']);
    });
  });

  group('the rating sheet', () {
    Future<void> openSheet(WidgetTester tester) async {
      await tester.tap(_key('dealTaskRate'));
      await tester.pumpAndSettle();
      expect(_key('dealReviewSheet'), findsOneWidget);
    }

    testWidgets('«قيّم» opens the sheet for the publisher of the advert; stars and words are sent to that deal, thanked, and the banner goes',
        (WidgetTester tester) async {
      await pump(tester);
      await serve(tester, dataOf(rate: <String>['r-1']));
      await openSheet(tester);
      expect(find.text('قيّم ناشر «شقة للإيجار في حي الملقا»'), findsNWidgets(2), reason: 'the banner\'s line and the sheet\'s title');
      expect(tester.widget<ElevatedButton>(_key('dealReviewSend')).onPressed, isNull, reason: 'no star yet');
      await tester.tap(find.byIcon(Icons.star_border_rounded).at(3));
      await tester.pump();
      await tester.enterText(_key('dealReviewBody'), '  تعامل راقٍ والتزام بالموعد  ');
      reads.next = const DealTasksData();
      await tester.tap(_key('dealReviewSend'));
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(store.calls, <String>['review r-1 4.0 تعامل راقٍ والتزام بالموعد']);
      expect(find.text('شكرًا، تم تسجيل تقييمك'), findsOneWidget, reason: 'said even though the banner it came from is gone');
      expect(_key('dealTaskBanner'), findsNothing);
    });

    testWidgets('a sheet put away sends nothing and the banner stays', (WidgetTester tester) async {
      await pump(tester);
      await serve(tester, dataOf(rate: <String>['r-1']));
      await openSheet(tester);
      await tester.tapAt(const Offset(20, 40));
      await tester.pumpAndSettle();
      expect(store.calls, isEmpty);
      expect(_key('dealTaskRate'), findsOneWidget);
    });

    testWidgets('THE SHEET RATES THE DEAL IT WAS OPENED FOR: a newer row put first meanwhile does not take the rating', (WidgetTester tester) async {
      await pump(tester);
      await serve(tester, dataOf(rate: <String>['r-1']));
      await openSheet(tester);
      await tester.tap(find.byIcon(Icons.star_border_rounded).at(2));
      await tester.pump();
      // Another deal is confirmed while the sheet is open, and the read puts it in front.
      reads.next = dataOf(rate: <String>['r-0', 'r-1']);
      await tester.runAsync(tasks.refresh);
      await tester.tap(_key('dealReviewSend'));
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(store.calls, <String>['review r-1 3.0 '], reason: 'to the deal the sheet was opened for, not to the one now first');
    });

    testWidgets('a deal the server no longer lists is not rated: nothing is sent and the person is told', (WidgetTester tester) async {
      await pump(tester);
      await serve(tester, dataOf(rate: <String>['r-1']));
      await openSheet(tester);
      await tester.tap(find.byIcon(Icons.star_border_rounded).at(2));
      await tester.pump();
      reads.next = dataOf(rate: <String>['r-2']); // r-1 was rated on another phone
      await tester.runAsync(tasks.refresh);
      await tester.tap(_key('dealReviewSend'));
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(store.calls, isEmpty, reason: 'not to r-1, and not to r-2');
      expect(find.text(kDealTaskGone), findsOneWidget);
      expect(find.text('شكرًا، تم تسجيل تقييمك'), findsNothing);
    });

    testWidgets('a refusal of the rating is said in the strip\'s words', (WidgetTester tester) async {
      await pump(tester);
      await serve(tester, dataOf(rate: <String>['r-1']));
      await openSheet(tester);
      await tester.tap(find.byIcon(Icons.star_border_rounded).at(4));
      await tester.pump();
      store.fails = const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'already_rated'});
      await tester.tap(_key('dealReviewSend'));
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(find.text('سبق تقييم هذا العقار، ولا يمكن تقييمه مرة أخرى'), findsOneWidget);
    });

    testWidgets('while the rating is on its way «قيّم» is off: the person cannot open a second sheet that would be sent to nobody', (WidgetTester tester) async {
      await pump(tester);
      await serve(tester, dataOf(rate: <String>['r-1', 'r-2']));
      await openSheet(tester);
      await tester.tap(find.byIcon(Icons.star_border_rounded).at(3));
      await tester.pump();
      store.gate = Completer<Deal>();
      await tester.tap(_key('dealReviewSend'));
      await tester.pumpAndSettle();
      expect(store.calls, <String>['review r-1 4.0 ']);
      expect(_enabled(tester, 'dealTaskRate'), isFalse);
      reads.next = dataOf(rate: <String>['r-2']);
      store.gate!.complete(dealOf('r-1'));
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(_enabled(tester, 'dealTaskRate'), isTrue, reason: 'back when the call is done, for the next row');
    });

    testWidgets('the thanks is said even if the box was closed and the page the banner was on left while the rating was on its way',
        (WidgetTester tester) async {
      await pump(tester);
      await serve(tester, dataOf(rate: <String>['r-1']));
      await openSheet(tester);
      await tester.tap(find.byIcon(Icons.star_border_rounded).at(3));
      await tester.pump();
      store.gate = Completer<Deal>();
      await tester.tap(_key('dealReviewSend'));
      await tester.pumpAndSettle();
      expect(_key('dealReviewSheet'), findsOneWidget, reason: 'the box waits for its send (the ratings audit, 16 Nov 2026)');
      tester.state<NavigatorState>(find.byType(Navigator)).pop();
      await tester.pumpAndSettle();
      expect(_key('dealReviewSheet'), findsNothing, reason: 'CONTROL: the box closed while its send was out');
      tester
          .state<NavigatorState>(find.byType(Navigator))
          .pushReplacement(MaterialPageRoute<void>(builder: (BuildContext _) => const Scaffold(body: Text('صفحة أخرى'))));
      await tester.pumpAndSettle();
      expect(_key('dealTaskBanner'), findsNothing, reason: 'the page it was on is gone');
      reads.next = const DealTasksData();
      store.gate!.complete(dealOf('r-1'));
      await tester.runAsync(settle);
      await tester.pumpAndSettle();
      expect(find.text('شكرًا، تم تسجيل تقييمك'), findsOneWidget);
    });
  });

  group('the room it takes', () {
    /// A page below whose state counts taps and which writes the top inset it was given.
    Widget probe() => const _Probe();

    testWidgets('it sits under the status bar, and the tabs below are told that inset is taken while it shows, and given it back when it goes',
        (WidgetTester tester) async {
      await pump(tester, topInset: 24, below: probe());
      expect(find.text('inset 24.0'), findsOneWidget, reason: 'no banner: the page keeps its own inset');
      await serve(tester, dataOf(ask: <String>['d-1']));
      expect(find.text('inset 0.0'), findsOneWidget, reason: 'the banner took it');
      expect(tester.getTopLeft(_key('dealTaskTitle')).dy, greaterThanOrEqualTo(24), reason: 'the banner\'s words start under the status bar');
      reads.next = const DealTasksData();
      await tester.runAsync(tasks.refresh);
      await tester.pump();
      expect(find.text('inset 24.0'), findsOneWidget);
    });

    testWidgets('the page below keeps its state when the banner comes and goes', (WidgetTester tester) async {
      await pump(tester, below: probe());
      await tester.tap(find.byKey(const ValueKey<String>('probeTap')));
      await tester.tap(find.byKey(const ValueKey<String>('probeTap')));
      await tester.pump();
      expect(find.text('taps 2'), findsOneWidget);
      await serve(tester, dataOf(ask: <String>['d-1']));
      expect(find.text('taps 2'), findsOneWidget, reason: 'not rebuilt from scratch');
      reads.next = const DealTasksData();
      await tester.runAsync(tasks.refresh);
      await tester.pump();
      expect(find.text('taps 2'), findsOneWidget);
    });

    testWidgets('the banner never covers the page: the page is drawn below it', (WidgetTester tester) async {
      await pump(tester, below: probe());
      await serve(tester, dataOf(ask: <String>['d-1']));
      final double bannerBottom = tester.getBottomLeft(_key('dealTaskBanner')).dy;
      expect(tester.getTopLeft(find.byKey(const ValueKey<String>('probeTap'))).dy, greaterThanOrEqualTo(bannerBottom));
    });
  });

  // The owner, 14 Nov 2026, first-hand: «when we display a banner on the top to rate or to confirm a listing is taken you have to
  // add a dismiss button that removes it and once the page reload you have to show it again».
  group('the ×', () {
    testWidgets('the × hides the question: nothing is answered, the row is kept, and the page below has the status bar again',
        (WidgetTester tester) async {
      await pump(tester, topInset: 24, below: const _Probe());
      await serve(tester, dataOf(ask: <String>['d-1']));
      expect(find.text('inset 0.0'), findsOneWidget, reason: 'CONTROL: the banner took the status bar\'s room');
      expect(find.byTooltip(kDealTaskDismiss), findsOneWidget, reason: 'the × says what it does');
      await tester.tap(_key('dealTaskDismiss'));
      await tester.pump();
      expect(_key('dealTaskBanner'), findsNothing);
      expect(find.text('inset 24.0'), findsOneWidget, reason: 'given back to the page below');
      expect(store.calls, isEmpty, reason: 'the × answers nothing');
      expect(tasks.data.first?.dealId, 'd-1', reason: 'the row is kept, for the next read to show');
    });

    testWidgets('the next read shows it again: the same question, its buttons on', (WidgetTester tester) async {
      await pump(tester);
      await serve(tester, dataOf(ask: <String>['d-1']));
      await tester.tap(_key('dealTaskDismiss'));
      await tester.pump();
      expect(_key('dealTaskBanner'), findsNothing, reason: 'CONTROL: closed');
      await serve(tester, dataOf(ask: <String>['d-1']));
      expect(_key('dealTaskBanner'), findsOneWidget);
      expect(_enabled(tester, 'dealTaskYes'), isTrue);
    });

    testWidgets('a read that fails shows it again too: the page was read again, and the row is still there', (WidgetTester tester) async {
      await pump(tester);
      await serve(tester, dataOf(ask: <String>['d-1']));
      await tester.tap(_key('dealTaskDismiss'));
      await tester.pump();
      expect(_key('dealTaskBanner'), findsNothing, reason: 'CONTROL: closed');
      reads.fails = Exception('offline');
      await tester.runAsync(tasks.refresh);
      await tester.pump();
      expect(_key('dealTaskBanner'), findsOneWidget);
    });

    testWidgets('the rating closes the same way, sends nothing, and comes back on the next read', (WidgetTester tester) async {
      await pump(tester);
      await serve(tester, dataOf(rate: <String>['r-1']));
      expect(_key('dealTaskRate'), findsOneWidget, reason: 'CONTROL: the rating is drawn');
      await tester.tap(_key('dealTaskDismiss'));
      await tester.pump();
      expect(_key('dealTaskBanner'), findsNothing);
      expect(store.calls, isEmpty);
      await serve(tester, dataOf(rate: <String>['r-1']));
      expect(_key('dealTaskRate'), findsOneWidget);
    });

    testWidgets('closed for one account is not closed for the next: after a sign-out the next account\'s banner shows',
        (WidgetTester tester) async {
      await pump(tester);
      await serve(tester, dataOf(ask: <String>['d-1']));
      await tester.tap(_key('dealTaskDismiss'));
      await tester.pump();
      tasks.clear();
      await serve(tester, dataOf(ask: <String>['d-2']));
      expect(_key('dealTaskBanner'), findsOneWidget);
    });
  });

  group('a phone\'s width at a large text size', () {
    for (final double width in <double>[320, 360]) {
      for (final double scale in <double>[1, 1.6]) {
        testWidgets('the question: $width wide, text x$scale, no overflow', (WidgetTester tester) async {
          await pump(tester, width: width, textScale: scale);
          await serve(
              tester,
              DealTasksData(toAnswer: <DealTask>[taskOf('d-1', title: 'شقة فاخرة للإيجار في حي الملقا بالرياض قرب المدارس والخدمات')], toRate: <DealTask>[taskOf('r-1'), taskOf('r-2')]));
          expect(_key('dealTaskYes'), findsOneWidget);
          expect(tester.takeException(), isNull);
        });

        testWidgets('a good\'s amount: $width wide, text x$scale, no overflow', (WidgetTester tester) async {
          await pump(tester, width: width, textScale: scale);
          await serve(
              tester,
              DealTasksData(toAnswer: <DealTask>[
                DealTask(
                    dealId: 'd-1', thing: DealThing.good, title: 'أسمنت بورتلاندي مقاوم للأملاح من مصنع اليمامة بالرياض', threadId: 'chat-1',
                    at: DateTime.utc(2026, 12, 8, 10), quantity: 999999999999.999, unitKey: 'طن'),
              ], toRate: <DealTask>[taskOf('r-1')]));
          expect(_key('dealTaskYes'), findsOneWidget);
          expect(tester.takeException(), isNull);
        });

        testWidgets('the rating: $width wide, text x$scale, no overflow', (WidgetTester tester) async {
          await pump(tester, width: width, textScale: scale);
          await serve(tester, DealTasksData(toRate: <DealTask>[taskOf('r-1', title: 'شقة فاخرة للإيجار في حي الملقا بالرياض قرب المدارس والخدمات'), taskOf('r-2')]));
          expect(_key('dealTaskRate'), findsOneWidget);
          expect(tester.takeException(), isNull);
        });
      }
    }
  });
}

/// A page that counts taps (state to keep) and writes the top inset it is given.
class _Probe extends StatefulWidget {
  const _Probe();

  @override
  State<_Probe> createState() => _ProbeState();
}

class _ProbeState extends State<_Probe> {
  int taps = 0;

  @override
  Widget build(BuildContext context) {
    return Column(
      children: <Widget>[
        Text('inset ${MediaQuery.paddingOf(context).top}'),
        GestureDetector(key: const ValueKey<String>('probeTap'), onTap: () => setState(() => taps++), child: Text('taps $taps')),
      ],
    );
  }
}
