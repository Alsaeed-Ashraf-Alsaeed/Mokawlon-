// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// WHEN THE CUSTOMER ACCEPTS AN OFFER, the app's half. The owner, 17 Nov 2026, first-hand: «so once the contractor accept an
// offer: 1-all the other offer states gets a notification as refused or better status (not picked) 2-the user offer moves to
// accepted - going with a button on the card that has message the normal user about the project 3-show all the offers buttons
// should move to show the accepted offer , that when pressed the button opens the accepted offer card with the status accepted
// and going with a hint start messaging the contractor , 4-now the chat should open between them with on top about this
// project», and «of course a notifcation should be sent for every sngle action».
//
// What this holds: a quote's `lostToHire` as the API sends it; the words each side reads for a quote a hire turned out
// («لم يُختر», «لم يتم اختيار عرضك») and for one refused on its own («مرفوض», «لم يتم قبول عرضك»); the customer's «قبول» saying
// «تم قبول العرض» as the conversation opens, and the rivals on the offers page reading «لم يُختر»; the project page's door
// becoming «العرض المقبول» once somebody is hired, and that page (the hired offer alone, its state, the hint, «مراسلة المقاول»,
// and a link to every offer); the chat's top card saying the hire and its price. The pages are pumped over stores that record
// what they are asked. Every word expected is written out here, never read from the code.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/chat_store.dart';
import 'package:real_state/data/api/contractor_quotes.dart';
import 'package:real_state/data/api/customer_quotes.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/project_reviews.dart';
import 'package:real_state/data/api/quotes_api.dart' show quoteJsonFromApi;
import 'package:real_state/data/api/saved_remote.dart' show isApiId;
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/chat_about_model.dart';
import 'package:real_state/data/models/chat_message_model.dart';
import 'package:real_state/data/models/chat_thread_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/my_offer.dart';
import 'package:real_state/data/models/rate__model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/accepted_offer_page.dart';
import 'package:real_state/ui/pages/chat_room_page.dart';
import 'package:real_state/ui/pages/full_asked_service_page.dart';
import 'package:real_state/ui/widgets/applications_section.dart' show myQuoteStatus, offerStandingWord;
import 'package:real_state/ui/widgets/chat/chat_about.dart';
import 'package:real_state/ui/widgets/quotes/offer_path.dart' show offerPathItems;
import 'package:real_state/ui/widgets/quotes/step_comment.dart' show isolated;
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _customer = '+966552160053';
const String _p1 = '01a0c1d2-0000-7000-8000-00000000ef01';
const String _thread = '01a0c1d2-0000-7000-8000-00000000ef0f';

/// Contractor [n]'s account.
String _account(String n) => '01a0c1d2-0000-7000-8000-00000000ef1$n';

/// The project's quotes, the same objects every read (so a decision made on them is the server's too); every acceptance
/// recorded.
class _Quotes implements ContractorQuotes, CustomerQuotes {
  _Quotes(this.rows);
  final List<ServiceApplication> rows;
  final List<String> approved = <String>[];
  int reads = 0;

  @override
  Future<QuotesOnPage> fetchQuotesOn(AskedService project, {PageCursor? after}) async {
    reads++;
    return QuotesOnPage(List<ServiceApplication>.of(rows));
  }

  /// D18 (offrw B6b): the one quote the hire's check reads, the same object the list holds.
  @override
  Future<ServiceApplication?> fetchQuoteOn(AskedService project, ServiceApplication quote) async =>
      rows.where((ServiceApplication r) => r.isSameQuoteAs(quote)).firstOrNull;

  @override
  Future<void> approve(AskedService project, ServiceApplication quote, {required List<ServiceApplication> losers}) async =>
      approved.add('${quote.apiId} over ${losers.map((ServiceApplication l) => l.apiId).join(',')}');
  @override
  Future<void> reject(AskedService project, ServiceApplication quote) async => approved.add('refused ${quote.apiId}');
  @override
  Future<ServiceApplication?> fetchMyQuote(AskedService project, {required String contractorPhone}) async => null;
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Reviews implements ProjectReviews {
  @override
  bool canAddress(ServiceApplication quote) => quote.contractorId.isNotEmpty;
  @override
  Future<ReviewStanding> standingOn(AskedService project, ServiceApplication quote) async =>
      const ReviewStanding(written: false, mayWrite: false);
  @override
  Future<void> review(AskedService project, ServiceApplication quote, RateModel review) async {}
}

class _Cubit extends UsersCubit {
  _Cubit(_Quotes quotes) : super() {
    contractorQuotes = quotes;
    customerQuotes = quotes;
    projectReviews = _Reviews();
    currentUserModel = UserModel(
      name: 'عميل', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '', services: <dynamic>[],
      comments: <dynamic>[], phone: _customer, stars: '0', wasCustomer: true, jobsDone: <dynamic>[], assessments: <dynamic>[],
      imageUrl: '', hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[],
    );
  }
  @override
  String get phone => _customer;
}

/// The app's conversations: by account, the way the API's store opens one with a contractor (recorded
/// `account:<id>|<project>`), where [byAccount]. A room it opens holds no message and its thread reads as none.
class _Chat implements ChatStore {
  _Chat({this.byAccount = true, this.room});
  final bool byAccount;
  final List<String> opened = <String>[];

  /// What J3 answers for the conversation: none, unless given.
  final ChatThreadModel? room;

  @override
  bool canOpen(ChatParty other) => byAccount && isApiId(other.accountId);
  @override
  Future<ChatOpened> open(
      {required String myPhone, required String myName, required ChatParty other, String projectSummary = '', String requestId = ''}) async {
    opened.add('account:${other.accountId}|$requestId');
    return ChatOpened(chatId: _thread, otherKey: other.accountId);
  }

  @override
  Future<ChatThreadModel?> thread(String chatId, {required String myPhone}) async => room;
  @override
  Stream<List<ChatMessageModel>> watchRecentMessages(String chatId, {required String myPhone}) =>
      Stream<List<ChatMessageModel>>.value(const <ChatMessageModel>[]);
  @override
  Future<void> markRead({required String chatId, required String myPhone}) async {}
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

/// The customer's own project, as «مشاريعي» hands it to the page: it names its customer.
AskedService _project(String status, {String cancelledAt = ''}) => AskedService.fromJson(<String, dynamic>{
      'apiId': _p1, 'customerPhone': _customer, 'date': '2026-11-10T10:00:00.000Z', 'serviceDetails': 'ترميم مطبخ كامل',
      'status': status, 'isOpen': status == 'open', 'services': <String>['سباكة'], 'applicationsCount': 3,
      'cancelledAt': cancelledAt,
    });

/// A quote as D11 answers it, through the app's own mapping.
ServiceApplication _quote(String n, String name, num price, {String status = 'pending', bool lostToHire = false}) =>
    ServiceApplication.fromJson(<String, dynamic>{
      ...quoteJsonFromApi(<String, dynamic>{'id': 'q-$n', 'status': status, 'price': price, 'message': 'عرض $name',
        'filedAt': DateTime.now().subtract(Duration(days: int.parse(n))).toIso8601String(), 'lostToHire': lostToHire}),
      'contractorId': _account(n), 'contractorName': name,
    });

/// Three priced offers, the newest first.
List<ServiceApplication> _offers() => <ServiceApplication>[
      _quote('1', 'مؤسسة البناء الحديث', 42000),
      _quote('2', 'شركة الإتقان', 38000),
      _quote('3', 'مقاول الرياض', 51000),
    ];

/// The same project once the first was hired: the second turned out by it, the third refused on its own before.
List<ServiceApplication> _hired() => <ServiceApplication>[
      _quote('1', 'مؤسسة البناء الحديث', 42000, status: 'approved'),
      _quote('2', 'شركة الإتقان', 38000, status: 'rejected', lostToHire: true),
      _quote('3', 'مقاول الرياض', 51000, status: 'rejected'),
    ];

Future<void> _frames(WidgetTester tester) async {
  for (int i = 0; i < 12; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// [home] as the customer, over [quotes] and [chat], on a phone of [size] at text [scale].
Future<void> _open(WidgetTester tester, _Quotes quotes, _Chat chat, Widget home,
    {Size size = const Size(412, 915), double scale = 1}) async {
  tester.view
    ..physicalSize = size * 2
    ..devicePixelRatio = 2;
  addTearDown(tester.view.reset);
  final _Cubit users = _Cubit(quotes);
  addTearDown(users.close);
  await tester.pumpWidget(const SizedBox());
  await tester.pumpWidget(MultiBlocProvider(
    providers: <BlocProvider<dynamic>>[
      BlocProvider<UsersCubit>.value(value: users),
      BlocProvider<ChatCubit>(create: (_) => ChatCubit(store: chat)),
    ],
    child: ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MediaQuery(
        data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(scale)),
        child: MaterialApp(home: Directionality(textDirection: TextDirection.rtl, child: home)),
      ),
    ),
  ));
  await _frames(tester);
}

Finder _key(String k) => find.byKey(ValueKey<String>(k));

Future<void> _tap(WidgetTester tester, Finder f) async {
  await tester.ensureVisible(f);
  await _frames(tester);
  await tester.tap(f);
  await _frames(tester);
}

Future<void> _back(WidgetTester tester) async {
  await tester.tap(find.descendant(of: find.byType(AppBar).last, matching: find.byIcon(Icons.arrow_back)));
  await _frames(tester);
}

void main() {
  late bool wasGuest;
  late String? wasPhone;
  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    wasGuest = isGuestUser;
    wasPhone = userPhone;
    isGuestUser = false;
    userPhone = _customer;
    WidgetController.hitTestWarningShouldBeFatal = true;
  });
  tearDown(() {
    isGuestUser = wasGuest;
    userPhone = wasPhone;
    WidgetController.hitTestWarningShouldBeFatal = false;
  });

  test('A QUOTE\'S MARK as the API sends it: `lostToHire` true alone marks it, and only a rejected quote is «not picked»', () {
    ServiceApplication read(Map<String, dynamic> q) => ServiceApplication.fromJson(quoteJsonFromApi(q));
    expect(read(<String, dynamic>{'status': 'rejected', 'lostToHire': true}).notPicked, isTrue);
    for (final Map<String, dynamic> q in <Map<String, dynamic>>[
      <String, dynamic>{'status': 'rejected'},
      <String, dynamic>{'status': 'rejected', 'lostToHire': false},
      <String, dynamic>{'status': 'rejected', 'lostToHire': 'true'},
      <String, dynamic>{'status': 'rejected', 'lostToHire': 1},
      <String, dynamic>{'status': 'approved', 'lostToHire': true},
      <String, dynamic>{'status': 'pending', 'lostToHire': true},
    ]) {
      expect(read(q).notPicked, isFalse, reason: '$q');
    }
    expect(OfferFilter.fromStatus(read(<String, dynamic>{'status': 'rejected', 'lostToHire': true})), OfferFilter.notPicked);
    expect(OfferFilter.fromStatus(read(<String, dynamic>{'status': 'rejected'})), OfferFilter.notAccepted);
    expect(OfferFilter.fromStatus(read(<String, dynamic>{'status': 'approved', 'lostToHire': true})), OfferFilter.accepted);
    expect(OfferFilter.fromWire('notPicked'), OfferFilter.notPicked);
    expect(OfferFilter.chipFromWire('notPicked'), OfferFilter.notPicked);
  });

  test('THE WORDS ON EACH SIDE: the customer\'s card by the hire\'s project state and the quote\'s mark; the contractor\'s '
      'status and the last step of their quote\'s path', () {
    final ServiceApplication hired = _quote('1', 'أ', 1, status: 'approved');
    final ServiceApplication lost = _quote('2', 'ب', 1, status: 'rejected', lostToHire: true);
    final ServiceApplication refused = _quote('3', 'ج', 1, status: 'rejected');
    final ServiceApplication withdrawn = _quote('4', 'د', 1, status: 'withdrawn');
    final ServiceApplication waiting = _quote('5', 'ه', 1);
    expect(offerStandingWord(hired, _project('inProgress')), 'مقبول - جارٍ');
    expect(offerStandingWord(hired, _project('completed')), 'مقبول - مكتمل');
    expect(offerStandingWord(hired, _project('closed', cancelledAt: '2026-11-17T10:00:00.000Z')), 'ملغي');
    expect(offerStandingWord(hired, _project('open')), 'مقبول');
    expect(offerStandingWord(lost, _project('inProgress')), 'لم يُختر');
    expect(offerStandingWord(refused, _project('inProgress')), 'مرفوض');
    expect(offerStandingWord(refused, _project('open')), 'مرفوض');
    expect(offerStandingWord(withdrawn, _project('open')), 'سحب المقاول عرضه');
    expect(offerStandingWord(waiting, _project('open')), isNull);

    expect(myQuoteStatus(lost).label, 'لم يتم اختيار عرضك');
    expect(myQuoteStatus(lost).colour, Colors.grey.shade700, reason: 'not the red of a refusal');
    expect(myQuoteStatus(refused).label, 'لم يتم قبول عرضك');
    expect(myQuoteStatus(refused).colour, Colors.red.shade700);
    expect(myQuoteStatus(hired).label, 'تم قبول عرضك');

    String last(ServiceApplication q, AskedService p) {
      final step = offerPathItems(q, viewerIsCustomer: false, now: DateTime(2026, 11, 17), projectClosed: !p.isOpen).last;
      return '${step.title} | ${step.sub}';
    }

    // Closed for good, whatever the project says (the owner, 18 Nov 2026, first-hand: «all the other offers should be closed
    // and can't be modified»; 0485).
    expect(last(lost, _project('inProgress')), 'اختار العميل عرضًا آخر | شكرًا لك على عرضك، أُغلق هذا العرض ولا يمكن تعديله');
    expect(last(lost, _project('open')), 'اختار العميل عرضًا آخر | شكرًا لك على عرضك، أُغلق هذا العرض ولا يمكن تعديله',
        reason: 'the hire undone and the project open again: still closed, never «يمكنك تعديل عرضك»');
    // Refused on its own, closed for good as well, whatever the project says (the owner, 23 Nov 2026, first-hand: «if the offer is
    // refused the contractor can't edit it anymore and send other offers»; 0510).
    expect(last(refused, _project('open')), 'رفض العميل عرضك | أُغلق هذا العرض، فلا يمكنك تعديله أو إرسال عرض آخر على هذا المشروع');
    expect(last(refused, _project('inProgress')), 'رفض العميل عرضك | أُغلق هذا العرض، فلا يمكنك تعديله أو إرسال عرض آخر على هذا المشروع');
  });

  test('THE CUBIT marks what the decision made: a hire\'s rivals «not picked», a single refusal not, whatever the quote held',
      () async {
    final _Quotes quotes = _Quotes(_offers());
    final _Cubit users = _Cubit(quotes);
    addTearDown(users.close);
    final List<ServiceApplication> rows = quotes.rows;
    await users.approveApplicationFromCubit(askedService: _project('open'), application: rows[0], allApplications: rows);
    expect(<bool>[for (final ServiceApplication q in rows) q.notPicked], <bool>[false, true, true]);
    expect(rows[0].isApproved, isTrue);
    // A quote a hire once turned out, sent again after the hire was undone, and refused: «مرفوض», not «لم يُختر».
    final ServiceApplication again = _quote('4', 'مقاول', 30000, lostToHire: true);
    await users.rejectApplicationFromCubit(askedService: _project('open'), application: again);
    expect(<bool>[again.isRejected, again.notPicked], <bool>[true, false]);
    expect(quotes.approved, <String>['q-1 over q-2,q-3', 'refused q-4']);
  });

  testWidgets('«قبول» on the offers page says «تم قبول العرض» as the conversation opens; back there, the hired offer is «مقبول '
      '- جارٍ» and the other «لم يُختر»; back on the project the door is «العرض المقبول»', (WidgetTester tester) async {
    final _Quotes quotes = _Quotes(_offers());
    final _Chat chat = _Chat();
    await _open(tester, quotes, chat, FullAskedServcePoge(askedService: _project('open')));
    expect(find.descendant(of: _key('projectAllOffers'), matching: find.text('عرض كل العروض على هذا المشروع')), findsOneWidget,
        reason: 'CONTROL: nobody hired yet');
    await _tap(tester, _key('projectAllOffers'));
    await _tap(tester, _key('offerAccept-api:q-1'));
    await tester.tap(find.descendant(of: find.byType(AlertDialog), matching: find.text('قبول')));
    await _frames(tester);
    expect(quotes.approved, <String>['q-1 over q-2,q-3']);
    expect(chat.opened, <String>['account:${_account('1')}|$_p1'], reason: 'the hire\'s conversation, about the project');
    expect(find.byType(ChatRoomPage), findsOneWidget, reason: 'the conversation opens, as before');
    expect(find.text('تم قبول العرض'), findsOneWidget, reason: 'and the acceptance is said');
    await tester.pump(const Duration(seconds: 5)); // the toast's timer
    Navigator.of(tester.element(find.byType(ChatRoomPage))).pop();
    await _frames(tester);
    expect(find.descendant(of: _key('offerStanding-api:q-1'), matching: find.text('مقبول - جارٍ')), findsOneWidget);
    for (final String rival in <String>['q-2', 'q-3']) {
      await tester.ensureVisible(_key('offerStanding-api:$rival'));
      expect(find.descendant(of: _key('offerStanding-api:$rival'), matching: find.text('لم يُختر')), findsOneWidget, reason: rival);
    }
    await _back(tester);
    expect(_key('projectAllOffers'), findsNothing);
    expect(find.descendant(of: _key('projectAcceptedOffer'), matching: find.text('العرض المقبول')), findsOneWidget);
  });

  testWidgets('«العرض المقبول»: the hired offer alone, its state, the hint and «مراسلة المقاول» — the project\'s conversation '
      'with its contractor — its card with «الملف» and no second «مراسلة», and a link to every offer', (WidgetTester tester) async {
    final _Quotes quotes = _Quotes(_hired());
    final _Chat chat = _Chat();
    await _open(tester, quotes, chat, FullAskedServcePoge(askedService: _project('inProgress')));
    await _tap(tester, _key('projectAcceptedOffer'));
    expect(find.descendant(of: find.byType(AppBar).last, matching: find.text('العرض المقبول')), findsOneWidget, reason: 'its title');
    expect(find.descendant(of: _key('acceptedOfferState'), matchRoot: true, matching: find.text('مقبول - جارٍ')), findsOneWidget);
    expect(find.descendant(of: _key('acceptedOfferHint'), matchRoot: true, matching: find.text('ابدأ مراسلة المقاول لترتيب بدء العمل')),
        findsOneWidget);
    expect(_key('offerCard-api:q-1'), findsOneWidget, reason: 'the hired offer');
    // The card's heading is the name as an isolate (offrw B6b).
    expect(find.text(isolated('مؤسسة البناء الحديث')), findsOneWidget);
    for (final String other in <String>['شركة الإتقان', 'مقاول الرياض']) {
      expect(find.text(isolated(other), skipOffstage: false), findsNothing, reason: '$other is not the accepted offer');
    }
    expect(_key('offerProfile-api:q-1'), findsOneWidget, reason: '«الملف» on its card');
    expect(_key('offerMessage-api:q-1'), findsNothing, reason: 'its «مراسلة» is the band\'s button');
    expect(_key('offerAccept-api:q-1'), findsNothing, reason: 'nothing left to accept');
    await _tap(tester, _key('acceptedOfferMessage'));
    expect(chat.opened, <String>['account:${_account('1')}|$_p1']);
    final ChatRoomPage room = tester.widget<ChatRoomPage>(find.byType(ChatRoomPage));
    expect(<String>[room.otherPhone, room.otherName], <String>[_account('1'), 'مؤسسة البناء الحديث']);
    Navigator.of(tester.element(find.byType(ChatRoomPage))).pop();
    await _frames(tester);
    await _tap(tester, _key('acceptedOfferAllOffers'));
    expect(find.text('العروض على هذا المشروع'), findsOneWidget, reason: 'the link opens every offer');
    for (final String name in <String>['مؤسسة البناء الحديث', 'شركة الإتقان', 'مقاول الرياض']) {
      await tester.ensureVisible(find.text(isolated(name)));
      expect(find.text(isolated(name)), findsOneWidget, reason: name);
    }
    expect(find.descendant(of: _key('offerStanding-api:q-2'), matching: find.text('لم يُختر')), findsOneWidget);
    await tester.ensureVisible(_key('offerStanding-api:q-3'));
    expect(find.descendant(of: _key('offerStanding-api:q-3'), matching: find.text('مرفوض')), findsOneWidget);
  });

  testWidgets('«العرض المقبول» says the hire as it stands: finished, or cancelled after it; and that nobody is hired where '
      'nobody is', (WidgetTester tester) async {
    for (final (AskedService project, String state, String hint) in <(AskedService, String, String)>[
      (_project('completed'), 'مقبول - مكتمل', 'اكتمل المشروع، ويمكنك مراسلة المقاول متى احتجت'),
      (_project('closed', cancelledAt: '2026-11-17T10:00:00.000Z'), 'ملغي', 'ألغيت هذا المشروع بعد قبول العرض'),
    ]) {
      await _open(tester, _Quotes(_hired()), _Chat(), AcceptedOfferPage(askedService: project));
      expect(find.descendant(of: _key('acceptedOfferState'), matchRoot: true, matching: find.text(state)), findsOneWidget, reason: state);
      expect(find.descendant(of: _key('acceptedOfferHint'), matchRoot: true, matching: find.text(hint)), findsOneWidget, reason: state);
    }
    await _open(tester, _Quotes(_offers()), _Chat(), AcceptedOfferPage(askedService: _project('inProgress')));
    expect(find.text('لا يوجد عرض مقبول على هذا المشروع الآن'), findsOneWidget);
    expect(_key('acceptedOfferBand'), findsNothing);
    expect(_key('acceptedOfferAllOffers'), findsOneWidget, reason: 'every offer is still a tap away');
    // A conversation the chat cannot open with the contractor: the band, and no button.
    await _open(tester, _Quotes(_hired()), _Chat(byAccount: false), AcceptedOfferPage(askedService: _project('inProgress')));
    expect(_key('acceptedOfferBand'), findsOneWidget, reason: 'CONTROL: the band is drawn');
    expect(_key('acceptedOfferMessage'), findsNothing);
  });

  test('THE PROJECT PAGE\'S DOOR is «العرض المقبول» once somebody is hired: the work going on, finished, or cancelled after it',
      () {
    expect(projectHasHire(_project('inProgress')), isTrue);
    expect(projectHasHire(_project('completed')), isTrue);
    expect(projectHasHire(_project('closed', cancelledAt: '2026-11-17T10:00:00.000Z')), isTrue);
    for (final String status in <String>['open', 'closed', 'pending', 'rejected']) {
      expect(projectHasHire(_project(status)), isFalse, reason: status);
    }
  });

  testWidgets('ON A SMALL PHONE WITH LARGE TEXT «العرض المقبول» draws inside the screen', (WidgetTester tester) async {
    for (final double scale in <double>[1, 1.3, 2]) {
      await _open(tester, _Quotes(_hired()), _Chat(), AcceptedOfferPage(askedService: _project('inProgress')),
          size: const Size(320, 568), scale: scale);
      expect(tester.takeException(), isNull, reason: 'text at $scale');
      for (final String k in <String>['acceptedOfferBand', 'acceptedOfferMessage', 'offerCard-api:q-1', 'acceptedOfferAllOffers']) {
        // The page is a lazy list, and the card is longer since it draws its path (0510; the owner, 23 Nov 2026): what is past
        // the list's built extent is scrolled to first, then brought fully into view.
        await tester.scrollUntilVisible(_key(k), 120, scrollable: find.byType(Scrollable).first);
        await tester.ensureVisible(_key(k));
        await _frames(tester);
        final Rect r = tester.getRect(_key(k));
        expect(r.left >= -0.01 && r.right <= 320.01, isTrue, reason: '$k inside the screen at $scale: $r');
      }
      expect(tester.takeException(), isNull, reason: 'text at $scale, scrolled');
    }
  });

  test('THE CHAT\'S TOP CARD reads the hire: «مقبول - جارٍ» or «مقبول - مكتمل», with the price the customer accepted where '
      'the hire carries one; nothing for no hire, a cancelled one, or a chat about no project', () {
    ChatThreadModel about(Map<String, dynamic> json, {String kind = 'request'}) => ChatThreadModel(
          id: _thread, participants: const <String>[_customer], participantNames: const <String, String>{},
          lastMessageText: '', lastMessageAt: DateTime(2026, 11, 17), lastMessageSender: '', unread: const <String, int>{},
          advertKind: kind, advertId: _p1, projectSummary: 'ترميم مطبخ كامل',
          about: ChatAbout.fromWire(<String, dynamic>{'kind': kind, 'status': 'inProgress', 'title': 'ترميم مطبخ كامل', ...json},
              advertKind: kind),
        );
    expect(chatHireLine(about(<String, dynamic>{'hire': 'hired', 'agreedPrice': 52000})),
        'مقبول - جارٍ · السعر المتفق عليه 52,000 ريال');
    expect(chatHireLine(about(<String, dynamic>{'hire': 'done', 'agreedPrice': 52000})),
        'مقبول - مكتمل · السعر المتفق عليه 52,000 ريال');
    expect(chatHireLine(about(<String, dynamic>{'hire': 'hired'})), 'مقبول - جارٍ', reason: 'a server before the price');
    for (final Object? price in <Object?>[0, -5, '52000', null]) {
      expect(chatHireLine(about(<String, dynamic>{'hire': 'hired', 'agreedPrice': price})), 'مقبول - جارٍ', reason: '$price');
    }
    for (final Map<String, dynamic> none in <Map<String, dynamic>>[
      <String, dynamic>{'hire': 'cancelled', 'agreedPrice': 52000},
      <String, dynamic>{'agreedPrice': 52000},
      <String, dynamic>{'hire': 'somethingNew'},
    ]) {
      expect(chatHireLine(about(none)), '', reason: '$none');
    }
    expect(chatHireLine(about(<String, dynamic>{'hire': 'hired', 'agreedPrice': 52000}, kind: 'property')), '',
        reason: 'a property\'s chat');
  });

  testWidgets('THE ROOM\'S OWN READ brings the hire to its top card: opened from a row that had none, it says it once J3 does',
      (WidgetTester tester) async {
    ChatThreadModel thread(String? hire) => ChatThreadModel(
          id: _thread, participants: <String>[_customer, _account('1')], participantNames: const <String, String>{},
          lastMessageText: '', lastMessageAt: DateTime(2026, 11, 17), lastMessageSender: '', unread: const <String, int>{},
          advertKind: 'request', advertId: _p1, projectSummary: 'ترميم مطبخ كامل',
          about: ChatAbout.fromWire(<String, dynamic>{
            'kind': 'request', 'status': hire == null ? 'open' : 'inProgress', 'title': 'ترميم مطبخ كامل', 'hire': hire,
            'agreedPrice': 42000,
          }, advertKind: 'request'),
        );
    await _open(tester, _Quotes(_hired()), _Chat(room: thread('hired')), ChatRoomPage(
      chatId: _thread, myPhone: _customer, otherPhone: _account('1'), otherName: 'مؤسسة البناء الحديث', thread: thread(null)));
    expect(find.text('بخصوص المشروع: ترميم مطبخ كامل'), findsOneWidget, reason: 'CONTROL: the row\'s band');
    expect(find.descendant(of: _key('chatHireLine'), matchRoot: true, matching: find.text('مقبول - جارٍ · السعر المتفق عليه 42,000 ريال')),
        findsOneWidget, reason: 'the hire the room\'s own read names');
  });

  testWidgets('THE CHAT\'S TOP CARD draws the hire under the project; none without one', (WidgetTester tester) async {
    ChatThreadModel thread(String? hire) => ChatThreadModel(
          id: _thread, participants: const <String>[_customer], participantNames: const <String, String>{},
          lastMessageText: '', lastMessageAt: DateTime(2026, 11, 17), lastMessageSender: '', unread: const <String, int>{},
          advertKind: 'request', advertId: _p1, projectSummary: 'ترميم مطبخ كامل',
          about: ChatAbout.fromWire(<String, dynamic>{
            'kind': 'request', 'status': 'inProgress', 'title': 'ترميم مطبخ كامل', 'hire': hire, 'agreedPrice': 52000,
          }, advertKind: 'request'),
        );
    Future<void> band(ChatThreadModel t) async {
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) =>
            MaterialApp(home: Scaffold(body: Directionality(textDirection: TextDirection.rtl, child: ChatAboutBand(thread: t)))),
      ));
      await tester.pump();
    }

    await band(thread('hired'));
    expect(find.text('بخصوص المشروع: ترميم مطبخ كامل'), findsOneWidget);
    expect(find.descendant(of: _key('chatHireLine'), matchRoot: true, matching: find.text('مقبول - جارٍ · السعر المتفق عليه 52,000 ريال')),
        findsOneWidget);
    expect(tester.getRect(_key('chatHireLine')).top, greaterThan(tester.getRect(find.text('بخصوص المشروع: ترميم مطبخ كامل')).top),
        reason: 'under the project');
    await band(thread(null));
    expect(find.text('بخصوص المشروع: ترميم مطبخ كامل'), findsOneWidget, reason: 'CONTROL: the band is drawn');
    expect(_key('chatHireLine'), findsNothing);
  });
}
