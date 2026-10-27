// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The quote section on a row the API answered (H5-1b-3): a contractor reads their own quote and
// files or re-files it through the seam — and the negotiation is left out where the STORE does not
// negotiate (rounds and site visits are not wired on an API build yet), with a store that does as
// the control, so the instrument is seen to find them. The plan card beside an accepted quote is
// drawn on both rows — on an API row it opens the API's schedule by the project's address, as the
// contractor's side (E-2); a guest is drawn nothing.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/contractor_quotes.dart';
import 'package:real_state/data/models/my_offer.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/data/web_services/users_firestore/notifications_firestore.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser;
import 'package:real_state/ui/widgets/applications_section.dart';
import 'package:real_state/ui/widgets/project_plan/plan_entry_card.dart';
import 'package:real_state/ui/widgets/quotes/negotiation_thread.dart';
import 'package:real_state/ui/widgets/quotes/site_visit_card.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160052', _customer = '+966552160053';
const String _p1 = '01a0c1d2-0000-7000-8000-00000000ee03';

class _Quotes implements ContractorQuotes {
  _Quotes({required this.negotiates, this.mine});
  @override
  final bool negotiates;
  final ServiceApplication? mine;
  final List<String> asked = <String>[];
  @override
  bool get tellsTheCustomer => !negotiates;
  @override
  bool get timesTheResponse => !negotiates;
  @override
  Future<ServiceApplication?> fetchMyQuote(AskedService project, {required String contractorPhone}) async {
    asked.add('${project.apiId}|$contractorPhone');
    return mine;
  }

  int filed = 0;
  @override
  Future<bool> fileQuote(AskedService project, ServiceApplication application) async {
    filed++;
    return true;
  }
  @override
  Future<QueryPage> fetchMyOffers({required String contractorPhone, bool reset = false, OfferFilter filter = OfferFilter.all}) async =>
      QueryPage.end;

  @override
  Future<void> withdrawOffer(MyOffer offer) async {}
}

class _Bell implements NotificationsFirestore {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _Contractor extends UsersCubit {
  _Contractor(_Quotes quotes) : super(notificationsFirestore: _Bell()) {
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

AskedService _apiRow() => AskedService.fromJson(<String, dynamic>{
      'apiId': _p1, 'customerPhone': '', 'date': '2026-09-24T10:00:00.000Z', 'serviceDetails': 'ترميم مطبخ',
      'status': 'open', 'isOpen': true, 'services': <String>['سباكة'],
    });
AskedService _firestoreRow() => AskedService.fromJson(<String, dynamic>{
      'customerPhone': _customer, 'date': '2026-09-24 10:00:00', 'serviceDetails': 'ترميم مطبخ',
      'status': 'open', 'isOpen': true, 'services': <String>['سباكة'],
    });

/// A pending quote with the customer's counter on the table — so a store that negotiates has a
/// round to answer, a site visit to propose and a thread to show.
ServiceApplication _pending() => ServiceApplication.fromJson(<String, dynamic>{
      'contractorPhone': _me, 'message': 'أنفذ العمل خلال شهر', 'price': 42000, 'status': 'pending',
      'date': '2026-09-25T10:00:00.000Z', 'negotiation': 'countered',
      'rounds': <Map<String, dynamic>>[<String, dynamic>{'by': 'customer', 'kind': 'counter', 'price': 38000}],
    });
ServiceApplication _approved() => ServiceApplication.fromJson(<String, dynamic>{
      'contractorPhone': _me, 'message': 'أنفذ العمل خلال شهر', 'price': 42000, 'status': 'approved',
      'date': '2026-09-25T10:00:00.000Z',
    });

Future<void> _pump(WidgetTester tester, AskedService row, UsersCubit cubit) async {
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: BlocProvider<UsersCubit>.value(
          value: cubit,
          child: BlocProvider<ChatCubit>(
            // What the app provides above every page; its store is this build's (Firestore's here).
            create: (_) => ChatCubit(),
            child: Scaffold(body: SingleChildScrollView(child: ApplicationsSection(askedService: row))),
          ),
        ),
      ),
    ),
  ));
  for (int i = 0; i < 4; i++) {
    await tester.pump(const Duration(milliseconds: 20));
  }
}

void main() {
  late bool wasGuest;
  setUp(() => wasGuest = isGuestUser);
  tearDown(() => isGuestUser = wasGuest);

  testWidgets('A CONTRACTOR ON AN API ROW with no quote yet: «تقديم عرض سعر», and their quote asked of the seam by the project\'s address', (WidgetTester tester) async {
    isGuestUser = false;
    final _Quotes quotes = _Quotes(negotiates: false);
    await _pump(tester, _apiRow(), _Contractor(quotes));
    expect(find.text('تقديم عرض سعر'), findsOneWidget);
    expect(quotes.asked, <String>['$_p1|$_me']);
  });

  testWidgets('WITH A QUOTE, ON A STORE THAT DOES NOT NEGOTIATE (the API): the quote and «تعديل عرضك» — and no site visit, no thread, no round to answer', (WidgetTester tester) async {
    isGuestUser = false;
    await _pump(tester, _apiRow(), _Contractor(_Quotes(negotiates: false, mine: _pending())));
    expect(find.text('عرضك قيد المراجعة'), findsOneWidget);
    expect(find.text('تعديل عرضك'), findsOneWidget);
    expect(find.byType(SiteVisitCard), findsNothing, reason: 'a visit proposal would be written to Firestore');
    expect(find.byType(NegotiationThread), findsNothing);
    expect(find.text('اقترح سعراً آخر'), findsNothing, reason: 'a counter would be written to Firestore');
    expect(find.textContaining('أوافق على'), findsNothing);
  });

  testWidgets('THE CONTROL — the same quote on a store that negotiates: the instrument sees the site visit, the thread and the round', (WidgetTester tester) async {
    isGuestUser = false;
    await _pump(tester, _apiRow(), _Contractor(_Quotes(negotiates: true, mine: _pending())));
    expect(find.byType(SiteVisitCard), findsOneWidget);
    expect(find.byType(NegotiationThread), findsOneWidget);
    expect(find.text('اقترح سعراً آخر'), findsOneWidget);
  });

  testWidgets('AN ACCEPTED QUOTE draws the plan card on an API row too — the API\'s schedule, by the project\'s address, opened as the CONTRACTOR; a Firestore row\'s card has no address (the control)', (WidgetTester tester) async {
    isGuestUser = false;
    await _pump(tester, _apiRow(), _Contractor(_Quotes(negotiates: false, mine: _approved())));
    expect(find.text('تم قبول عرضك'), findsOneWidget, reason: 'the accepted quote itself is still shown');
    final PlanEntryCard api = tester.widget(find.byType(PlanEntryCard));
    expect(<String>[api.askedService.apiId, api.viewerSide], <String>[_p1, 'contractor']);
    await _pump(tester, _firestoreRow(), _Contractor(_Quotes(negotiates: true, mine: _approved())));
    final PlanEntryCard fs = tester.widget(find.byType(PlanEntryCard));
    expect(<String>[fs.askedService.apiId, fs.viewerSide], <String>['', 'contractor']);
  });

  // The call the sheet makes, driven — not the helper alone (rev, H5-1b-3a F1): a milestone typed
  // past the quote's own bounds is named on the sheet, and nothing is filed.
  testWidgets('THE SHEET names a milestone typed past the quote\'s bounds — an extra zero on one stage\'s price — and files nothing', (WidgetTester tester) async {
    isGuestUser = false;
    final _Quotes quotes = _Quotes(negotiates: false);
    await _pump(tester, _apiRow(), _Contractor(quotes));
    await tester.tap(find.text('تقديم عرض سعر'));
    for (int i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    Finder field(String hint) => find.byWidgetPredicate((Widget w) => w is TextField && w.decoration?.hintText == hint);
    Future<void> type(Finder f, String text) async {
      await tester.ensureVisible(f);
      await tester.enterText(f, text);
      await tester.pump();
    }

    await type(field('خبرتك، وكيف ستنفذ المشروع، وما يشمله السعر'), 'أنفذ العمل خلال شهر بجودة عالية');
    await tester.ensureVisible(find.text('عرض على مراحل'));
    await tester.tap(find.text('عرض على مراحل'));
    await tester.pump();
    await type(field('اسم المرحلة'), 'الأساسات');
    await type(find.descendant(of: find.byKey(const ValueKey<String>('stage-amount-0')), matching: find.byType(TextField)), '150000000');
    await tester.ensureVisible(find.text('إرسال العرض'));
    await tester.tap(find.text('إرسال العرض'));
    await tester.pump();
    expect(find.text('اكتب مبلغًا صحيحًا لكل مرحلة'), findsOneWidget);
    expect(quotes.filed, 0, reason: 'a quote the API would refuse whole was sent');
  });

  testWidgets('A GUEST on an API row is drawn nothing by the section, and nothing is asked', (WidgetTester tester) async {
    isGuestUser = true;
    final _Quotes quotes = _Quotes(negotiates: false);
    await _pump(tester, _apiRow(), _Contractor(quotes));
    expect(find.text('تقديم عرض سعر'), findsNothing);
    expect(quotes.asked, isEmpty);
  });
}
