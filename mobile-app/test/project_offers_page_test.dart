// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «العروض على هذا المشروع»: the publisher's offers on a page of their own. The owner, 17 Nov 2026, first-hand: «in the user
// project page , the page of the user who publihsed the project sees with the offer and everything , 1-remove don found a
// contractor , because if the user accepted an offer now they found a contractor and close the project 2-remove the
// offers comparison card 3-insteado of done fining an offer make a button call it see all the offers to this project»,
// then «make a new page for the offers and when the user press show all th eoffers make a new  page for the offers and
// show the user all the offers instrad of them being in the bottom of the project details page». The project page is
// pumped whole, as its publisher, over a store that answers three priced offers (enough for the old comparison card to
// have drawn). The offers page is design C (the owner, 17 Nov 2026, «do C»): no project card on top, the count and one
// «ترتيب» button at the very top. Every word expected is written out here, never read from the pages' code.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/contractor_quotes.dart';
import 'package:real_state/data/api/customer_quotes.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/api/project_reviews.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/notification_model.dart';
import 'package:real_state/data/models/rate__model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/full_asked_service_page.dart';
import 'package:real_state/ui/pages/notifications_page.dart' show opensProjectOffers;
import 'package:real_state/ui/widgets/home/animations.dart' show SkeletonBox;
import 'package:real_state/ui/widgets/quotes/step_comment.dart' show isolated;
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _customer = '+966552160053';
const String _contractor = '+966552160052';
const String _p1 = '01a0c1d2-0000-7000-8000-00000000ee81';

/// The store: the project's quotes (the same rows every read, so a decision made on them is the server's too), every
/// read and every acceptance counted.
class _Quotes implements ContractorQuotes, CustomerQuotes {
  _Quotes(this.rows);
  final List<ServiceApplication> rows;
  int reads = 0;
  final List<String> approved = <String>[];

  /// Set, every read waits on it: the reads still out.
  Completer<void>? hold;
  @override
  Future<QuotesOnPage> fetchQuotesOn(AskedService project, {PageCursor? after}) async {
    reads++;
    await hold?.future;
    return QuotesOnPage(List<ServiceApplication>.of(rows));
  }

  /// D18 (offrw B6b): the one quote the hire's check reads, the same row the list holds.
  @override
  Future<ServiceApplication?> fetchQuoteOn(AskedService project, ServiceApplication quote) async =>
      rows.where((ServiceApplication r) => r.isSameQuoteAs(quote)).firstOrNull;

  @override
  Future<void> approve(AskedService project, ServiceApplication quote, {required List<ServiceApplication> losers}) async =>
      approved.add(quote.apiId);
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
  _Cubit(_Quotes quotes, {required String me}) : super() {
    contractorQuotes = quotes;
    customerQuotes = quotes;
    projectReviews = _Reviews();
    currentUserModel = UserModel(
      name: me == _customer ? 'عميل' : 'مقاول', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '',
      services: <dynamic>[], comments: <dynamic>[], phone: me, stars: '0', wasCustomer: me == _customer,
      jobsDone: <dynamic>[], assessments: <dynamic>[], imageUrl: '', hourlyRate: '', goods: <dynamic>[],
      projects: <dynamic>[],
    );
  }
  @override
  String get phone => currentUserModel?.phone ?? '';
}

/// The publisher's own row, as «مشاريعي» hands it to the page: it names its customer.
AskedService _project(String status) => AskedService.fromJson(<String, dynamic>{
      'apiId': _p1, 'customerPhone': _customer, 'date': '2026-11-10T10:00:00.000Z', 'serviceDetails': 'ترميم مطبخ كامل',
      'status': status, 'isOpen': status == 'open', 'services': <String>['سباكة'], 'applicationsCount': 3,
    });

/// Three priced offers, the newest first: two priced is all the old «مقارنة العروض» needed to draw.
List<ServiceApplication> _offers() => <ServiceApplication>[
      for (final (String id, String name, num price) in <(String, String, num)>[
        ('1', 'مؤسسة البناء الحديث', 42000),
        ('2', 'شركة الإتقان', 38000),
        ('3', 'مقاول الرياض', 51000),
      ])
        ServiceApplication.fromJson(<String, dynamic>{
          'apiId': 'q-$id', 'contractorId': 'c-$id', 'contractorName': name, 'contractorPhone': '', 'status': 'pending',
          'message': 'عرض $name', 'price': price,
          'date': DateTime.now().subtract(Duration(days: int.parse(id))).toIso8601String(),
        }),
    ];

Future<void> _frames(WidgetTester tester) async {
  for (int i = 0; i < 12; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// The project page, as [me], on a phone of [size] at [scale].
Future<void> _open(WidgetTester tester, UsersCubit users, AskedService project,
    {Size size = const Size(412, 915), double scale = 1}) async {
  tester.view
    ..physicalSize = size * 2
    ..devicePixelRatio = 2;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(const SizedBox());
  await tester.pumpWidget(BlocProvider<ChatCubit>(
    create: (_) => ChatCubit(),
    child: BlocProvider<UsersCubit>.value(
      value: users,
      child: ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MediaQuery(
          data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(scale)),
          child: MaterialApp(
            home: Directionality(textDirection: TextDirection.rtl, child: FullAskedServcePoge(askedService: project)),
          ),
        ),
      ),
    ),
  ));
  await _frames(tester);
}

final Finder _door = find.byKey(const ValueKey<String>('projectAllOffers'));

Future<void> _tapDoor(WidgetTester tester) async {
  await tester.ensureVisible(_door);
  await _frames(tester);
  await tester.tap(_door);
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

  testWidgets('THE PUBLISHER\'S PROJECT PAGE: no «تم العثور على مقاول», no «مقارنة العروض» and no offers; «عرض كل العروض على '
      'هذا المشروع» right under the publisher, above «وصف المشروع»', (WidgetTester tester) async {
    final _Quotes quotes = _Quotes(_offers());
    await _open(tester, _Cubit(quotes, me: _customer), _project('open'));
    expect(find.text('ترميم مطبخ كامل'), findsWidgets, reason: 'CONTROL: the page drew the project');
    for (final String gone in <String>[
      'تم العثور على مقاول', 'إعادة فتح الطلب', 'مقارنة العروض', 'أقل عرض', 'المتوسط', 'أعلى عرض',
      'العروض المقدمة (3)', 'مؤسسة البناء الحديث', 'شركة الإتقان', 'مقاول الرياض', 'قبول', 'لا توجد عروض بعد',
    ]) {
      expect(find.text(gone), findsNothing, reason: '«$gone» on the project page');
    }
    for (final String name in <String>['مؤسسة البناء الحديث', 'شركة الإتقان', 'مقاول الرياض']) {
      expect(find.text(isolated(name)), findsNothing, reason: '«$name» as a card\'s heading on the project page (an isolate since offrw B6b)');
    }
    expect(find.byKey(const ValueKey<String>('offersTopBand'), skipOffstage: false), findsNothing,
        reason: 'the offers\' count and order are the offers page\'s');
    expect(find.descendant(of: _door, matching: find.text('عرض كل العروض على هذا المشروع')), findsOneWidget);
    final Rect publisher = tester.getRect(find.byKey(const ValueKey<String>('requestPublisherProfile')));
    final Rect door = tester.getRect(_door);
    final Rect description = tester.getRect(find.text('وصف المشروع'));
    expect(door.top, greaterThanOrEqualTo(publisher.bottom), reason: 'under the publisher');
    expect(door.bottom, lessThan(description.top), reason: 'above «وصف المشروع»');
  });

  testWidgets('A TAP opens «العروض على هذا المشروع»: all three offers, read there, with the count and the order at the top '
      'and «قبول» each, no «مقارنة العروض» over three priced offers and no project card on top; its arrow goes back to the '
      'project', (WidgetTester tester) async {
    final _Quotes quotes = _Quotes(_offers());
    await _open(tester, _Cubit(quotes, me: _customer), _project('open'));
    final int before = quotes.reads;
    await _tapDoor(tester);
    expect(find.text('العروض على هذا المشروع'), findsOneWidget, reason: 'the page\'s title');
    expect(quotes.reads, before + 1, reason: 'the offers page reads the offers itself');
    expect(find.text('3 عروض'), findsOneWidget);
    for (final String name in <String>['مؤسسة البناء الحديث', 'شركة الإتقان', 'مقاول الرياض']) {
      expect(find.text(isolated(name)), findsOneWidget, reason: name); // the card's heading is the name as an isolate (offrw B6b)
    }
    expect(find.text('قبول'), findsNWidgets(3));
    expect(find.byKey(const ValueKey<String>('offersPageSort')), findsOneWidget, reason: 'CONTROL: the order stays');
    expect(find.text('ترتيب: الأحدث'), findsOneWidget);
    for (final String gone in <String>['مقارنة العروض', 'أقل عرض', 'المتوسط', 'أعلى عرض', 'تم العثور على مقاول',
        'العروض المقدمة (3)', 'ميزانيتك: بدون ميزانية', 'عرض المشروع']) {
      expect(find.text(gone), findsNothing, reason: '«$gone» on the offers page');
    }
    expect(find.byKey(const ValueKey<String>('projectOffersProject')), findsNothing, reason: 'no project card on top');
    // The count and the order are the page's first row, right under its bar.
    expect(tester.getRect(find.byKey(const ValueKey<String>('offersTopBand'))).top,
        tester.getRect(find.byType(AppBar)).bottom, reason: 'the top band is not under the page\'s top');
    await tester.tap(find.descendant(of: find.byType(AppBar), matching: find.byIcon(Icons.arrow_back)));
    await _frames(tester);
    expect(find.text('العروض على هذا المشروع', skipOffstage: false), findsNothing, reason: 'back on the project');
    expect(find.byType(FullAskedServcePoge, skipOffstage: false), findsOneWidget, reason: 'not a second project pushed');
    expect(_door, findsOneWidget);
  });

  testWidgets('ACCEPTING an offer there moves the project on: the offers page draws the accepted one and no hire card; back on '
      'the project its pill says «قيد التنفيذ» and the hire\'s «تم إنجاز المشروع» is there', (WidgetTester tester) async {
    final _Quotes quotes = _Quotes(_offers());
    await _open(tester, _Cubit(quotes, me: _customer), _project('open'));
    expect(find.text('مفتوح'), findsOneWidget, reason: 'CONTROL: the pill before');
    await _tapDoor(tester);
    final Finder accept = find.text('قبول').first;
    await tester.ensureVisible(accept);
    await _frames(tester);
    await tester.tap(accept);
    await _frames(tester);
    await tester.tap(find.descendant(of: find.byType(AlertDialog), matching: find.text('قبول')));
    await _frames(tester);
    expect(quotes.approved, <String>['q-1'], reason: 'the newest offer, the first drawn, was accepted');
    expect(find.text('مقبول - جارٍ'), findsOneWidget, reason: 'the accepted offer says so on the offers page, its work going on');
    expect(find.text('لم يُختر', skipOffstage: false), findsNWidgets(2), reason: 'the two others, turned out by the hire');
    expect(find.text('تم إنجاز المشروع'), findsNothing, reason: 'the hire\'s card is the project page\'s');
    // Back, by the page's own arrow (the strip has scrolled out of the list).
    await tester.tap(find.descendant(of: find.byType(AppBar), matching: find.byIcon(Icons.arrow_back)));
    await _frames(tester);
    expect(find.text('قيد التنفيذ'), findsOneWidget, reason: 'the pill on the project page');
    expect(find.text('مفتوح'), findsNothing);
    await tester.ensureVisible(find.text('تم إنجاز المشروع'));
    expect(find.text('تم إنجاز المشروع'), findsOneWidget, reason: 'the hire on the project page');
    expect(find.textContaining('عندما ينتهي \u2068مؤسسة البناء الحديث\u2069 من العمل'), findsOneWidget,
        reason: 'the hire names its contractor');
    expect(find.byKey(const ValueKey<String>('offersTopBand'), skipOffstage: false), findsNothing,
        reason: 'still no offers on the project page');
    expect(find.byKey(const ValueKey<String>('offerCard-api:q-1'), skipOffstage: false), findsNothing);
    // The door is the accepted offer's now (the owner, 17 Nov 2026: «show all the offers buttons should move to show the
    // accepted offer»).
    expect(_door, findsNothing);
    expect(find.descendant(of: find.byKey(const ValueKey<String>('projectAcceptedOffer')), matching: find.text('العرض المقبول')),
        findsOneWidget);
  });

  testWidgets('NO OFFERS YET: the door is there, and nothing of the offers on the project page — no count, no '
      '«لا توجد عروض بعد»: they are the offers page\'s', (WidgetTester tester) async {
    await _open(tester, _Cubit(_Quotes(<ServiceApplication>[]), me: _customer), _project('open'));
    expect(_door, findsOneWidget);
    expect(find.byKey(const ValueKey<String>('offersTopBand')), findsNothing);
    expect(find.text('لا توجد عروض بعد'), findsNothing);
    await _tapDoor(tester);
    expect(find.text('لا توجد عروض بعد'), findsOneWidget, reason: 'CONTROL: the offers page says so');
    expect(find.byKey(const ValueKey<String>('offersTopBand')), findsNothing, reason: 'nothing to count or order');
  });

  testWidgets('WHILE THE OFFERS ARE READ the project page draws no card-shaped skeleton for them (most projects have no hire '
      'to draw there); the offers page does', (WidgetTester tester) async {
    final _Quotes quotes = _Quotes(_offers())..hold = Completer<void>();
    await _open(tester, _Cubit(quotes, me: _customer), _project('open'));
    expect(quotes.reads, 1, reason: 'CONTROL: the read is out');
    expect(find.byType(SkeletonBox), findsNothing, reason: 'the project page while the read is out');
    await _tapDoor(tester);
    expect(find.byType(SkeletonBox), findsWidgets, reason: 'CONTROL: the offers page while its read is out');
    quotes.hold!.complete();
    await _frames(tester);
    expect(find.text('3 عروض'), findsOneWidget);
  });

  testWidgets('NO DOOR where nobody can offer yet (an admin still has the project), and none for a contractor on someone '
      'else\'s project', (WidgetTester tester) async {
    await _open(tester, _Cubit(_Quotes(_offers()), me: _customer), _project('pending'));
    expect(find.text('ترميم مطبخ كامل'), findsWidgets, reason: 'CONTROL: the page drew the project');
    expect(_door, findsNothing, reason: 'a project under review');
    userPhone = _contractor;
    await _open(tester, _Cubit(_Quotes(_offers()), me: _contractor), _project('open'));
    expect(find.text('ترميم مطبخ كامل'), findsWidgets, reason: 'CONTROL: the page drew the project');
    expect(_door, findsNothing, reason: 'a contractor');
    expect(find.byKey(const ValueKey<String>('offersTopBand'), skipOffstage: false), findsNothing, reason: 'nor anyone\'s offers');
    expect(find.text('مؤسسة البناء الحديث'), findsNothing);
    expect(find.text(isolated('مؤسسة البناء الحديث')), findsNothing, reason: 'nor as a card\'s heading (an isolate since offrw B6b)');
  });

  testWidgets('ON A SMALL PHONE WITH LARGE TEXT the door\'s words wrap rather than overflow, and the offers page draws',
      (WidgetTester tester) async {
    for (final double scale in <double>[1, 1.3, 2]) {
      await _open(tester, _Cubit(_Quotes(_offers()), me: _customer), _project('open'),
          size: const Size(320, 568), scale: scale);
      expect(tester.takeException(), isNull, reason: 'the project page at $scale');
      await _tapDoor(tester);
      expect(tester.takeException(), isNull, reason: 'the offers page at $scale');
      expect(find.text('3 عروض'), findsOneWidget, reason: 'at $scale');
    }
  });

  test('A NOTICE about an offer on the reader\'s own project opens the offers; one about the work or the project, the '
      'project', () {
    final AskedService open = _project('open');
    final AskedService hired = _project('inProgress');
    // An offer's own news to its customer: one updated or withdrawn, a counter-price or its answer, a site visit.
    expect(opensProjectOffers(NotificationType.applicationUpdate, open), isTrue);
    expect(opensProjectOffers(NotificationType.applicationUpdate, hired), isTrue);
    // «عرض جديد على طلبك» while the project is open; under way, the same type is a plan or a stage.
    expect(opensProjectOffers(NotificationType.serviceRequested, open), isTrue);
    expect(opensProjectOffers(NotificationType.serviceRequested, hired), isFalse);
    for (final NotificationType other in <NotificationType>[
      NotificationType.requestUpdate, NotificationType.system, NotificationType.newRating, NotificationType.matchingProject,
    ]) {
      expect(opensProjectOffers(other, open), isFalse, reason: '$other');
    }
    expect(opensProjectOffers(null, open), isFalse, reason: 'a row with no type');
  });
}
