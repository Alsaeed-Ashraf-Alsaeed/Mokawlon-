// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The ratings audit (the owner, 16 Nov 2026, first-hand: «check the ratings whole system end to end … tell me if all is
// perfect», then «1-a , fix them all the best way possivble»). Each test here was a defect the audit proved:
//  * a box whose send failed threw away what the person wrote (it closed before the write): every rating and reply box now
//    sends from itself, says a failure inside itself, keeps the words, and closes only on a send that is done;
//  * a second tap while a send was out could send again: the button is off while one is out;
//  * the reply box overflowed on a small phone with large text and the keyboard up: it scrolls;
//  * the line under a kind's tab ran past the edge: it shortens;
//  * a quiet read again cut a long list back to twenty: it reads back as far as the list had been read;
//  * a tab read before another was read again stayed behind its own count: it is read again when chosen;
//  * offer counts said «5 عرض», «11 عروض»: Arabic number agreement at every count.
import 'dart:async';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart' show ApiException;
import 'package:real_state/data/api/my_ratings_api.dart';
import 'package:real_state/data/models/rate__model.dart' show RateModel;
import 'package:real_state/logic/listings_cubit/listings_cubit.dart' show ListingsCubit;
import 'package:real_state/logic/ratings_cubit/ratings_cubit.dart';
import 'package:real_state/ui/pages/ratings_page.dart';
import 'package:real_state/ui/widgets/chat/deal_review_sheet.dart';
import 'package:real_state/ui/widgets/project_card.dart' show offersCountLabel;
import 'package:real_state/ui/widgets/reviews/review_widgets.dart';

RatingItem _item(RatingKind kind, String id, {String body = '', String reply = ''}) => RatingItem(
      kind: kind,
      id: id,
      thingId: 't-$id',
      title: 'عنوان $id',
      rate: 4.5,
      body: body,
      writtenAt: DateTime.utc(2026, 11, 12, 10),
      reply: reply,
      repliedAt: reply.isEmpty ? null : DateTime.utc(2026, 11, 12, 12),
      raterName: 'ناصر عبدالله القحطاني',
    );

RatingsSummary _sum(int p, int h, int g) => RatingsSummary(
      overall: KindRating(count: p + h + g, avg: 4.5),
      project: p == 0 ? KindRating.none : KindRating(count: p, avg: 4.5),
      property: h == 0 ? KindRating.none : KindRating(count: h, avg: 4.5),
      good: g == 0 ? KindRating.none : KindRating(count: g, avg: 4.5),
    );

/// Twenty a page, cursors are offsets, as the server pages: every call is recorded.
class _Store implements MyRatingsStore {
  _Store(this.all, {required this.summary});

  List<RatingItem> all;
  RatingsSummary summary;
  final List<String> calls = <String>[];

  /// Answers to the next replies, in order: an error to throw, or null to take it. Empty: taken.
  final List<Object?> replies = <Object?>[];

  /// Holds the next reply until completed.
  Completer<void>? hold;

  /// The page after the first fails while set.
  bool failFurther = false;

  @override
  Future<RatingsRead> page({RatingKind? kind, String? cursor}) async {
    calls.add('page ${kind?.wire ?? 'all'} ${cursor ?? '-'}');
    if (cursor != null && failFurther) throw const ApiException(0, 'network');
    final List<RatingItem> rows = <RatingItem>[for (final RatingItem i in all) if (kind == null || i.kind == kind) i];
    final int from = cursor == null ? 0 : int.parse(cursor);
    return RatingsRead(summary: summary, items: rows.skip(from).take(20).toList(), next: from + 20 < rows.length ? '${from + 20}' : null);
  }

  @override
  Future<DateTime> reply(RatingItem item, String text) async {
    calls.add('reply ${item.id} $text');
    final Completer<void>? h = hold;
    if (h != null) await h.future;
    final Object? answer = replies.isEmpty ? null : replies.removeAt(0);
    if (answer != null) throw answer;
    return DateTime.utc(2026, 11, 13);
  }
}

Widget _app(Widget home, {double scale = 1, double inset = 0}) => ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        builder: (BuildContext c, Widget? child) => Directionality(
          textDirection: TextDirection.rtl,
          child: MediaQuery(
            data: MediaQuery.of(c).copyWith(textScaler: TextScaler.linear(scale), viewInsets: EdgeInsets.only(bottom: inset)),
            child: child!,
          ),
        ),
        home: home,
      ),
    );

void _phone(WidgetTester tester, {double w = 320, double h = 568}) {
  tester.view.physicalSize = Size(w, h);
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
}

/// Every overflow the frames reported, emptied.
List<String> _overflows(WidgetTester tester) {
  final List<String> out = <String>[];
  Object? e;
  while ((e = tester.takeException()) != null) {
    out.add(e.toString().split('\n').first);
  }
  return out;
}


String _boxText(WidgetTester tester) => tester.widget<TextField>(find.byType(TextField)).controller!.text;

void main() {
  setUp(() => WidgetController.hitTestWarningShouldBeFatal = true);
  tearDown(() => WidgetController.hitTestWarningShouldBeFatal = false);

  group('a read again keeps what was read', () {
    test('a list read to 40 is read back to 40 by a quiet read again (two pages), not cut to the first 20', () async {
      final _Store store = _Store(<RatingItem>[for (int i = 0; i < 45; i++) _item(RatingKind.project, 'p$i')], summary: _sum(45, 0, 0));
      final RatingsCubit cubit = RatingsCubit(store);
      await cubit.open();
      await cubit.more();
      expect(cubit.state.current.items.length, 40, reason: 'CONTROL: two pages walked');
      store.calls.clear();
      // A new rating on top: the read again brings it, and still everything down to where the person had read.
      store.all = <RatingItem>[_item(RatingKind.project, 'new'), ...store.all];
      await cubit.refresh(quiet: true);
      expect(store.calls, <String>['page all -', 'page all 20'], reason: 'as far as it was walked, by the server\'s cursors');
      expect(cubit.state.current.items.length, 40);
      expect(cubit.state.current.items.first.id, 'new');
      expect(<String>{for (final RatingItem i in cubit.state.current.items) i.id}.length, 40, reason: 'none drawn twice');
      expect(cubit.state.current.next, '40', reason: '«عرض المزيد» goes on from where the read again stopped');
      await cubit.close();
    });

    test('a first page alone is read as one page; a further page that fails keeps what came, and «عرض المزيد» goes on from it', () async {
      final _Store store = _Store(<RatingItem>[for (int i = 0; i < 45; i++) _item(RatingKind.project, 'p$i')], summary: _sum(45, 0, 0));
      final RatingsCubit cubit = RatingsCubit(store);
      await cubit.open();
      store.calls.clear();
      await cubit.refresh(quiet: true);
      expect(store.calls, <String>['page all -'], reason: 'twenty walked: one page read');
      await cubit.more();
      store.calls.clear();
      store.failFurther = true;
      await cubit.refresh(quiet: true);
      expect(store.calls, <String>['page all -', 'page all 20']);
      expect(cubit.state.current.items.length, 20);
      expect(cubit.state.current.next, '20');
      expect(cubit.state.current.loading, isFalse);
      await cubit.close();
    });

    test('a read again walks at most ${RatingsCubit.kReadAgainPages} pages', () async {
      final _Store store = _Store(<RatingItem>[for (int i = 0; i < 300; i++) _item(RatingKind.project, 'p$i')], summary: _sum(300, 0, 0));
      final RatingsCubit cubit = RatingsCubit(store);
      await cubit.open();
      for (int i = 0; i < 13; i++) {
        await cubit.more();
      }
      expect(cubit.state.current.items.length, 280, reason: 'CONTROL');
      store.calls.clear();
      await cubit.refresh(quiet: true);
      expect(store.calls.length, RatingsCubit.kReadAgainPages);
      expect(cubit.state.current.items.length, 20 * RatingsCubit.kReadAgainPages);
      await cubit.close();
    });

    test('a kind\'s tab read before another tab was read again is read again when chosen; one not read before, once', () async {
      final _Store store = _Store(<RatingItem>[_item(RatingKind.project, 'p1')], summary: _sum(1, 0, 0));
      final RatingsCubit cubit = RatingsCubit(store);
      await cubit.open();
      await cubit.select(RatingKind.project);
      await cubit.select(null);
      store.all = <RatingItem>[_item(RatingKind.project, 'p2'), _item(RatingKind.project, 'p1')];
      store.summary = _sum(2, 0, 0);
      await cubit.refresh(quiet: true);
      expect(cubit.state.tabs[RatingKind.project]!.stale, isTrue);
      expect(cubit.state.tabs[null]!.stale, isFalse, reason: 'the tab read again is not');
      store.calls.clear();
      await cubit.select(RatingKind.project);
      expect(store.calls, <String>['page project -']);
      expect(<String>[for (final RatingItem i in cubit.state.current.items) i.id], <String>['p2', 'p1'],
          reason: 'the list as long as its count «المشاريع (2)»');
      expect(cubit.state.current.stale, isFalse);
      store.calls.clear();
      await cubit.select(null);
      await cubit.select(RatingKind.project);
      expect(store.calls, isEmpty, reason: 'nothing read again since: chosen again, read nothing');
      await cubit.close();
    });
  });

  group('the reply box sends from itself', () {
    Future<_Store> open(WidgetTester tester, {double scale = 1, double inset = 0}) async {
      _phone(tester, w: 400, h: 1200);
      final _Store store = _Store(<RatingItem>[_item(RatingKind.project, 'p1', body: 'عمل متقن')], summary: _sum(1, 0, 0));
      await tester.pumpWidget(_app(RatingsPage(store: store), scale: scale, inset: inset));
      await tester.pumpAndSettle();
      await tester.tap(find.text('رد على التقييم'));
      await tester.pumpAndSettle();
      await tester.enterText(find.byType(TextField), 'شكرًا لك على كلماتك الطيبة');
      return store;
    }

    testWidgets('a send that fails keeps the box open with the words, says why inside it, and the page says nothing beneath; '
        'the next try publishes, closes the box and draws the reply', (WidgetTester tester) async {
      final _Store store = await open(tester);
      store.replies.add(const ApiException(0, 'network'));
      await tester.tap(find.text('نشر الرد'));
      await tester.pumpAndSettle();
      expect(find.byType(ReviewReplySheet), findsOneWidget, reason: 'the box stays');
      expect(_boxText(tester), 'شكرًا لك على كلماتك الطيبة', reason: 'with every word');
      expect(find.byKey(const ValueKey<String>('box-send-failure')), findsOneWidget);
      expect(find.text('تعذر الاتصال بالخادم، برجاء التحقق من الإنترنت'), findsOneWidget, reason: 'said once, in the box');
      await tester.tap(find.text('نشر الرد'));
      await tester.pumpAndSettle();
      expect(find.byType(ReviewReplySheet), findsNothing);
      expect(store.calls.where((String c) => c.startsWith('reply')).toList(),
          <String>['reply p1 شكرًا لك على كلماتك الطيبة', 'reply p1 شكرًا لك على كلماتك الطيبة']);
      expect(find.text('شكرًا لك على كلماتك الطيبة'), findsOneWidget, reason: 'drawn under the rating');
      expect(find.text(kRatingReplyDone), findsOneWidget);
      await tester.pump(const Duration(seconds: 5));
      await tester.pumpAndSettle();
    });

    testWidgets('a send the world moved past (answered elsewhere) closes the box, and the page says so', (WidgetTester tester) async {
      final _Store store = await open(tester);
      store.replies.add(const ApiException(409, 'conflict', extra: <String, dynamic>{'reason': 'already_replied'}));
      await tester.tap(find.text('نشر الرد'));
      await tester.pumpAndSettle();
      expect(find.byType(ReviewReplySheet), findsNothing);
      expect(find.text(kRatingAlreadyReplied), findsOneWidget);
      expect(find.text(kRatingReplyDone), findsNothing);
      await tester.pump(const Duration(seconds: 5));
      await tester.pumpAndSettle();
    });

    testWidgets('while a send is out the button turns and is off: a second tap sends nothing', (WidgetTester tester) async {
      final _Store store = await open(tester);
      store.hold = Completer<void>();
      await tester.tap(find.text('نشر الرد'));
      await tester.pump();
      expect(find.byKey(const ValueKey<String>('box-sending')), findsOneWidget);
      final ElevatedButton button = tester.widget<ElevatedButton>(
          find.ancestor(of: find.byKey(const ValueKey<String>('box-sending')), matching: find.byType(ElevatedButton)));
      expect(button.onPressed, isNull);
      store.hold!.complete();
      await tester.pumpAndSettle();
      expect(store.calls.where((String c) => c.startsWith('reply')).length, 1);
      await tester.pump(const Duration(seconds: 5));
      await tester.pumpAndSettle();
    });
  });

  group('the reply box and the kind line fit a small phone with large text', () {
    for (final double scale in <double>[1.0, 1.3, 1.5, 2.0]) {
      testWidgets('320×568, text $scale, keyboard up: nothing overflows and «نشر الرد» is reached by scrolling', (WidgetTester tester) async {
        _phone(tester);
        final RateModel review = RateModel(
            rateAdderPhone: '', date: '2026-11-12T10:00:00Z', rate: 4, raterName: 'ناصر', body: 'عمل متقن جدًا وسريع ' * 6);
        String? sent;
        await tester.pumpWidget(_app(
          Builder(
            builder: (BuildContext c) => Scaffold(
              body: Center(
                child: ElevatedButton(
                  onPressed: () async =>
                      sent = await showModalBottomSheet<String>(context: c, isScrollControlled: true, builder: (_) => ReviewReplySheet(review: review)),
                  child: const Text('open'),
                ),
              ),
            ),
          ),
          scale: scale,
          inset: 260,
        ));
        await tester.tap(find.text('open'));
        await tester.pumpAndSettle();
        expect(_overflows(tester), isEmpty);
        await tester.enterText(find.byType(TextField), 'شكرًا');
        await tester.ensureVisible(find.text('نشر الرد'));
        await tester.pumpAndSettle();
        await tester.tap(find.text('نشر الرد'));
        await tester.pumpAndSettle();
        expect(sent, 'شكرًا', reason: 'the button was reached and sent');
      });

      testWidgets('320 wide, text $scale: the projects tab\'s line «تقييم المشاريع · 12» fits', (WidgetTester tester) async {
        _phone(tester, h: 2400);
        final _Store store = _Store(<RatingItem>[_item(RatingKind.project, 'p1', body: 'عمل متقن')], summary: _sum(12, 1, 1));
        await tester.pumpWidget(_app(RatingsPage(store: store), scale: scale));
        await tester.pumpAndSettle();
        await tester.tap(find.textContaining('المشاريع ('));
        await tester.pumpAndSettle();
        expect(find.byKey(const ValueKey<String>('rating-kind-line-label')), findsOneWidget, reason: 'CONTROL: the line is drawn');
        expect(_overflows(tester), isEmpty);
      });
    }
  });

  group('every rating box keeps what was written until it is taken', () {
    testWidgets('the deal\'s box: a refusal is said in it with the stars and the words kept; taken, it closes with them',
        (WidgetTester tester) async {
      _phone(tester, w: 400, h: 900);
      final List<String?> answers = <String?>['تعذر الاتصال بالخادم', null];
      final List<String> sent = <String>[];
      DealReviewDraft? closed;
      await tester.pumpWidget(_app(Builder(
        builder: (BuildContext c) => Scaffold(
          body: Center(
            child: ElevatedButton(
              onPressed: () async => closed = await showDealReviewSheet(c, name: 'أحمد', onSend: (DealReviewDraft d) async {
                sent.add('${d.rate} ${d.body}');
                return answers.removeAt(0);
              }),
              child: const Text('open'),
            ),
          ),
        ),
      )));
      await tester.tap(find.text('open'));
      await tester.pumpAndSettle();
      await tester.tap(find.descendant(of: find.byType(StarInput), matching: find.byIcon(Icons.star_border_rounded)).at(3));
      await tester.enterText(find.byKey(const ValueKey<String>('dealReviewBody')), 'تعامل راقٍ');
      await tester.tap(find.byKey(const ValueKey<String>('dealReviewSend')));
      await tester.pumpAndSettle();
      expect(find.byKey(const ValueKey<String>('dealReviewSheet')), findsOneWidget);
      expect(find.text('تعذر الاتصال بالخادم'), findsOneWidget);
      expect(_boxText(tester), 'تعامل راقٍ');
      await tester.tap(find.byKey(const ValueKey<String>('dealReviewSend')));
      await tester.pumpAndSettle();
      expect(find.byKey(const ValueKey<String>('dealReviewSheet')), findsNothing);
      expect(sent, <String>['4.0 تعامل راقٍ', '4.0 تعامل راقٍ'], reason: 'the same stars and words, twice');
      expect(closed?.body, 'تعامل راقٍ');
    });

    testWidgets('«قيّم العميل»: the same, and a second tap while the send is out sends nothing', (WidgetTester tester) async {
      _phone(tester, w: 400, h: 900);
      final Completer<String?> answer = Completer<String?>();
      int sends = 0;
      await tester.pumpWidget(_app(Builder(
        builder: (BuildContext c) => Scaffold(
          body: Center(
            child: ElevatedButton(
              onPressed: () => showModalBottomSheet<RateModel>(
                context: c,
                isScrollControlled: true,
                builder: (_) => CustomerReviewSheet(raterName: 'مقاول', onSend: (RateModel r) {
                  sends++;
                  return answer.future;
                }),
              ),
              child: const Text('open'),
            ),
          ),
        ),
      )));
      await tester.tap(find.text('open'));
      await tester.pumpAndSettle();
      await tester.tap(find.descendant(of: find.byType(StarInput), matching: find.byIcon(Icons.star_border_rounded)).at(2));
      await tester.enterText(find.byType(TextField), 'ملتزم بالدفعات');
      await tester.ensureVisible(find.byType(CheckboxListTile));
      await tester.tap(find.byType(CheckboxListTile));
      await tester.pump();
      await tester.ensureVisible(find.text(kRateCustomerSend));
      await tester.tap(find.text(kRateCustomerSend));
      await tester.pump();
      expect(find.byKey(const ValueKey<String>('box-sending')), findsOneWidget);
      await tester.tap(find.byKey(const ValueKey<String>('box-sending')), warnIfMissed: false);
      await tester.pump();
      expect(sends, 1);
      answer.complete('تعذر إضافة التقييم، حاول مرة أخرى');
      await tester.pumpAndSettle();
      expect(find.byType(CustomerReviewSheet), findsOneWidget);
      expect(_boxText(tester), 'ملتزم بالدفعات');
      expect(find.text('تعذر إضافة التقييم، حاول مرة أخرى'), findsOneWidget);
    });
  });

  group('offer counts in Arabic number agreement', () {
    test('every count', () {
      expect(<String>[for (final int n in <int>[1, 2, 3, 10, 11, 99, 100, 101, 102, 103, 111]) offersCountLabel(n)], <String>[
        'عرض واحد', 'عرضان', '3 عروض', '10 عروض', '11 عرضًا', '99 عرضًا', '100 عرض', '101 عرض', '102 عرض', '103 عروض', '111 عرضًا',
      ]);
    });

    test('no screen writes a number straight before the word «عرض» in any of its forms', () {
      // «$n عرض», «${x.count} عروض», «$n عرضاً»: a count must go through offersCountLabel (arabicCounted).
      // The word alone: «عرضه» (his offer) is not a count of offers.
      final RegExp raw = RegExp(r"\$(\{[^}]+\}|[A-Za-z_][A-Za-z0-9_.]*) (عرض|عروض|عرضا|عرضًا|عرضاً)(?![\u0621-\u064A])");
      // A count that is a constant, its form checked here against its value.
      expect(ListingsCubit.maxPendingPerUser, 10, reason: '«لديك 10 عروض قيد المراجعة» is right for 3 to 10 only');
      const Set<String> constants = <String>{'lib/logic/listings_cubit/listings_cubit.dart'};
      final List<String> found = <String>[];
      for (final FileSystemEntity f in Directory('lib').listSync(recursive: true)) {
        if (f is! File || !f.path.endsWith('.dart')) continue;
        final List<String> lines = f.readAsLinesSync();
        for (int i = 0; i < lines.length; i++) {
          if (raw.hasMatch(lines[i]) && !(constants.contains(f.path) && lines[i].contains(r'$maxPendingPerUser عروض'))) {
            found.add('${f.path}:${i + 1}');
          }
        }
      }
      expect(found, isEmpty);
    });
  });
}
