// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «عروضي», DRAWN: its nine chips with their counts, the line under the chosen one, the order menu, and what a tap on
// each asks the server. The owner, 16 Nov 2026, first-hand: «in the offers page add closed , add a lof of filters like
// all, open, closed , acccepted , done , there should be all the filters … with each filter add the number of the offers
// there and the add sorting too and the default should be the latest»; and their names, 17 Nov 2026, first-hand: «1-the
// user applies and the contractor did not pick any so the offer should be active only 2-… accepted and going 3-…
// accepted and completed 4-… refused check more cases», then «go on and do your picks»; and the ninth the same day,
// first-hand: «all the other offer states gets a notification as refused or better status (not picked) 2-the user offer
// moves to accepted - going with a button on the card that has message the normal user about the project» — «لم يُختر»,
// and «مراسلة العميل» on work won. The page is pumped over a store
// that records every question it is asked and answers each chip with its own rows and the server's counts. Every word
// expected is written out here, never read from the page's code.
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/api/contractor_quotes.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/saved_remote.dart' show isApiId;
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/chat_message_model.dart';
import 'package:real_state/data/models/chat_thread_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/my_offer.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show userPhone;
import 'package:real_state/ui/pages/chat_room_page.dart';
import 'package:real_state/ui/pages/my_offers_page.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160052';

/// The server's counts for this contractor, as D19's first page sends them.
/// `active` is an older build's «نشطة», which the server still counts and this build reads nowhere.
const Map<String, int> _counts = <String, int>{
  'all': 14, 'active': 2, 'open': 1, 'accepted': 1, 'done': 1, 'notPicked': 3, 'notAccepted': 2, 'withdrawn': 1, 'cancelled': 1,
  'closed': 4,
};

/// The chips' words, in order, and each one's count: written out.
const List<String> _labels = <String>['الكل', 'نشط', 'مقبول - جارٍ', 'مقبول - مكتمل', 'لم يُختر', 'مرفوض', 'مسحوب', 'ملغي', 'مغلق'];
const List<String> _wires = <String>['all', 'open', 'accepted', 'done', 'notPicked', 'notAccepted', 'withdrawn', 'cancelled', 'closed'];

/// The customer's account, as J2 by hire answers it, and the project's conversation.
const String _customerAccount = '01a0c1d2-0000-7000-8000-00000000cc61';
const String _thread = '01a0c1d2-0000-7000-8000-00000000ff61';

/// One offer row as the API client builds it: the quote, its project's address and summary, and the chip.
PageRow _row(String id, String? chip, String summary, {String status = 'pending', bool lostToHire = false}) =>
    PageRow(id: 'q-$id', data: <String, dynamic>{
      'contractorPhone': _me, 'contractorName': 'مقاول', 'status': status, 'message': 'عرض', 'price': 42000,
      'projectApiId': '01a0c1d2-0000-7000-8000-0000000000$id', 'date': '2026-11-1${id.substring(1)}T08:00:00.000Z',
      'projectSummary': summary, 'chip': chip, 'lostToHire': lostToHire,
    });

/// The project address of row [n].
String _projectOf(String n) => '01a0c1d2-0000-7000-8000-0000000000$n';

/// The app's conversations: J2 BY HIRE where [byHire] (recorded `hire:<project>|<summary>`), refused with [refusal] when one is
/// set; J3 answers [room], or fails where [roomFails]. A room it opens holds no message.
class _Chat implements ChatStore {
  _Chat({this.byHire = true, this.room, this.roomFails = false, this.refusal});
  final bool byHire;
  final ChatThreadModel? room;
  final bool roomFails;
  final ApiException? refusal;
  final List<String> opened = <String>[];
  final List<String> read = <String>[];

  @override
  bool canOpen(ChatParty other) => byHire && isApiId(other.hiredOnRequestId);
  @override
  Future<ChatOpened> open(
      {required String myPhone, required String myName, required ChatParty other, String projectSummary = '', String requestId = ''}) async {
    opened.add('hire:${other.hiredOnRequestId}|$projectSummary');
    if (refusal != null) throw refusal!;
    return const ChatOpened(chatId: _thread, otherKey: _customerAccount);
  }

  @override
  Future<ChatThreadModel?> thread(String chatId, {required String myPhone}) async {
    read.add('$chatId|$myPhone');
    if (roomFails) throw const ApiException(0, 'network');
    return room;
  }

  @override
  Stream<List<ChatMessageModel>> watchRecentMessages(String chatId, {required String myPhone}) =>
      Stream<List<ChatMessageModel>>.value(const <ChatMessageModel>[]);
  @override
  Future<void> markRead({required String chatId, required String myPhone}) async {}
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// The project's conversation as J3 names it: me by my phone, the customer by their account and their name.
ChatThreadModel _room({String name = 'خالد'}) => ChatThreadModel(
      id: _thread, participants: const <String>[_me, _customerAccount],
      participantNames: <String, String>{_customerAccount: name}, lastMessageText: '', lastMessageAt: DateTime(2026, 11, 17),
      lastMessageSender: '', unread: const <String, int>{}, advertKind: 'request', advertId: _projectOf('03'),
      projectSummary: 'دهان واجهة فيلا',
    );

class _Quotes implements ContractorQuotes {
  _Quotes([Map<OfferFilter, List<PageRow>>? rows])
      : byChip = rows ??
            <OfferFilter, List<PageRow>>{
              OfferFilter.all: <PageRow>[_row('01', 'open', 'تركيب مظلة سيارات'), _row('02', 'closed', 'ترميم دورة مياه')],
              OfferFilter.closed: <PageRow>[_row('02', 'closed', 'ترميم دورة مياه')],
            };

  /// Every question asked: «chip|order|from the top».
  final List<String> asked = <String>[];

  /// What each chip holds; a chip with no entry is empty.
  final Map<OfferFilter, List<PageRow>> byChip;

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

/// «عروضي» on a phone of [size] logical pixels at [ratio], text at [scale], over a store answering each chip with [rows].
Future<_Quotes> _open(WidgetTester tester,
    {Size size = const Size(412, 915),
    double ratio = 2.625,
    double scale = 1,
    Map<OfferFilter, List<PageRow>>? rows,
    _Chat? chat}) async {
  tester.view
    ..physicalSize = Size(size.width * ratio, size.height * ratio)
    ..devicePixelRatio = ratio;
  addTearDown(tester.view.reset);
  final _Quotes quotes = _Quotes(rows);
  final _Contractor users = _Contractor(quotes);
  addTearDown(users.close);
  // A fresh tree each time: a page kept from an earlier pump would keep the cubit its first build read.
  await tester.pumpWidget(const SizedBox());
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MediaQuery(
      data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(scale)),
      // The providers stand above the app, where a room the page pushes finds them; no chat at all unless one is given.
      child: chat == null
          ? MaterialApp(home: BlocProvider<UsersCubit>.value(value: users, child: const MyOffersPage()))
          : MultiBlocProvider(
              providers: <BlocProvider<dynamic>>[
                BlocProvider<UsersCubit>.value(value: users),
                BlocProvider<ChatCubit>(create: (_) => ChatCubit(store: chat)),
              ],
              child: const MaterialApp(home: MyOffersPage()),
            ),
    ),
  ));
  await _frames(tester);
  return quotes;
}

Finder _chip(String wire) => find.byKey(ValueKey<String>('offerChip:$wire'));

/// The status pill on the card of the offer on project [n] (its `_row` id).
Finder _pill(String n) => find.byKey(ValueKey<String>('offerStatus:api:01a0c1d2-0000-7000-8000-0000000000$n'));

/// The colour the pill of project [n] writes its word in.
Color? _pillInk(WidgetTester tester, String n) =>
    tester.widget<Text>(find.descendant(of: _pill(n), matching: find.byType(Text))).style?.color;

/// How thick the card around the pill of project [n] is drawn: the first box with a border above the pill.
double _cardBorder(WidgetTester tester, String n) {
  for (final Container box in tester.widgetList<Container>(find.ancestor(of: _pill(n), matching: find.byType(Container)))) {
    final Decoration? d = box.decoration;
    if (d is BoxDecoration && d.border is Border) return (d.border! as Border).top.width;
  }
  throw StateError('no card around the pill of $n');
}

/// The chip scrolled into view (nine do not fit across a phone), then tapped: a tap that misses fails the test.
Future<void> _tapChip(WidgetTester tester, String wire) async {
  await tester.ensureVisible(_chip(wire));
  await _frames(tester);
  await tester.tap(_chip(wire));
  await _frames(tester);
}

/// «مراسلة العميل» on the card of the offer on project [n].
Finder _message(String n) => find.byKey(ValueKey<String>('offerMessageCustomer:api:${_projectOf(n)}'));

void main() {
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

  testWidgets('THE NINE CHIPS, in the owner\'s words and this order, each with how many offers it holds; «الكل» chosen, '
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
        reason: '«مقبول - جارٍ», «the most important ones», carries the star');
    expect(find.byIcon(Icons.star_rounded), findsOneWidget, reason: 'one chip carries the star');
    expect(tester.getSemantics(_chip('all')), isSemantics(isSelected: true, isButton: true, hasTapAction: true));
    expect(tester.getSemantics(_chip('open')), isSemantics(isSelected: false, isButton: true));
    expect(find.descendant(of: find.byKey(const ValueKey<String>('offersSort')), matching: find.text('الأحدث')), findsOneWidget);
    expect(find.text('كل عروضك على المشاريع'), findsOneWidget, reason: 'the line under «الكل»');
    // No «ملخص عروضك» above the chips, and no commission (the owner, 17 Nov 2026, first-hand: «remove the commission and
    // the box ontop of my offers no need for it now»). The page is drawn: the chips and their counts were found above.
    for (final String gone in <String>['ملخص عروضك', 'أعمال مقبولة', 'عروض نشطة', 'قيد المراجعة']) {
      expect(find.text(gone), findsNothing, reason: gone);
    }
    expect(find.textContaining('عمولة'), findsNothing, reason: 'no commission on «عروضي»');
    expect(find.textContaining('ملخص'), findsNothing);
  });

  testWidgets('A TAP ON A CHIP asks the server for that chip from the top, keeps the order, says what the chip holds, and '
      'draws its offers; a waiting offer on a closed project says «مغلق» on its card', (WidgetTester tester) async {
    final _Quotes quotes = await _open(tester);
    expect(find.text('تركيب مظلة سيارات'), findsOneWidget, reason: 'CONTROL: «الكل» drew both');
    expect(find.descendant(of: _pill('01'), matching: find.text('نشط')), findsOneWidget, reason: 'a waiting offer is «نشط»');
    expect(<Color?>[_pillInk(tester, '01'), _pillInk(tester, '02')], <Color?>[const Color(0xFFB07A05), Colors.black54],
        reason: 'a waiting offer in amber, one nobody will decide in grey');
    expect(find.text('أرسلت عرضك ولم يختر العميل أحدًا بعد'), findsNothing, reason: 'CONTROL: «نشط»\'s line, not chosen');
    await _tapChip(tester, 'closed');
    expect(quotes.asked.last, 'closed|latest|true');
    expect(find.text('أُغلق المشروع قبل أن يختار العميل أحدًا، أو لم يعد متاحًا'), findsOneWidget);
    expect(find.text('تركيب مظلة سيارات'), findsNothing);
    expect(find.text('ترميم دورة مياه'), findsOneWidget);
    expect(find.descendant(of: _pill('02'), matching: find.text('مغلق')), findsOneWidget);
    expect(find.descendant(of: _pill('02'), matching: find.text('نشط')), findsNothing, reason: 'nobody will decide an offer on a closed project');
    expect(find.descendant(of: _chip('closed'), matching: find.text('4')), findsOneWidget, reason: 'the counts stay every chip\'s');
    await _tapChip(tester, 'open');
    expect(quotes.asked.last, 'open|latest|true');
    expect(find.text('أرسلت عرضك ولم يختر العميل أحدًا بعد'), findsOneWidget);
  });

  testWidgets('AN ACCEPTED OFFER ON A CANCELLED PROJECT says «ملغي» under «ملغي» and is not drawn as work won; one going '
      'on says «مقبول - جارٍ» and is', (WidgetTester tester) async {
    final PageRow going = _row('03', 'accepted', 'دهان واجهة فيلا', status: 'approved');
    final PageRow called = _row('04', 'cancelled', 'تركيب بلاط حمام', status: 'approved');
    final _Quotes quotes = await _open(tester, rows: <OfferFilter, List<PageRow>>{
      OfferFilter.all: <PageRow>[going, called],
      OfferFilter.accepted: <PageRow>[going],
      OfferFilter.cancelled: <PageRow>[called],
    });
    expect(find.descendant(of: _pill('03'), matching: find.text('مقبول - جارٍ')), findsOneWidget);
    expect(find.descendant(of: _pill('04'), matching: find.text('ملغي')), findsOneWidget);
    expect(<double>[_cardBorder(tester, '03'), _cardBorder(tester, '04')], <double>[1.4, 1],
        reason: 'the accent\'s thicker edge is work won and standing');
    expect(<Color?>[_pillInk(tester, '03'), _pillInk(tester, '04')], <Color?>[const Color.fromRGBO(48, 101, 67, 1), Colors.black54],
        reason: 'work going on in the accent, a cancelled one in grey');
    await _tapChip(tester, 'cancelled');
    expect(quotes.asked.last, 'cancelled|latest|true');
    expect(find.text('قُبل عرضك ثم ألغى العميل المشروع، أو أُلغي عرضك لأن العميل حظرك، أو ألغى المشرف المشروع'), findsOneWidget);
    expect(find.text('تركيب بلاط حمام'), findsOneWidget);
    expect(find.text('دهان واجهة فيلا'), findsNothing);
    await _tapChip(tester, 'accepted');
    expect(find.text('قبل العميل عرضك والعمل جارٍ'), findsOneWidget);
    expect(find.text('دهان واجهة فيلا'), findsOneWidget);
    expect(find.text('تركيب بلاط حمام'), findsNothing);
  });

  testWidgets('AN EMPTY CHIP names itself, in words that follow «عروض»', (WidgetTester tester) async {
    await _open(tester);
    await _tapChip(tester, 'done');
    expect(find.text('لا توجد عروض مكتملة بعد'), findsOneWidget);
    await _tapChip(tester, 'accepted');
    expect(find.text('لا توجد عروض مقبولة قيد التنفيذ'), findsOneWidget);
    await _tapChip(tester, 'cancelled');
    expect(find.text('لا توجد عروض ملغاة'), findsOneWidget);
    await _tapChip(tester, 'open');
    expect(find.text('لا توجد عروض نشطة'), findsOneWidget);
    await _tapChip(tester, 'notPicked');
    expect(find.text('لا توجد عروض لم يخترها العميل'), findsOneWidget);
    await _tapChip(tester, 'notAccepted');
    expect(find.text('لا توجد عروض مرفوضة'), findsOneWidget);
  });

  testWidgets('«لم يُختر» holds the offers a hire of another turned out, «مرفوض» the ones refused on their own, each in its '
      'own words and both in grey; a row with no chip is placed by its own mark', (WidgetTester tester) async {
    final PageRow lost = _row('06', 'notPicked', 'تركيب مطبخ', status: 'rejected', lostToHire: true);
    final PageRow refused = _row('07', 'notAccepted', 'تمديد كهرباء', status: 'rejected');
    // A server that sends no chip: the mark alone says which.
    final PageRow lostBare = _row('08', null, 'عزل سطح', status: 'rejected', lostToHire: true);
    final PageRow refusedBare = _row('09', null, 'صيانة مكيف', status: 'rejected');
    final _Quotes quotes = await _open(tester, size: const Size(412, 2400), rows: <OfferFilter, List<PageRow>>{
      OfferFilter.all: <PageRow>[lost, refused, lostBare, refusedBare],
      OfferFilter.notPicked: <PageRow>[lost],
      OfferFilter.notAccepted: <PageRow>[refused],
    });
    expect(find.descendant(of: _pill('06'), matching: find.text('لم يُختر')), findsOneWidget);
    expect(find.descendant(of: _pill('07'), matching: find.text('مرفوض')), findsOneWidget);
    expect(find.descendant(of: _pill('08'), matching: find.text('لم يُختر')), findsOneWidget, reason: 'no chip: its mark says');
    expect(find.descendant(of: _pill('09'), matching: find.text('مرفوض')), findsOneWidget, reason: 'no chip and no mark: refused');
    for (final String n in <String>['06', '07', '08', '09']) {
      expect(_pillInk(tester, n), Colors.black54, reason: '$n: nobody will decide it any more');
    }
    await _tapChip(tester, 'notPicked');
    expect(quotes.asked.last, 'notPicked|latest|true');
    expect(find.text('اختار العميل عرضًا آخر'), findsOneWidget, reason: 'the line under «لم يُختر»');
    expect(find.text('تركيب مطبخ'), findsOneWidget);
    expect(find.text('تمديد كهرباء'), findsNothing);
    await _tapChip(tester, 'notAccepted');
    expect(quotes.asked.last, 'notAccepted|latest|true');
    expect(find.text('رفض العميل عرضك'), findsOneWidget, reason: 'the line under «مرفوض»: refused, no longer «أو اختار عرضًا آخر»');
    expect(find.text('تمديد كهرباء'), findsOneWidget);
    expect(find.text('تركيب مطبخ'), findsNothing);
  });

  testWidgets('«مراسلة العميل» is on the cards of work won — «مقبول - جارٍ» and «مقبول - مكتمل» — and on no other; it opens the '
      'project\'s conversation BY THE HIRE, reads it, and the room names the customer and draws the project at once',
      (WidgetTester tester) async {
    final _Chat chat = _Chat(room: _room());
    await _open(tester, size: const Size(412, 4000), chat: chat, rows: <OfferFilter, List<PageRow>>{
      OfferFilter.all: <PageRow>[
        _row('03', 'accepted', 'دهان واجهة فيلا', status: 'approved'),
        _row('05', 'done', 'تبليط ساحة', status: 'approved'),
        _row('04', 'cancelled', 'تركيب بلاط حمام', status: 'approved'),
        _row('01', 'open', 'تركيب مظلة سيارات'),
        _row('06', 'notPicked', 'تركيب مطبخ', status: 'rejected', lostToHire: true),
        _row('07', 'notAccepted', 'تمديد كهرباء', status: 'rejected'),
        _row('02', 'closed', 'ترميم دورة مياه'),
      ],
    });
    for (final String n in <String>['03', '05', '04', '01', '06', '07', '02']) {
      expect(_pill(n), findsOneWidget, reason: 'CONTROL: card $n is built');
    }
    expect(_message('03'), findsOneWidget, reason: '«مقبول - جارٍ»');
    expect(_message('05'), findsOneWidget, reason: '«مقبول - مكتمل»');
    for (final String n in <String>['04', '01', '06', '07', '02']) {
      expect(_message(n), findsNothing, reason: 'card $n is not work won');
    }
    expect(find.descendant(of: _message('03'), matching: find.text('مراسلة العميل')), findsOneWidget);
    await tester.tap(_message('03'));
    await _frames(tester);
    expect(chat.opened, <String>['hire:${_projectOf('03')}|دهان واجهة فيلا'], reason: 'by the hire, on the offer\'s own project');
    expect(chat.read.first, '$_thread|$_me', reason: 'the conversation read for the customer\'s name');
    final ChatRoomPage room = tester.widget<ChatRoomPage>(find.byType(ChatRoomPage));
    expect(<String>[room.chatId, room.myPhone, room.otherPhone, room.otherName], <String>[_thread, _me, _customerAccount, 'خالد']);
    expect(room.thread?.advertId, _projectOf('03'), reason: 'the room is handed the thread, so it draws the project at once');
  });

  testWidgets('a conversation whose read fails still opens, the customer called «العميل», never their account\'s key; a '
      'refusal is said in the API\'s sentence and opens nothing; a chat that cannot be found by the hire draws no button',
      (WidgetTester tester) async {
    final Map<OfferFilter, List<PageRow>> rows = <OfferFilter, List<PageRow>>{
      OfferFilter.all: <PageRow>[_row('03', 'accepted', 'دهان واجهة فيلا', status: 'approved')],
    };
    for (final _Chat chat in <_Chat>[_Chat(roomFails: true), _Chat(room: _room(name: ''))]) {
      await _open(tester, chat: chat, rows: rows);
      await tester.tap(_message('03'));
      await _frames(tester);
      expect(tester.widget<ChatRoomPage>(find.byType(ChatRoomPage)).otherName, 'العميل',
          reason: chat.roomFails ? 'the read failed' : 'the thread holds no name');
    }
    final _Chat refusing = _Chat(refusal: const ApiException(404, 'not_found'));
    await _open(tester, chat: refusing, rows: rows);
    await tester.tap(_message('03'));
    await _frames(tester);
    expect(refusing.opened, hasLength(1), reason: 'CONTROL: the door was asked');
    expect(find.byType(ChatRoomPage), findsNothing);
    expect(find.text('العنصر غير موجود'), findsOneWidget, reason: 'the API\'s own sentence');
    expect(tester.widget<ElevatedButton>(_message('03')).onPressed, isNotNull, reason: 'the button is free again');
    await tester.pump(const Duration(seconds: 5)); // the toast's timer
    await _open(tester, chat: _Chat(byHire: false), rows: rows);
    expect(_pill('03'), findsOneWidget, reason: 'CONTROL: the card is drawn');
    expect(_message('03'), findsNothing, reason: 'a chat that cannot find the customer by the hire');
  });

  testWidgets('ON A SMALL PHONE WITH LARGE TEXT «مراسلة العميل» fits its card', (WidgetTester tester) async {
    for (final double scale in <double>[1, 1.3, 2]) {
      await _open(tester, size: const Size(320, 568), ratio: 2, scale: scale, chat: _Chat(room: _room()),
          rows: <OfferFilter, List<PageRow>>{
            OfferFilter.all: <PageRow>[_row('03', 'accepted', 'دهان واجهة فيلا', status: 'approved')],
          });
      expect(tester.takeException(), isNull, reason: 'text at $scale');
      await tester.ensureVisible(_message('03'));
      await _frames(tester);
      final Rect r = tester.getRect(_message('03'));
      expect(r.left >= 0 && r.right <= 320.01, isTrue, reason: 'inside the screen at $scale: $r');
      expect(tester.takeException(), isNull, reason: 'text at $scale, scrolled');
    }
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
      await _tapChip(tester, 'closed');
      expect(quotes.asked.last, 'closed|latest|true', reason: 'text at $scale');
      expect(tester.takeException(), isNull, reason: 'text at $scale, after the tap');
      final Rect screen = Offset.zero & const Size(320, 568);
      for (final String key in <String>['offersSort', 'offerChipHint']) {
        final Rect r = tester.getRect(find.byKey(ValueKey<String>(key)));
        expect(screen.contains(r.topLeft) && r.right <= screen.right + 0.01, isTrue, reason: '$key inside the screen at $scale');
      }
      // «ملغي» (BL3, S19) says both causes of the chip in 63 characters: at the largest text size it was cut before «حظرك» (the BL3 review, L-1), so
      // the contractor read the old meaning and lost the block. The owner's sentence is read whole at every size, with no ellipsis.
      await _tapChip(tester, 'cancelled');
      expect(tester.takeException(), isNull, reason: 'text at $scale, «ملغي»');
      final Finder hint = find.byKey(const ValueKey<String>('offerChipHint'));
      expect(tester.widget<Text>(hint).data, 'قُبل عرضك ثم ألغى العميل المشروع، أو أُلغي عرضك لأن العميل حظرك، أو ألغى المشرف المشروع', reason: 'the chip says W4 at $scale');
      expect(tester.renderObject<RenderParagraph>(hint).didExceedMaxLines, isFalse, reason: 'S19 is whole, no ellipsis, at text $scale');
    }
  });

  // The test font is the app's own face, narrower than the phone's Noto Naskh Arabic UI: S19 wraps to a third line at 2.0x on the phone (the BL3 review's
  // render, offrw-plan/block/review/bl3/render/chip-hint-cancelled-2.0.png) and at 2.5x here, so these sizes are where the two meet, and 3.0x and a small phone
  // are past it. Whole means no ellipsis, whatever the size: the line is the owner's words, and a cut one says the old meaning.
  testWidgets('AT THE LARGEST TEXT SIZES every chip\'s line under it is whole: nine hints, no ellipsis, nothing overflows (the BL3 review, L-1)',
      (WidgetTester tester) async {
    for (final (Size size, double scale) in <(Size, double)>[
      (const Size(412, 915), 2),
      (const Size(412, 915), 2.5),
      (const Size(412, 915), 3),
      (const Size(320, 568), 2.5),
      (const Size(320, 568), 3),
    ]) {
      await _open(tester, size: size, scale: scale);
      for (final String wire in _wires) {
        await _tapChip(tester, wire);
        final Finder hint = find.byKey(const ValueKey<String>('offerChipHint'));
        expect(tester.takeException(), isNull, reason: '$wire at $scale on $size');
        expect(tester.renderObject<RenderParagraph>(hint).didExceedMaxLines, isFalse,
            reason: '«$wire» hint whole at $scale on $size: ${tester.widget<Text>(hint).data}');
      }
    }
  });
}
