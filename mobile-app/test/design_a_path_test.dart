// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// Design A on the offer's path (offrw B6; the owner, 23 Nov 2026: «I pick design A»; plan §6.9, §6.7, §6.2; push 5). Held here, on the
// customer's card AND on the contractor's page, the two drawing the same list:
//   * APP-DA: a message is a grey comment under its step (the writer's name in bold, the message with no «», a picture); the date is
//     at the end of the title's row; an acceptance with no message, a refusal with no reason and the offer sent draw no bubble; the
//     visit and the outcome carry no date; the rail is #C8CDD0 and the title w700;
//   * APP-DA-RTL: the date sits at the LEFT of the title in Arabic;
//   * APP-ID: who is who (the contractor's name and photograph to the customer; «أنت» and own photograph for one's own; the
//     customer's FIRST name and the project page's own poster photograph to the contractor: the owner's decision of 25 Nov 2026, «b real
//     photo»; the stock picture where there is none) and THE DISCLOSURE PIN: of the customer the contractor's side holds the first name and
//     that one url, and nothing beyond (no other url, no full name, nothing of another account);
//   * APP-HEADER: the same «السعر الحالي» header on both sides;
//   * APP-DA-WHEN: the dates read the clock again each minute while the page is shown, and the timer goes with the page;
//   * APP-DA-LONG / APP-DA-BIDI / APP-SCALE / APP-DIGITS: a message at the limit (500 code points, the database's CHECK), with marks and
//     emoji, wraps without overflow at 320 and 360 wide at text ×1 and ×1.3; a bubble reads in the direction of its own text; digits are
//     Western;
//   * B-L-4 (the lead's decision): a message that lays out taller than 8 lines is folded to 6 with «عرض المزيد» under it, which unfolds it
//     in place and for good (no «عرض أقل»); what was unfolded stays with its STEP across the minute redraw and the page's re-read.
// Fit claims come from the phone-face render (offrw-plan/b6/render/): the widths here are measured in the test's own face.
import 'dart:async';
import 'dart:io' show File;
import 'dart:typed_data' show ByteData;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart' show RenderParagraph;
import 'package:flutter/services.dart' show FontLoader;
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/data/text_cut.dart' show cutTextToCodePoints;
import 'package:real_state/ui/widgets/home/animations.dart' show SkeletonBox;
import 'package:real_state/ui/widgets/home/remote_image.dart' show RemoteAvatar, RemoteImage, kCustomerPictureAsset;
import 'package:real_state/ui/widgets/quotes/minute_clock.dart' show MinuteClockScope, kMinuteTick;
import 'package:real_state/ui/widgets/quotes/negotiation_thread.dart';
import 'package:real_state/ui/widgets/quotes/offer_actions_lock.dart' show kOfferBlockedLine, kOfferProjectClosedLine, kOfferProjectGoneLine;
import 'package:real_state/ui/widgets/quotes/offer_path.dart' show kSetDatesButton, kSetPriceButton;
import 'package:real_state/ui/widgets/quotes/path_step.dart';
import 'package:real_state/ui/widgets/quotes/quote_journey.dart';
import 'package:real_state/ui/widgets/quotes/quote_message_limit.dart' show kMaxQuoteMessage;
import 'package:real_state/ui/widgets/quotes/set_price.dart' show SetPriceNeeds;
import 'package:real_state/ui/widgets/quotes/step_comment.dart';
import 'package:real_state/ui/widgets/quotes/talk_header.dart' show TalkHeader;

import 'remote_image_failure_support.dart';

const String _words = 'نبدأ العمل بعد الاتفاق مباشرة، وأوفر المواد من مورد معتمد، وأسلم المشروع في الموعد المحدد مع ضمان على التنفيذ. ';

/// UTC, so the clock is the same on a phone in any zone.
final DateTime _now = DateTime.utc(2026, 11, 24, 12);
String _ago(Duration d) => _now.subtract(d).toIso8601String();
Duration _h(int n) => Duration(hours: n);

/// The photograph the project page shows every reader for the poster (S-C3a's `posterImageUrl`, the project's `customerImageUrl`).
const String _posterPhoto = 'https://img.invalid/poster-photo.jpg';

/// A url the project carries that the offer's path has no business with.
const String _projectGallery = 'https://img.invalid/project-gallery.jpg';
const String _contractorPhoto = 'https://img.invalid/contractor-own.jpg';
const String _customerOwn = 'https://img.invalid/customer-own.jpg';

/// A project the contractor reads: the poster's first name and photograph as the project page has them, and what the path must not draw
/// (the poster's full name as a stray row might carry it, the project's own gallery). [photo] null: the project carries none.
AskedService _project({String firstName = 'محمد', String? photo = _posterPhoto}) => AskedService.fromJson(<String, dynamic>{
      'apiId': 'p1', 'customerPhone': '', 'date': _ago(const Duration(days: 3)), 'isOpen': true, 'status': 'open',
      'services': <String>['سباك'], 'applicationsCount': 3, 'customerName': 'محمد القحطاني', 'posterFirstName': firstName,
      'images': <String>[_projectGallery],
      if (photo != null) 'customerImageUrl': photo,
    });

ServiceApplication _offer({
  num price = 38000,
  num filed = 40000,
  List<Map<String, dynamic>> rounds = const <Map<String, dynamic>>[],
  List<Map<String, dynamic>> changes = const <Map<String, dynamic>>[],
  List<Map<String, dynamic>> schedule = const <Map<String, dynamic>>[],
  String contractorName = 'سعيد الغامدي',
  String status = 'pending',
}) =>
    ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'q1', 'contractorPhone': '', 'contractorName': contractorName, 'contractorImageUrl': _contractorPhoto, 'status': status,
      'price': price, 'filedPrice': filed, 'durationDays': 0, 'message': 'رسالتي للعميل', 'date': _ago(const Duration(days: 2)),
      'startsOn': '2026-12-01', 'endsOn': '2026-12-31', 'rounds': rounds, if (rounds.isNotEmpty) 'negotiation': 'countered', 'changes': changes, 'schedule': schedule,
    });

/// An offer sent with no period: neither dates nor days.
ServiceApplication _offerNoDates({num price = 42000}) => ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'q1', 'contractorPhone': '', 'contractorName': 'سعيد الغامدي', 'status': 'pending', 'price': price, 'filedPrice': price,
      'durationDays': 0, 'message': 'رسالتي للعميل', 'date': _ago(const Duration(days: 2)), 'rounds': <Map<String, dynamic>>[], 'changes': <Map<String, dynamic>>[],
    });

Map<String, dynamic> _r(String by, String kind, Duration ago, {num price = 0, String note = ''}) =>
    <String, dynamic>{'by': by, 'kind': kind, 'price': price, 'note': note, 'durationDays': 0, 'at': _ago(ago)};

Map<String, dynamic> _change(int ordinal, String kind, List<String> changed, Duration ago, {num? price, String? message}) =>
    <String, dynamic>{'ordinal': ordinal, 'kind': kind, 'changed': changed, 'price': price, 'message': message, 'at': _ago(ago)};

/// One row of the schedule talk (B4b): a proposal of dates, or its answer, with the note it carried.
Map<String, dynamic> _s(int ordinal, String kind, String by, Duration ago, {String note = '', String startsOn = '', String endsOn = ''}) => <String, dynamic>{
      'ordinal': ordinal, 'kind': kind, 'by': by, 'note': note, 'at': _ago(ago),
      if (startsOn.isNotEmpty) 'startsOn': startsOn,
      if (endsOn.isNotEmpty) 'endsOn': endsOn,
    };

/// The schedule talk the pin and who-is-who read: the customer proposes new dates with a note, the contractor answers with a reason. Both
/// are older than every round, so they are steps 1 and 2 of the path.
List<Map<String, dynamic>> _schedule() => <Map<String, dynamic>>[
      _s(1, 'proposed', 'customer', _h(9), note: 'أفضّل أن نبدأ بعد الإجازة', startsOn: '2026-12-10', endsOn: '2027-01-09'),
      _s(2, 'refused', 'contractor', _h(8), note: 'لا يتوفر فريقي في هذه المدة'),
    ];

/// The whole talk: the customer proposes, the contractor refuses, proposes his own, the customer agrees without a word.
List<Map<String, dynamic>> _whole() => <Map<String, dynamic>>[
      _r('customer', 'counter', _h(5), price: 36000, note: 'ميزانيتي محدودة'),
      _r('contractor', 'declined', _h(4), note: 'لا يغطي التكلفة'),
      _r('contractor', 'counter', _h(3), price: 38000, note: 'هذا أقل سعر'),
      _r('customer', 'accepted', _h(1), price: 38000),
    ];

Future<void> _pump(WidgetTester tester, Widget child, {double width = 360, double scale = 1.0, TextDirection dir = TextDirection.rtl}) async {
  final ByteData font = ByteData.sublistView(File('assets/fonts/font.ttf').readAsBytesSync());
  for (final String family in <String>['font', 'Roboto']) {
    await (FontLoader(family)..addFont(Future<ByteData>.value(font))).load();
  }
  tester.view.devicePixelRatio = 3;
  tester.view.physicalSize = Size(width * 3, 6000 * 3);
  addTearDown(tester.view.reset);
  tester.platformDispatcher.textScaleFactorTestValue = scale;
  addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
  await tester.pumpWidget(const SizedBox.shrink());
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: dir,
        child: Scaffold(body: SingleChildScrollView(child: Center(child: SizedBox(width: width, child: child)))),
      ),
    ),
  ));
  await tester.pump();
}

/// Pumps [child] into the tree [_pump] built, WITHOUT taking it down first: the page's own re-read, as a parent rebuilding with new data.
Future<void> _rePump(WidgetTester tester, Widget child, {double width = 360, TextDirection dir = TextDirection.rtl}) async {
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: dir,
        child: Scaffold(body: SingleChildScrollView(child: Center(child: SizedBox(width: width, child: child)))),
      ),
    ),
  ));
  await tester.pump();
}

/// The customer's card of [q], read by the customer.
Widget _card(ServiceApplication q, {AskedService? project}) => NegotiationThread(
      application: q,
      viewerIsCustomer: true,
      customerName: (project ?? _project()).posterFirstName,
      viewerImageUrl: _customerOwn,
      now: _now,
    );

/// The contractor's page of [q]: the project is the one the customer's photograph is on.
Widget _page(ServiceApplication q, {AskedService? project, Widget? answers, DateTime? now, String? lockLine}) => QuoteJourney(
      application: q,
      project: project ?? _project(),
      myPhone: '',
      viewerImageUrl: _contractorPhoto,
      answers: answers,
      lockLine: lockLine,
      now: now ?? _now,
    );

/// Every picture url the tree asks for: an avatar's, a remote image's.
List<String> _pictureUrls(WidgetTester tester) => <String>[
      for (final RemoteAvatar a in tester.widgetList<RemoteAvatar>(find.byType(RemoteAvatar))) a.url,
      for (final RemoteImage i in tester.widgetList<RemoteImage>(find.byType(RemoteImage))) i.url,
    ];

Finder _in(String key, Finder what) => find.descendant(of: find.byKey(ValueKey<String>(key)), matching: what);

String _textOf(WidgetTester tester, String key) => tester.widget<Text>(find.byKey(ValueKey<String>(key))).data!;

/// A writer's name as the bubble draws it: an isolate (U+2068…U+2069) in the PAGE's direction; the name itself is what is returned.
String _writerOf(WidgetTester tester, String key) {
  final Text t = tester.widget<Text>(find.byKey(ValueKey<String>(key)));
  expect(t.data, startsWith('\u2068'), reason: '$key: a name opens an isolate');
  expect(t.data, endsWith('\u2069'), reason: '$key: and closes it');
  return t.data!.substring(1, t.data!.length - 1);
}

void main() {
  group('APP-DA: a message is a comment under its step; the date is at the end of the title\'s row', () {
    testWidgets('the customer\'s card: bubbles for the three messages, none for the offer sent or the acceptance with no word', (WidgetTester tester) async {
      await _pump(tester, _card(_offer(rounds: _whole())));
      expect(find.byType(StepComment), findsNWidgets(3));
      expect(<bool>[for (int i = 0; i < 6; i++) find.byKey(ValueKey<String>('talkNote$i')).evaluate().isNotEmpty],
          <bool>[false, true, true, true, false, false], reason: 'the offer sent, the acceptance and the decision draw no bubble');
      expect(<String>[for (final int i in <int>[1, 2, 3]) _textOf(tester, 'talkMessage$i')], <String>['ميزانيتي محدودة', 'لا يغطي التكلفة', 'هذا أقل سعر']);
      expect(find.textContaining('«'), findsNothing, reason: 'the message is no longer quoted');
      expect(find.textContaining('»'), findsNothing);
      // The name is bold and the title is w700 (it was w800).
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('talkWriter2'))).style?.fontWeight, FontWeight.w700);
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('talkSentence2'))).style?.fontWeight, FontWeight.w700);
      expect(tester.takeException(), isNull);
    });

    testWidgets('every step that happened has its date, at the end of its title row: the offer sent keeps it; the visit and the outcome carry none', (WidgetTester tester) async {
      await _pump(tester, _card(_offer(rounds: _whole())));
      expect(<String>[for (int i = 0; i < 5; i++) _textOf(tester, 'talkTime$i')], <String>['منذ يومين', 'منذ 5 ساعات', 'منذ 4 ساعات', 'منذ 3 ساعات', 'منذ ساعة']);
      final PathStep outcome = tester.widget<PathStep>(find.byKey(const ValueKey<String>('offerPathOutcome')));
      expect(outcome.when, '', reason: 'the app keeps no moment for the decision');
      expect(find.byKey(const ValueKey<String>('talkTime5')), findsNothing);
      // The same list on the contractor's page.
      await _pump(tester, _page(_offer(rounds: _whole())));
      expect(<String>[for (int i = 0; i < 5; i++) tester.widget<Text>(find.byKey(ValueKey<String>('quoteWhen$i'))).data!],
          <String>['منذ يومين', 'منذ 5 ساعات', 'منذ 4 ساعات', 'منذ 3 ساعات', 'منذ ساعة']);
      expect(find.byKey(const ValueKey<String>('quoteWhen5')), findsNothing);
    });

    testWidgets('a refusal with no reason and an acceptance with no message draw no bubble, on either side; with one they do', (WidgetTester tester) async {
      final List<(String, List<Map<String, dynamic>>)> bare = <(String, List<Map<String, dynamic>>)>[
        ('a refusal with no reason', <Map<String, dynamic>>[_r('customer', 'counter', _h(5), price: 36000, note: 'ميزانيتي محدودة'), _r('contractor', 'declined', _h(4))]),
        ('an acceptance with no message', <Map<String, dynamic>>[_r('contractor', 'counter', _h(5), price: 36000, note: 'هذا سعري'), _r('customer', 'accepted', _h(4), price: 36000)]),
        ('an acceptance with spaces only', <Map<String, dynamic>>[_r('contractor', 'counter', _h(5), price: 36000, note: 'هذا سعري'), _r('customer', 'accepted', _h(4), price: 36000, note: '   ')]),
      ];
      for (final (String what, List<Map<String, dynamic>> rounds) in bare) {
        for (final Widget side in <Widget>[_card(_offer(rounds: rounds)), _page(_offer(rounds: rounds))]) {
          await _pump(tester, side);
          expect(find.byType(StepComment), findsOneWidget, reason: '$what: only the counter\'s own message has a bubble');
        }
      }
      final List<Map<String, dynamic>> withReason = <Map<String, dynamic>>[
        _r('customer', 'counter', _h(5), price: 36000, note: 'ميزانيتي محدودة'),
        _r('contractor', 'declined', _h(4), note: 'السعر لا يكفي'),
      ];
      await _pump(tester, _card(_offer(rounds: withReason)));
      expect(find.byType(StepComment), findsNWidgets(2));
      expect(tester.takeException(), isNull);
    });

    for (final TextDirection dir in TextDirection.values) {
      testWidgets('B-L-7: the elbow leaves ON the rail, not beside it (${dir.name}), on both sides', (WidgetTester tester) async {
        final ServiceApplication q = _offer(rounds: _whole());
        for (final bool customer in <bool>[true, false]) {
          await _pump(tester, customer ? _card(q) : _page(q), dir: dir);
          int checked = 0;
          for (final int i in <int>[1, 2, 3]) {
            final Finder step = find.byKey(ValueKey<String>(customer ? 'talkMove$i' : 'quoteStep$i'));
            // The rail is the start border of the step's own box: the one DecoratedBox of the step that carries a BorderDirectional.
            final Finder rail = find.descendant(
                of: step,
                matching: find.byWidgetPredicate((Widget w) => w is DecoratedBox && w.decoration is BoxDecoration && (w.decoration as BoxDecoration).border is BorderDirectional));
            expect(rail, findsOneWidget, reason: 'step $i is not the last: it has a rail');
            final Rect railBox = tester.getRect(rail);
            final Rect elbow = tester.getRect(find.descendant(of: step, matching: find.byKey(const ValueKey<String>('stepElbow'))));
            if (dir == TextDirection.rtl) {
              expect(elbow.right, closeTo(railBox.right, 0.5), reason: 'step $i: the elbow\'s vertical stroke is on the rail\'s outer edge');
            } else {
              expect(elbow.left, closeTo(railBox.left, 0.5), reason: 'step $i: the elbow\'s vertical stroke is on the rail\'s outer edge');
            }
            checked++;
          }
          expect(checked, 3);
        }
      });
    }

    testWidgets('the rail is #C8CDD0', (WidgetTester tester) async {
      await _pump(tester, _card(_offer(rounds: _whole())));
      final Iterable<BoxDecoration> rails = tester
          .widgetList<Container>(find.descendant(of: find.byType(PathStep), matching: find.byType(Container)))
          .map((Container c) => c.decoration)
          .whereType<BoxDecoration>()
          .where((BoxDecoration d) => d.border is BorderDirectional);
      expect(rails, isNotEmpty);
      for (final BoxDecoration d in rails) {
        expect((d.border! as BorderDirectional).start.color, const Color(0xFFC8CDD0));
      }
      expect(kPathRail, const Color(0xFFC8CDD0));
    });

    testWidgets('a step of the offer\'s details with a message is the contractor\'s own bubble on his page and the contractor\'s on the customer\'s card', (WidgetTester tester) async {
      final ServiceApplication q = _offer(changes: <Map<String, dynamic>>[_change(1, 'details', <String>['message'], _h(3), message: 'أضفت ضمانًا')]);
      await _pump(tester, _card(q));
      expect(_writerOf(tester, 'talkWriter1'), 'سعيد الغامدي');
      expect(_textOf(tester, 'talkMessage1'), 'أضفت ضمانًا');
      await _pump(tester, _page(q));
      expect(_writerOf(tester, 'quoteWriter1'), 'أنت');
      expect(_textOf(tester, 'quoteMessage1'), 'أضفت ضمانًا');
    });
  });

  group('APP-DA-RTL (LY1): the date sits at the LEFT of the title in Arabic', () {
    for (final bool customer in <bool>[true, false]) {
      testWidgets('${customer ? 'the customer\'s card' : 'the contractor\'s page'}: the date is left of its title, on the same row', (WidgetTester tester) async {
        await _pump(tester, customer ? _card(_offer(rounds: _whole())) : _page(_offer(rounds: _whole())));
        for (int i = 0; i < 5; i++) {
          final Rect date = tester.getRect(find.byKey(ValueKey<String>(customer ? 'talkTime$i' : 'quoteWhen$i')));
          // The title is the first text of its step.
          final Finder title = customer
              ? find.byKey(ValueKey<String>('talkSentence$i'))
              : find.descendant(of: find.byKey(ValueKey<String>('quoteStep$i')), matching: find.byType(Text)).first;
          final Rect t = tester.getRect(title);
          expect(date.right, lessThanOrEqualTo(t.left + 0.5), reason: 'step $i: x(date) < x(title)');
          expect((date.center.dy - t.center.dy).abs(), lessThan(14), reason: 'on the title\'s row');
        }
      });
    }

    testWidgets('in a left-to-right page the date is at the END of the title\'s row: the right', (WidgetTester tester) async {
      await _pump(tester, _card(_offer(rounds: _whole())), dir: TextDirection.ltr);
      final Rect date = tester.getRect(find.byKey(const ValueKey<String>('talkTime1')));
      final Rect title = tester.getRect(find.byKey(const ValueKey<String>('talkSentence1')));
      expect(date.left, greaterThanOrEqualTo(title.right - 0.5));
    });
  });

  group('APP-ID: who is who', () {
    testWidgets('the customer reading: the contractor\'s bubble is the contractor\'s NAME and photograph; her own is «أنت» and her own photograph', (WidgetTester tester) async {
      await _pump(tester, _card(_offer(rounds: _whole())));
      expect(<String>[for (final int i in <int>[1, 2, 3]) _writerOf(tester, 'talkWriter$i')], <String>['أنت', 'سعيد الغامدي', 'سعيد الغامدي']);
      expect(<String>[for (final int i in <int>[1, 2, 3]) tester.widget<RemoteAvatar>(_in('talkNote$i', find.byType(RemoteAvatar))).url],
          <String>[_customerOwn, _contractorPhoto, _contractorPhoto]);
      // A contractor with no name on the row is «المقاول».
      await _pump(tester, _card(_offer(rounds: _whole(), contractorName: '  ')));
      expect(_writerOf(tester, 'talkWriter2'), 'المقاول');
    });

    testWidgets('the contractor reading: the customer\'s bubble is her FIRST name and the project page\'s own poster photograph; his own is «أنت» and his own photograph', (WidgetTester tester) async {
      await _pump(tester, _page(_offer(rounds: _whole())));
      expect(<String>[for (final int i in <int>[1, 2, 3]) _writerOf(tester, 'quoteWriter$i')], <String>['محمد', 'أنت', 'أنت']);
      expect(find.textContaining('القحطاني'), findsNothing, reason: 'the customer\'s surname is not on the contractor\'s page');
      expect(<String>[for (final int i in <int>[1, 2, 3]) tester.widget<RemoteAvatar>(_in('quoteNote$i', find.byType(RemoteAvatar))).url],
          <String>[_posterPhoto, _contractorPhoto, _contractorPhoto]);
      // Where that photograph does not load, her bubble falls back to the stock picture of a customer.
      expect(tester.widget<RemoteAvatar>(_in('quoteNote1', find.byType(RemoteAvatar))).fallbackAsset, kCustomerPictureAsset);
    });

    testWidgets('A-F1, the schedule talk\'s bubbles on the customer\'s card: her proposal is «أنت» with her photograph, the contractor\'s answer is his name with his photograph, each with its own date', (WidgetTester tester) async {
      await _pump(tester, _card(_offer(schedule: _schedule())));
      expect(<String>[for (final int i in <int>[1, 2]) _writerOf(tester, 'talkWriter$i')], <String>['أنت', 'سعيد الغامدي']);
      expect(<String>[for (final int i in <int>[1, 2]) _textOf(tester, 'talkMessage$i')], <String>['أفضّل أن نبدأ بعد الإجازة', 'لا يتوفر فريقي في هذه المدة']);
      expect(<String>[for (final int i in <int>[1, 2]) tester.widget<RemoteAvatar>(_in('talkNote$i', find.byType(RemoteAvatar))).url], <String>[_customerOwn, _contractorPhoto]);
      expect(<String>[for (final int i in <int>[1, 2]) _textOf(tester, 'talkTime$i')], <String>['منذ 9 ساعات', 'منذ 8 ساعات']);
      expect(tester.takeException(), isNull);
    });

    testWidgets('A-F1, the schedule talk\'s bubbles on the contractor\'s page: the customer\'s proposal is her FIRST name with the poster\'s photograph, his answer is «أنت» with his own photograph, each with its own date', (WidgetTester tester) async {
      await _pump(tester, _page(_offer(schedule: _schedule())));
      expect(<String>[for (final int i in <int>[1, 2]) _writerOf(tester, 'quoteWriter$i')], <String>['محمد', 'أنت']);
      expect(<String>[for (final int i in <int>[1, 2]) _textOf(tester, 'quoteMessage$i')], <String>['أفضّل أن نبدأ بعد الإجازة', 'لا يتوفر فريقي في هذه المدة']);
      expect(<String>[for (final int i in <int>[1, 2]) tester.widget<RemoteAvatar>(_in('quoteNote$i', find.byType(RemoteAvatar))).url], <String>[_posterPhoto, _contractorPhoto]);
      expect(tester.widget<RemoteAvatar>(_in('quoteNote1', find.byType(RemoteAvatar))).fallbackAsset, kCustomerPictureAsset,
          reason: 'her bubble falls back to the stock picture of a customer');
      expect(<String>[for (final int i in <int>[1, 2]) _textOf(tester, 'quoteWhen$i')], <String>['منذ 9 ساعات', 'منذ 8 ساعات']);
      expect(find.textContaining('القحطاني'), findsNothing);
      expect(tester.takeException(), isNull);
    });

    testWidgets('a customer with no first name on the row is «العميل»', (WidgetTester tester) async {
      await _pump(tester, _page(_offer(rounds: _whole()), project: _project(firstName: '  ')));
      expect(_writerOf(tester, 'quoteWriter1'), 'العميل');
    });

    testWidgets('DISCLOSURE PIN (plan §6.13; the owner, 25 Nov 2026: «b real photo»): of the customer the contractor\'s page holds her FIRST name and the project page\'s own poster photograph url, at every step, and nothing beyond', (WidgetTester tester) async {
      final ServiceApplication q = _offer(
          rounds: _whole(), changes: <Map<String, dynamic>>[_change(1, 'details', <String>['message'], _h(2), message: 'تحديث')], schedule: _schedule());
      await _pump(tester, _page(q));
      // Three rounds with a message, the details step, and the schedule talk's two: every kind of step that carries one.
      expect(find.byType(StepComment), findsNWidgets(6));
      expect(find.byKey(const ValueKey<String>('quoteNote1')), findsOneWidget, reason: 'the customer\'s schedule proposal is a bubble too');
      // 1. The urls the page asks for are the poster photograph and the contractor\'s own, and no other: not the project\'s gallery (which
      //    the project carries), not the customer\'s own photograph a customer\'s card is given, not an empty-string stand-in for anyone.
      final List<String> urls = _pictureUrls(tester);
      expect(urls, isNotEmpty);
      expect(urls.toSet(), <String>{_posterPhoto, _contractorPhoto}, reason: 'exactly the two photographs a bubble is drawn with');
      expect(urls, isNot(contains(_projectGallery)));
      expect(urls, isNot(contains(_customerOwn)));
      // 2. Every bubble the customer wrote carries the poster photograph, every bubble the contractor wrote carries his own.
      final Map<int, (String, String)> bubbles = <int, (String, String)>{
        for (int i = 0; i < 12; i++)
          if (find.byKey(ValueKey<String>('quoteNote$i')).evaluate().isNotEmpty)
            i: (_writerOf(tester, 'quoteWriter$i'), tester.widget<RemoteAvatar>(_in('quoteNote$i', find.byType(RemoteAvatar))).url),
      };
      expect(bubbles, hasLength(6));
      for (final MapEntry<int, (String, String)> b in bubbles.entries) {
        expect(b.value.$2, b.value.$1 == 'أنت' ? _contractorPhoto : _posterPhoto, reason: 'step ${b.key}, written by «${b.value.$1}»');
      }
      expect(bubbles.values.where(((String, String) b) => b.$1 == 'محمد'), hasLength(2), reason: 'her counter and her schedule proposal');
      // 3. Her FIRST name, and nothing else of her: no surname, and none of the row\'s other fields.
      expect(find.textContaining('محمد'), findsWidgets);
      expect(find.textContaining('القحطاني'), findsNothing);
      expect(find.textContaining('محمد القحطاني'), findsNothing);
    });

    testWidgets('D1 FALLBACK: no photograph url, an empty one or blanks draw the stock picture of a customer in her bubble, on every step', (WidgetTester tester) async {
      final ServiceApplication q = _offer(rounds: _whole(), schedule: _schedule());
      for (final String? photo in <String?>[null, '', '   ']) {
        await _pump(tester, _page(q, project: _project(photo: photo)));
        for (final String key in <String>['quoteNote1', 'quoteNote3']) {
          expect(tester.widget<RemoteAvatar>(_in(key, find.byType(RemoteAvatar))).url, '', reason: '«${photo ?? 'null'}»: no url is asked for');
          expect((tester.widget<Image>(_in(key, find.byType(Image))).image as AssetImage).assetName, kCustomerPictureAsset,
              reason: '«${photo ?? 'null'}»: the stock picture of a customer is drawn');
        }
        expect(_pictureUrls(tester).where((String u) => u.isNotEmpty).toSet(), <String>{_contractorPhoto}, reason: 'only his own');
        expect(tester.takeException(), isNull);
      }
    });

    testWidgets('D1 FALLBACK: her photograph is drawn by the app\'s one avatar with the stock picture of a customer under it, which is what a url that does not load leaves', (WidgetTester tester) async {
      await _pump(tester, _page(_offer(rounds: _whole())));
      final RemoteAvatar avatar = tester.widget<RemoteAvatar>(_in('quoteNote1', find.byType(RemoteAvatar)));
      expect(avatar.url, _posterPhoto);
      expect(avatar.fallbackAsset, kCustomerPictureAsset, reason: 'RemoteImage\'s error builder draws it where the image fails to load (remote_image.dart `_fallback`)');
      expect(tester.takeException(), isNull);
    });

    // A-IMG (offrw's small batch, R-1): the sentence above is a pin on the parameter alone. This is the failure itself, walked: her photograph's loads
    // fail, the avatar draws the stock picture of a customer, and no skeleton is left shimmering (a laddered `t2_` photograph used to leave one up).
    testWidgets('D1 FALLBACK, WALKED: her photograph does NOT LOAD (a plain url, then a laddered one): the stock picture of a customer is drawn and no skeleton is left up',
        (WidgetTester tester) async {
      for (final String photo in <String>[_posterPhoto, 'https://img.invalid/public/images/t2_poster.webp']) {
        await _pump(tester, _page(_offer(rounds: _whole()), project: _project(photo: photo)));
        final Finder avatar = _in('quoteNote1', find.byType(RemoteAvatar));
        expect(pendingNetworkImages(tester, scope: avatar).map(urlOf), isNotEmpty, reason: '$photo: the avatar is waiting on the network');
        final List<String> steps = await walkFailures(tester, scope: avatar);
        expect(steps, isNotEmpty, reason: photo);
        expect(pendingNetworkImages(tester), isEmpty, reason: '$photo: nothing is left waiting: $steps');
        expect(assetsDrawn(tester), <String>[kCustomerPictureAsset], reason: '$photo: the stock picture of a customer, once: $steps');
        expect(find.byType(SkeletonBox), findsNothing, reason: '$photo: no skeleton shimmers for ever: $steps');
      }
    });

    testWidgets('the customer\'s card names the project\'s poster nowhere: «أنت» is her own words, and the viewer\'s photograph is her own', (WidgetTester tester) async {
      await _pump(tester, _card(_offer(rounds: _whole())));
      expect(_pictureUrls(tester).where((String u) => u == _posterPhoto), isEmpty, reason: 'the card is given her own photograph, not the project\'s: her bubbles are «أنت»');
    });
  });

  group('APP-HEADER: the same «السعر الحالي» header on both sides', () {
    for (final bool customer in <bool>[true, false]) {
      testWidgets('${customer ? 'the customer\'s card' : 'the contractor\'s page'}: the price that stands, the first one struck, where the talk stands', (WidgetTester tester) async {
        await _pump(tester, customer ? _card(_offer(rounds: _whole())) : _page(_offer(rounds: _whole())));
        expect(_textOf(tester, 'talkCurrent'), 'السعر الحالي: 38,000 ريال');
        expect(_textOf(tester, 'talkFirstPrice'), '40,000 ريال');
        expect(tester.widget<Text>(find.byKey(const ValueKey<String>('talkFirstPrice'))).style?.decoration, TextDecoration.lineThrough);
        expect(_textOf(tester, 'talkState'), 'تم الاتفاق على 38,000 ريال');
        expect(find.byKey(const ValueKey<String>('talkHeader')), findsOneWidget);
      });
    }

    testWidgets('no header before a price was talked over or set; with a «حدد السعر» step alone it is the price and nothing struck', (WidgetTester tester) async {
      await _pump(tester, _page(_offer()));
      expect(find.byKey(const ValueKey<String>('talkHeader')), findsNothing);
      await _pump(tester, _card(_offer()));
      expect(find.byKey(const ValueKey<String>('talkHeader')), findsNothing);
      final ServiceApplication priced = _offer(price: 42000, filed: 42000, changes: <Map<String, dynamic>>[_change(1, 'priced', <String>['price'], _h(2), price: 42000)]);
      // B-N-1: the dates alone («حدد مواعيد التنفيذ» on a priced offer) moved no price: no «السعر الحالي» over the number the offer was sent at.
      final ServiceApplication datesOnly = _offer(price: 42000, filed: 42000, changes: <Map<String, dynamic>>[
        <String, dynamic>{...<String, dynamic>{'ordinal': 1, 'kind': 'priced', 'changed': <String>['period'], 'at': _ago(_h(3))}, 'startsOn': '2026-12-05', 'endsOn': '2026-12-31'},
      ]);
      expect(TalkHeader.isShownFor(datesOnly), isFalse);
      expect(TalkHeader.isShownFor(priced), isTrue);
      for (final Widget side in <Widget>[_card(datesOnly), _page(datesOnly)]) {
        await _pump(tester, side);
        expect(find.byKey(const ValueKey<String>('talkHeader')), findsNothing, reason: 'nothing but the dates was set: the header would only repeat the price the offer was sent at');
        expect(find.byKey(const ValueKey<String>('talkCurrent')), findsNothing);
      }
      for (final Widget side in <Widget>[_card(priced), _page(priced)]) {
        await _pump(tester, side);
        expect(_textOf(tester, 'talkCurrent'), 'السعر الحالي: 42,000 ريال');
        expect(find.byKey(const ValueKey<String>('talkFirstPrice')), findsNothing);
        expect(find.byKey(const ValueKey<String>('talkState')), findsNothing);
      }
    });

    testWidgets('A-F5: an offer refused or withdrawn AFTER the price was agreed does not say «تم الاتفاق» in its header, above the step that says it was closed', (WidgetTester tester) async {
      // (status, the customer's last step, the contractor's last step)
      for (final (String status, String customerSays, String contractorSays) in <(String, String, String)>[
        ('rejected', 'رفضت هذا العرض', 'رفض العميل عرضك'),
        ('withdrawn', 'المقاول سحب عرضه', 'سحبت العرض'),
      ]) {
        final ServiceApplication q = _offer(rounds: _whole(), status: status);
        expect(q.isAgreed, isTrue, reason: 'CONTROL: the price was agreed');
        for (final bool customer in <bool>[true, false]) {
          await _pump(tester, customer ? _card(q) : _page(q));
          expect(_textOf(tester, 'talkCurrent'), 'السعر الحالي: 38,000 ريال', reason: '$status: the price that stood is still said');
          expect(find.byKey(const ValueKey<String>('talkState')), findsNothing, reason: '$status: no agreement line over a dead offer');
          expect(find.textContaining('تم الاتفاق'), findsNothing);
          expect(find.text(customer ? customerSays : contractorSays), findsOneWidget, reason: '$status: the last step says what became of it');
        }
      }
      // CONTROL: the same talk on a live offer says it, and so does one hired on it.
      for (final String status in <String>['pending', 'approved']) {
        await _pump(tester, _card(_offer(rounds: _whole(), status: status)));
        expect(_textOf(tester, 'talkState'), 'تم الاتفاق على 38,000 ريال', reason: status);
      }
    });

    testWidgets('the customer\'s «(رفضته)» stays on her card only', (WidgetTester tester) async {
      final List<Map<String, dynamic>> refused = <Map<String, dynamic>>[
        _r('contractor', 'counter', _h(3), price: 38000, note: 'هذا أقل سعر'),
        _r('customer', 'declined', _h(2), note: 'لا'),
      ];
      await _pump(tester, _card(_offer(rounds: refused)));
      expect(_textOf(tester, 'talkCurrent'), 'السعر الحالي: 38,000 ريال (رفضته)');
      await _pump(tester, _page(_offer(rounds: refused)));
      expect(_textOf(tester, 'talkCurrent'), 'السعر الحالي: 38,000 ريال');
    });

    testWidgets('«بانتظار ردك» on the contractor\'s page is said once: in the step that waits, beside the answers, not again in the header', (WidgetTester tester) async {
      final ServiceApplication q = _offer(rounds: <Map<String, dynamic>>[_r('customer', 'counter', _h(1), price: 36000, note: 'ميزانيتي محدودة')]);
      await _pump(tester, _page(q, answers: const Text('الإجابات', key: ValueKey<String>('theAnswers'))));
      expect(find.text('بانتظار ردك'), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('quoteStepWaitsOnYou')), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('talkState')), findsNothing);
      // A page whose doors are open but which hands no answers (CONTROL for the flag below: it is the LOCK that decides, A-F2) says it in the header.
      await _pump(tester, _page(q));
      expect(find.byKey(const ValueKey<String>('quoteStepWaitsOnYou')), findsNothing);
      expect(_textOf(tester, 'talkState'), 'بانتظار ردك');
      // Where the doors are SHUT (a closed or taken-down project, a block) there is no button to answer with: the header does not ask for
      // one (A-F2, B-L-3), and the lock line, further down, says why.
      for (final String lock in <String>[kOfferProjectClosedLine, kOfferProjectGoneLine, kOfferBlockedLine]) {
        await _pump(tester, _page(q, lockLine: lock));
        expect(find.text('بانتظار ردك'), findsNothing, reason: 'locked ($lock): nobody to ask');
        expect(find.byKey(const ValueKey<String>('talkState')), findsNothing);
        expect(find.byKey(const ValueKey<String>('quoteDetailsLock')), findsOneWidget, reason: 'and the page says why');
        expect(find.text(lock), findsOneWidget);
      }
    });
  });

  group('APP-DA-WHEN: the dates read the clock again each minute while the page is shown', () {
    ServiceApplication fresh() => _offer(rounds: <Map<String, dynamic>>[_r('customer', 'counter', const Duration(seconds: 30), price: 36000, note: 'سعر مقابل')]);

    testWidgets('the customer\'s card: «الآن» becomes «منذ دقيقة», then «منذ 3 دقائق», with no new read', (WidgetTester tester) async {
      await _pump(tester, _card(fresh()));
      expect(_textOf(tester, 'talkTime1'), 'الآن');
      await tester.pump(const Duration(seconds: 59));
      expect(_textOf(tester, 'talkTime1'), 'الآن', reason: 'not before the minute is over');
      await tester.pump(const Duration(seconds: 1));
      expect(_textOf(tester, 'talkTime1'), 'منذ دقيقة');
      await tester.pump(const Duration(minutes: 2));
      expect(_textOf(tester, 'talkTime1'), 'منذ 3 دقائق');
      // The offer sent said «منذ يومين» all along.
      expect(_textOf(tester, 'talkTime0'), 'منذ يومين');
    });

    testWidgets('the contractor\'s page re-draws the same way', (WidgetTester tester) async {
      await _pump(tester, _page(fresh()));
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('quoteWhen1'))).data, 'الآن');
      await tester.pump(const Duration(minutes: 1));
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('quoteWhen1'))).data, 'منذ دقيقة');
    });

    testWidgets('A-F7: a page covered by another route does not re-draw; shown again it draws the EXACT words at once (the minutes it was covered count), and the next minute moves on', (WidgetTester tester) async {
      final ValueNotifier<bool> shown = ValueNotifier<bool>(true);
      addTearDown(shown.dispose);
      await _pump(tester, ValueListenableBuilder<bool>(valueListenable: shown, builder: (BuildContext _, bool on, Widget? __) => TickerMode(enabled: on, child: _card(fresh()))));
      expect(_textOf(tester, 'talkTime1'), 'الآن');
      shown.value = false;
      await tester.pump();
      await tester.pump(const Duration(minutes: 3));
      expect(_textOf(tester, 'talkTime1'), 'الآن', reason: 'nobody sees it: it is not drawn again');
      shown.value = true;
      await tester.pump();
      // The message was 30 seconds old when the page opened; the page was covered for three minutes: 3 minutes 30 seconds.
      expect(_textOf(tester, 'talkTime1'), 'منذ 3 دقائق', reason: 'the covered minutes are not lost: the words are right the moment it is shown');
      await tester.pump(const Duration(minutes: 1));
      expect(_textOf(tester, 'talkTime1'), 'منذ 4 دقائق', reason: 'and the next minute moves on from there');
    });

    testWidgets('A-F7: the contractor\'s page, covered for two minutes: nothing redrawn, then the exact words the moment it is shown', (WidgetTester tester) async {
      final ValueNotifier<bool> shown = ValueNotifier<bool>(true);
      addTearDown(shown.dispose);
      await _pump(tester, ValueListenableBuilder<bool>(valueListenable: shown, builder: (BuildContext _, bool on, Widget? __) => TickerMode(enabled: on, child: _page(fresh()))));
      expect(_textOf(tester, 'quoteWhen1'), 'الآن');
      shown.value = false;
      await tester.pump();
      await tester.pump(const Duration(minutes: 2));
      expect(_textOf(tester, 'quoteWhen1'), 'الآن', reason: 'covered: not drawn again');
      shown.value = true;
      await tester.pump();
      expect(_textOf(tester, 'quoteWhen1'), 'منذ دقيقتين', reason: '30 seconds and the two minutes it was covered');
    });

    testWidgets('A-F6: ONE clock above a list of cards moves every card on at the minute, and is the only timer there is', (WidgetTester tester) async {
      int made = 0;
      await runZoned(
        () => _pump(
          tester,
          MinuteClockScope(
            now: _now,
            child: Column(children: <Widget>[for (int n = 0; n < 3; n++) NegotiationThread(application: fresh(), viewerIsCustomer: true, viewerImageUrl: _customerOwn)]),
          ),
        ),
        zoneSpecification: ZoneSpecification(createPeriodicTimer: (Zone self, ZoneDelegate parent, Zone zone, Duration period, void Function(Timer) f) {
          if (period == kMinuteTick) made++;
          return parent.createPeriodicTimer(zone, period, f);
        }),
      );
      expect(made, 1, reason: 'three cards, one timer');
      expect(<String>[for (final Element e in find.byKey(const ValueKey<String>('talkTime1')).evaluate()) (e.widget as Text).data!], <String>['الآن', 'الآن', 'الآن']);
      await tester.pump(const Duration(minutes: 1));
      expect(<String>[for (final Element e in find.byKey(const ValueKey<String>('talkTime1')).evaluate()) (e.widget as Text).data!],
          <String>['منذ دقيقة', 'منذ دقيقة', 'منذ دقيقة'], reason: 'every card moved on with the one clock');
      // Taken away, the one timer goes with it (the framework fails a test that leaves one).
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump(const Duration(minutes: 3));
    });

    testWidgets('the timer goes with the page: the tree is taken away and no timer is left (the framework fails a test that leaves one)', (WidgetTester tester) async {
      await _pump(tester, _card(fresh()));
      await tester.pump(const Duration(minutes: 2));
      await tester.pumpWidget(const SizedBox.shrink());
      await tester.pump(const Duration(minutes: 5));
      expect(find.byType(NegotiationThread), findsNothing);
    });
  });

  group('APP-DA-BIDI: a bubble reads in the direction of its own text, inside an Arabic page', () {
    for (final bool customer in <bool>[true, false]) {
      testWidgets('${customer ? 'the customer\'s card' : 'the contractor\'s page'}: English and numbers-first messages', (WidgetTester tester) async {
        final List<Map<String, dynamic>> rounds = <Map<String, dynamic>>[
          _r('customer', 'counter', _h(5), price: 36000, note: 'Can you do 36,000 SAR?'),
          _r('contractor', 'counter', _h(4), price: 38000, note: '38000 ريال هو أقل سعر'),
          _r('customer', 'counter', _h(3), price: 37000, note: '37,000 SAR final'),
          _r('contractor', 'counter', _h(2), price: 37500, note: '١٠٠٠'),
        ];
        await _pump(tester, customer ? _card(_offer(rounds: rounds)) : _page(_offer(rounds: rounds)));
        final List<TextDirection?> dirs = <TextDirection?>[
          for (int i = 1; i <= 4; i++) tester.widget<Text>(find.byKey(ValueKey<String>('${customer ? 'talkMessage' : 'quoteMessage'}$i'))).textDirection,
        ];
        expect(dirs, <TextDirection>[TextDirection.ltr, TextDirection.rtl, TextDirection.ltr, TextDirection.rtl],
            reason: 'English: left to right; digits then Arabic: right to left; digits then English: left to right; digits alone: the page');
      });
    }
  });

  group('APP-DIGITS: amounts and times are in Western digits, with grouping', () {
    testWidgets('the header, the titles and the times carry no Arabic-Indic digit; a message is shown as it was typed', (WidgetTester tester) async {
      final List<Map<String, dynamic>> rounds = <Map<String, dynamic>>[
        _r('customer', 'counter', _h(5), price: 150000, note: 'أقترح ١٥٠٠٠٠ ريال'),
        _r('contractor', 'counter', const Duration(minutes: 5), price: 170000, note: 'سعري 170000'),
      ];
      for (final Widget side in <Widget>[_card(_offer(price: 170000, rounds: rounds)), _page(_offer(price: 170000, rounds: rounds))]) {
        await _pump(tester, side);
        final String chrome = <String>[
          for (final Text t in tester.widgetList<Text>(find.byType(Text)))
            if (t.data != null && !(t.key is ValueKey<String> && ((t.key! as ValueKey<String>).value.startsWith('talkMessage') || (t.key! as ValueKey<String>).value.startsWith('quoteMessage')))) t.data!,
        ].join(' ');
        expect(chrome, contains('150,000 ريال'));
        expect(chrome, contains('السعر الحالي: 170,000 ريال'));
        expect(chrome, contains('منذ 5 دقائق'));
        expect(RegExp(r'[٠-٩]').hasMatch(chrome), isFalse, reason: 'no Arabic-Indic digit in the words the app draws');
        expect(find.text('أقترح ١٥٠٠٠٠ ريال'), findsOneWidget, reason: 'a message is the person\'s own text');
      }
    });
  });

  group('APP-GET at 19 (review B of push 4a, L-2): «هذه آخر جولة» and «انتهت جولات التفاوض» sit beside the buttons, and in the header', () {
    /// [n] rounds alternating the two sides from [first], each a counter with a message but the last, which is [lastKind].
    List<Map<String, dynamic>> alternate(int n, String first, {String lastKind = 'counter'}) => <Map<String, dynamic>>[
          for (int i = 0; i < n; i++)
            _r((i.isEven ? first : (first == 'customer' ? 'contractor' : 'customer')), i == n - 1 ? lastKind : 'counter', Duration(hours: 60 - i),
                price: i == n - 1 && lastKind != 'counter' ? 0 : 30000 + i * 100, note: 'جولة ${i + 1}'),
        ];
    const String lastRound = 'هذه آخر جولة: اقبل السعر أو ارفضه';
    const String over = 'انتهت جولات التفاوض';
    const Widget answers = Text('الإجابات', key: ValueKey<String>('theAnswers'));

    testWidgets('the contractor at the 19th round, the customer\'s counter waiting: the line is in the step with the answers, above them, and in the header', (WidgetTester tester) async {
      await _pump(tester, _page(_offer(rounds: alternate(19, 'customer')), answers: answers));
      final Finder step = find.byKey(const ValueKey<String>('quoteStep19'));
      expect(find.descendant(of: step, matching: find.byKey(const ValueKey<String>('theAnswers'))), findsOneWidget);
      expect(tester.widget<Text>(find.descendant(of: step, matching: find.byKey(const ValueKey<String>('quoteStepWaitsOnYou')))).data, lastRound);
      expect(tester.getRect(find.byKey(const ValueKey<String>('quoteStepWaitsOnYou'))).bottom,
          lessThanOrEqualTo(tester.getRect(find.byKey(const ValueKey<String>('theAnswers'))).top), reason: 'the line is above the buttons it explains');
      expect(_textOf(tester, 'talkState'), lastRound, reason: 'and the header says it at the top');
      expect(find.text('بانتظار ردك'), findsNothing, reason: 'at the 19th round it is the line, not «بانتظار ردك»');
    });

    testWidgets('the customer at the 19th round, the contractor\'s counter waiting: the same line beside her answers and in her header', (WidgetTester tester) async {
      await _pump(
        tester,
        NegotiationThread(
            application: _offer(rounds: alternate(19, 'contractor')), viewerIsCustomer: true, answers: answers, viewerImageUrl: _customerOwn, now: _now),
      );
      final Finder step = find.byKey(const ValueKey<String>('talkMove19'));
      expect(find.descendant(of: step, matching: find.byKey(const ValueKey<String>('theAnswers'))), findsOneWidget);
      expect(_textOf(tester, 'talkTag19'), lastRound);
      expect(tester.getRect(find.byKey(const ValueKey<String>('talkTag19'))).bottom, lessThanOrEqualTo(tester.getRect(find.byKey(const ValueKey<String>('theAnswers'))).top));
      expect(_textOf(tester, 'talkState'), lastRound);
      expect(find.text(lastRound), findsNWidgets(2), reason: 'the header, and beside the buttons');
    });

    testWidgets('A-F2: the contractor at the 19th round under a closed project, a taken-down one or a block: no «هذه آخر جولة» above buttons that are not there', (WidgetTester tester) async {
      final ServiceApplication q = _offer(rounds: alternate(19, 'customer'));
      for (final String lock in <String>[kOfferProjectClosedLine, kOfferProjectGoneLine, kOfferBlockedLine]) {
        await _pump(tester, _page(q, lockLine: lock, project: _project()));
        expect(find.text(lastRound), findsNothing, reason: 'locked ($lock): not in the header, and no answers to put it beside');
        expect(find.text('بانتظار ردك'), findsNothing);
        expect(find.byKey(const ValueKey<String>('talkState')), findsNothing);
        expect(find.text(lock), findsOneWidget, reason: 'the lock line says why');
      }
      // CONTROL: the same offer with the doors open says it (the first test of this group).
      await _pump(tester, _page(q, answers: answers));
      expect(_textOf(tester, 'talkState'), lastRound);
    });

    testWidgets('A-F2: the customer at the 19th round of a blocked contractor or a closed project: the header does not say «اقبل السعر أو ارفضه» over a decision that cannot be accepted', (WidgetTester tester) async {
      final ServiceApplication q = _offer(rounds: alternate(19, 'contractor'));
      for (final (String what, bool blocked, bool closed, String decision) in <(String, bool, bool, String)>[
        ('a blocked contractor', true, false, kCustomerBlockedDecisionLine),
        ('a closed project', false, true, kCustomerClosedDecisionLine),
      ]) {
        await _pump(tester, NegotiationThread(application: q, viewerIsCustomer: true, pairBlocked: blocked, projectClosed: closed, viewerImageUrl: _customerOwn, now: _now));
        expect(find.text(lastRound), findsNothing, reason: '$what: the header must not say «accept» where the step under it says it cannot be');
        expect(find.byKey(const ValueKey<String>('talkState')), findsNothing, reason: '$what: nothing waits on her that she can answer');
        expect(find.text(decision), findsOneWidget, reason: '$what: the decision step says what is left');
      }
      // The same at an early round: «بانتظار ردك» is not said over a block either, and is said with the doors open.
      final ServiceApplication early = _offer(rounds: alternate(3, 'contractor'));
      await _pump(tester, NegotiationThread(application: early, viewerIsCustomer: true, pairBlocked: true, viewerImageUrl: _customerOwn, now: _now));
      expect(find.text('بانتظار ردك'), findsNothing);
      await _pump(tester, NegotiationThread(application: early, viewerIsCustomer: true, viewerImageUrl: _customerOwn, now: _now));
      expect(_textOf(tester, 'talkState'), 'بانتظار ردك');
      // CONTROL: open doors, the same offer and her answers: the line, in the header and beside the buttons.
      await _pump(tester, NegotiationThread(application: q, viewerIsCustomer: true, answers: answers, viewerImageUrl: _customerOwn, now: _now));
      expect(find.text(lastRound), findsNWidgets(2));
    });

    testWidgets('the end of the talk and an agreement are still said where the doors are shut: they ask nothing', (WidgetTester tester) async {
      final ServiceApplication ended = _offer(rounds: alternate(19, 'customer', lastKind: 'declined'));
      await _pump(tester, _page(ended, lockLine: kOfferProjectClosedLine));
      expect(_textOf(tester, 'talkState'), over, reason: 'the talk is over whoever can or cannot answer: that asks nothing of anyone');
    });

    testWidgets('at the 18th round nothing says «آخر جولة»; the contractor\'s own 19th counter waiting on the customer says it to nobody', (WidgetTester tester) async {
      await _pump(tester, _page(_offer(rounds: alternate(18, 'contractor')), answers: answers));
      expect(find.text(lastRound), findsNothing);
      expect(_textOf(tester, 'quoteStepWaitsOnYou'), 'بانتظار ردك');
      await _pump(tester, _page(_offer(rounds: alternate(19, 'contractor'))));
      expect(find.text(lastRound), findsNothing, reason: 'his own counter is the last one; the customer\'s page says it to her');
      expect(_textOf(tester, 'talkState'), 'بانتظار رد العميل');
    });

    for (final bool customer in <bool>[true, false]) {
      testWidgets('${customer ? 'the customer' : 'the contractor'} after the 19th round was refused: the header and the decision step say the talk is over', (WidgetTester tester) async {
        final ServiceApplication q = _offer(rounds: alternate(19, customer ? 'contractor' : 'customer', lastKind: 'declined').toList());
        // 19 rounds, the last a refusal: nobody may counter and nothing waits.
        await _pump(tester, customer ? _card(q) : _page(q));
        expect(q.isTalkOver, isTrue);
        expect(_textOf(tester, 'talkState'), over);
        final Finder tag = find.byKey(ValueKey<String>(customer ? 'talkTag20' : 'quoteStepTalkOver'));
        expect(tester.widget<Text>(tag).data, over);
        // It sits in the decision step, the last of the path.
        expect(find.descendant(of: find.byKey(ValueKey<String>(customer ? 'offerPathOutcome' : 'quoteStep20')), matching: find.byKey(ValueKey<String>(customer ? 'talkTag20' : 'quoteStepTalkOver'))), findsOneWidget);
      });
    }

    testWidgets('an agreed talk, an offer no longer pending and a talk with moves left say nothing of the end', (WidgetTester tester) async {
      await _pump(tester, _card(_offer(rounds: _whole())));
      expect(find.text(over), findsNothing);
      await _pump(tester, _page(_offer(rounds: alternate(5, 'customer', lastKind: 'declined'))));
      expect(find.text(over), findsNothing, reason: 'five rounds: the talk goes on');
    });
  });

  group('THE CARD\'S BUTTON says what its sheet is called (B3 re-check B, NIT)', () {
    Future<void> button(WidgetTester tester, ServiceApplication q, String label) async {
      await _pump(tester, QuoteJourney(application: q, project: _project(), myPhone: '', onSetPrice: () {}, now: _now));
      expect(find.descendant(of: find.byKey(const ValueKey<String>('offerPathSetPrice')), matching: find.text(label)), findsOneWidget);
      // The button and the sheet it opens agree: the sheet's own title is the same words.
      expect(SetPriceNeeds.of(q).title, label);
    }

    testWidgets('only the period owed on a priced offer: «حدد مواعيد التنفيذ»', (WidgetTester tester) async {
      await button(tester, _offerNoDates(price: 42000), kSetDatesButton);
      expect(find.text('حدد السعر'), findsNothing);
    });

    testWidgets('the price owed, alone or with the period: «حدد السعر»', (WidgetTester tester) async {
      await button(tester, _offer(price: 0, filed: 0), kSetPriceButton);
      await button(tester, _offerNoDates(price: 0), kSetPriceButton);
      expect(find.text('حدد مواعيد التنفيذ'), findsNothing);
    });
  });

  group('APP-DA-LONG / APP-SCALE (LY2, LY3): a long message and long names wrap without overflow, at 320 and 360 wide, text ×1 and ×1.3', () {
    // Marks and emoji: «بَ» is two code points, «😀» one (two UTF-16 units), «👨‍👩‍👧» five. Every message is at most 500 code points: the
    // database's CHECK on a step's message (0513), and a round's note is held to 280. The old limit of 1000 can no longer be on a page.
    final Map<String, String> messages = <String, String>{
      'L code points of letters with their marks, no space': 'بَ' * (kMaxQuoteMessage ~/ 2),
      'L emoji, no space': '😀' * kMaxQuoteMessage,
      'a family of emoji run together': '👨‍👩‍👧' * (kMaxQuoteMessage ~/ 5),
      'words, marks and emoji at L': cutTextToCodePoints(List<String>.generate(100, (int i) => 'سعرٌ٣😀').join(' '), kMaxQuoteMessage),
      'plain words at L': cutTextToCodePoints(List<String>.filled(30, _words).join(), kMaxQuoteMessage),
    };
    for (final MapEntry<String, String> m in messages.entries) {
      for (final double width in <double>[320, 360]) {
        for (final double scale in <double>[1.0, 1.3]) {
          for (final bool customer in <bool>[true, false]) {
            testWidgets('${m.key}: ${customer ? 'customer\'s card' : 'contractor\'s page'}, $width wide, ×$scale', (WidgetTester tester) async {
              final ServiceApplication q = _offer(
                contractorName: 'مؤسسة ${'الإنشاءات الحديثة ' * 3}للمقاولات العامة',
                rounds: <Map<String, dynamic>>[
                  _r('customer', 'counter', _h(5), price: 36000, note: 'ميزانيتي محدودة'),
                  _r('contractor', 'counter', _h(4), price: 38000, note: 'قصيرة'),
                ],
                changes: <Map<String, dynamic>>[_change(1, 'details', <String>['message'], _h(2), message: m.value)],
              );
              final AskedService project = _project(firstName: 'عبدالعزيز بن عبدالرحمن بن فيصل آل سعود الكبير');
              await _pump(tester, customer ? _card(q, project: project) : _page(q, project: project), width: width, scale: scale);
              expect(tester.takeException(), isNull, reason: 'no overflow');
              final Finder bubble = find.byKey(ValueKey<String>(customer ? 'talkNote3' : 'quoteNote3'));
              expect(bubble, findsOneWidget);
              final Rect r = tester.getRect(bubble);
              expect(r.left, greaterThanOrEqualTo(0));
              expect(r.right, lessThanOrEqualTo(width + 0.5), reason: 'the bubble stays inside the screen');
              // The whole text is in the tree: a fold clips what is drawn, never the string.
              expect(find.text(m.value), findsOneWidget);
              // «عرض المزيد» is under the bubble exactly where its message was cut at six lines, and nowhere else on the page.
              final RenderParagraph paragraph = tester.renderObject<RenderParagraph>(
                  find.descendant(of: find.byKey(ValueKey<String>(customer ? 'talkMessage3' : 'quoteMessage3')), matching: find.byType(RichText)));
              expect(find.text('عرض المزيد'), paragraph.didExceedMaxLines ? findsOneWidget : findsNothing);
              expect(find.descendant(of: bubble, matching: find.text('عرض المزيد')), paragraph.didExceedMaxLines ? findsOneWidget : findsNothing);
              final Finder name = find.byKey(ValueKey<String>(customer ? 'talkWriter1' : 'quoteWriter1'));
              expect(tester.getRect(name).right, lessThanOrEqualTo(width + 0.5));
            });
          }
        }
      }
    }
  });

  group('B-L-4: a message taller than 8 lines is folded to 6 behind «عرض المزيد», which unfolds it in place and for good', () {
    const String more = 'عرض المزيد';
    String lines(int n) => List<String>.generate(n, (int i) => 'سطر ${i + 1} من الرسالة').join('\n');
    ServiceApplication carrying(List<String> messages, {List<Map<String, dynamic>> rounds = const <Map<String, dynamic>>[]}) => _offer(
          rounds: rounds,
          changes: <Map<String, dynamic>>[
            // The last is the newest; its moment is 30 seconds ago, so a minute redraws its date.
            for (int i = 0; i < messages.length; i++)
              _change(i + 1, 'details', <String>['message'], i == messages.length - 1 ? const Duration(seconds: 30) : _h(5 - i), message: messages[i]),
          ],
        );
    Finder moreIn(String noteKey) => find.descendant(of: find.byKey(ValueKey<String>(noteKey)), matching: find.text(more));
    /// A line of the message (13 at 1.5), which the engine rounds up to a whole pixel: the tolerance is 0.6 a line, far below the 17 that
    /// separate six lines from seven.
    double lineHeight(double scale) => 13.r * 1.5 * scale;

    test('the label is the app\'s own «عرض المزيد»', () {
      expect(more, 'عرض المزيد');
    });

    for (final bool customer in <bool>[true, false]) {
      for (final double width in <double>[320, 360]) {
        for (final double scale in <double>[1.0, 1.3]) {
          testWidgets('500 code points on ${customer ? 'the customer\'s card' : 'the contractor\'s page'}, $width wide, ×$scale: folded to six lines, the name still shown, «عرض المزيد» under it', (WidgetTester tester) async {
            final String text = cutTextToCodePoints(List<String>.filled(30, _words).join(), kMaxQuoteMessage);
            expect(text.runes.length, kMaxQuoteMessage, reason: 'CONTROL: the longest message a step can carry');
            await _pump(tester, customer ? _card(carrying(<String>[text])) : _page(carrying(<String>[text])), width: width, scale: scale);
            final String note = customer ? 'talkNote1' : 'quoteNote1';
            final Finder message = find.byKey(ValueKey<String>(customer ? 'talkMessage1' : 'quoteMessage1'));
            expect(tester.widget<Text>(message).maxLines, 6);
            expect(tester.widget<Text>(message).data, text, reason: 'the whole text is in the tree');
            final RenderParagraph p = tester.renderObject<RenderParagraph>(find.descendant(of: message, matching: find.byType(RichText)));
            expect(p.didExceedMaxLines, isTrue, reason: 'the message is longer than the six lines it shows');
            expect(p.size.height, closeTo(6 * lineHeight(scale), 6 * 0.6), reason: 'six lines, not seven and not twelve');
            expect(moreIn(note), findsOneWidget);
            // The name is above the message and in view.
            final Finder name = find.byKey(ValueKey<String>(customer ? 'talkWriter1' : 'quoteWriter1'));
            expect(tester.getRect(name).bottom, lessThanOrEqualTo(tester.getRect(message).top + 1));
            expect(tester.getRect(name).right, lessThanOrEqualTo(width + 0.5));
            // The button is under the message, inside the bubble.
            expect(tester.getRect(find.text(more)).top, greaterThanOrEqualTo(tester.getRect(message).bottom - 1));
            expect(tester.getRect(find.text(more)).bottom, lessThanOrEqualTo(tester.getRect(find.byKey(ValueKey<String>(note))).bottom + 0.5));
            expect(tester.takeException(), isNull);
          });
        }
      }
    }

    testWidgets('the threshold is eight lines: seven and eight are shown whole, nine are folded (the lines are explicit, so it holds in any face)', (WidgetTester tester) async {
      for (final int n in <int>[1, 7, 8]) {
        await _pump(tester, _card(carrying(<String>[lines(n)])));
        final RenderParagraph p = tester.renderObject<RenderParagraph>(find.descendant(of: find.byKey(const ValueKey<String>('talkMessage1')), matching: find.byType(RichText)));
        expect(find.text(more), findsNothing, reason: '$n lines: nothing to fold');
        expect(tester.widget<Text>(find.byKey(const ValueKey<String>('talkMessage1'))).maxLines, isNull);
        expect(p.didExceedMaxLines, isFalse);
        expect(p.size.height, closeTo(n * lineHeight(1.0), n * 0.6), reason: '$n lines, all of them');
      }
      await _pump(tester, _card(carrying(<String>[lines(9)])));
      expect(find.text(more), findsOneWidget, reason: '9 lines: folded');
      final RenderParagraph nine = tester.renderObject<RenderParagraph>(find.descendant(of: find.byKey(const ValueKey<String>('talkMessage1')), matching: find.byType(RichText)));
      expect(nine.size.height, closeTo(6 * lineHeight(1.0), 6 * 0.6));
      // The same on the contractor's page, and at text ×1.3: the lines are explicit, so the count does not move with the scale.
      await _pump(tester, _page(carrying(<String>[lines(8)])), scale: 1.3);
      expect(find.text(more), findsNothing);
      await _pump(tester, _page(carrying(<String>[lines(9)])), scale: 1.3);
      expect(find.text(more), findsOneWidget);
    });

    testWidgets('a short message has no «عرض المزيد», and neither has a bubble that is not a message', (WidgetTester tester) async {
      await _pump(tester, _card(_offer(rounds: _whole())));
      expect(find.byType(StepComment), findsNWidgets(3));
      expect(find.text(more), findsNothing);
      await _pump(tester, _page(_offer(rounds: _whole(), schedule: _schedule())));
      expect(find.text(more), findsNothing);
    });

    testWidgets('«عرض المزيد» unfolds that bubble in place and for good: all the lines, no button, no «عرض أقل», the other long bubble still folded', (WidgetTester tester) async {
      await _pump(tester, _card(carrying(<String>[lines(9), lines(10)])));
      // Steps: 0 the offer sent, 1 the older message change, 2 the newer one.
      expect(find.text(more), findsNWidgets(2));
      await tester.tap(moreIn('talkNote1'));
      await tester.pump();
      final RenderParagraph first = tester.renderObject<RenderParagraph>(find.descendant(of: find.byKey(const ValueKey<String>('talkMessage1')), matching: find.byType(RichText)));
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('talkMessage1'))).maxLines, isNull);
      expect(first.size.height, closeTo(9 * lineHeight(1.0), 9 * 0.6), reason: 'all nine lines');
      expect(moreIn('talkNote1'), findsNothing, reason: 'the button is gone');
      expect(moreIn('talkNote2'), findsOneWidget, reason: 'the other bubble still holds its own fold');
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('talkMessage2'))).maxLines, 6);
      expect(find.text('عرض أقل'), findsNothing, reason: 'there is no way back');
      expect(find.textContaining('أقل'), findsNothing);
      // The second, driven while the first still holds its own unfolded state: neither takes the other back.
      await tester.tap(moreIn('talkNote2'));
      await tester.pump();
      expect(find.text(more), findsNothing);
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('talkMessage1'))).maxLines, isNull);
      expect(tester.widget<Text>(find.byKey(const ValueKey<String>('talkMessage2'))).maxLines, isNull);
      expect(tester.takeException(), isNull);
    });

    for (final bool customer in <bool>[true, false]) {
      testWidgets('an unfolded bubble stays unfolded across the minute redraw and a re-read that puts a step before it (${customer ? 'the customer\'s card' : 'the contractor\'s page'}); the other bubble stays folded', (WidgetTester tester) async {
        final String a = lines(9), b = lines(10);
        final String note = customer ? 'talkNote' : 'quoteNote', when = customer ? 'talkTime' : 'quoteWhen';
        Widget side(ServiceApplication q) => customer ? _card(q) : _page(q);
        // B is the older message change (step 1), A the newer, 30 seconds old (step 2): a minute moves its date.
        await _pump(tester, side(carrying(<String>[b, a])));
        expect(_textOf(tester, '${when}2'), 'الآن');
        await tester.tap(moreIn('${note}2'));
        await tester.pump();
        expect(moreIn('${note}2'), findsNothing, reason: 'A is unfolded');
        expect(moreIn('${note}1'), findsOneWidget, reason: 'B is folded');
        // The minute redraw: the date moved, and A stayed unfolded.
        await tester.pump(const Duration(minutes: 1));
        expect(_textOf(tester, '${when}2'), 'منذ دقيقة', reason: 'CONTROL: the page was drawn again');
        expect(find.text(a), findsOneWidget);
        expect(moreIn('${note}2'), findsNothing, reason: 'A stays unfolded');
        expect(moreIn('${note}1'), findsOneWidget, reason: 'B stays folded');
        // The re-read: the server's answer now has an older step as well (a round 20 hours old), so A and B move down one place in the list.
        await _rePump(
          tester,
          side(carrying(<String>[b, a], rounds: <Map<String, dynamic>>[_r('customer', 'counter', _h(20), price: 36000, note: 'ميزانيتي محدودة')])),
        );
        expect(find.text('ميزانيتي محدودة'), findsOneWidget, reason: 'CONTROL: the new step is drawn, before the others');
        expect(moreIn('${note}3'), findsNothing, reason: 'A (now step 3) stays unfolded: its state went with it');
        expect(moreIn('${note}2'), findsOneWidget, reason: 'B (now step 2) stays folded: A\'s state did not move onto the step now in A\'s old place');
        expect(tester.widget<Text>(find.byKey(ValueKey<String>('${customer ? 'talkMessage' : 'quoteMessage'}3'))).data, a);
        expect(tester.widget<Text>(find.byKey(ValueKey<String>('${customer ? 'talkMessage' : 'quoteMessage'}2'))).data, b);
        expect(tester.takeException(), isNull);
      });
    }
  });
}
