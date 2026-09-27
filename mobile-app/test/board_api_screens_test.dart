// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The projects board's screens on a row the API answered (H5-0b-2c): no customer and, for anyone but
// a contractor or the project's customer, no description (0305). The card names the job, says the
// description is withheld and counts the photos it cannot show; the page reads the whole project
// once, says who reads the description, shows no person, and shows none of the actions that would
// aim a Firestore write at a phone the row does not have.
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
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser;
import 'package:real_state/ui/pages/full_asked_service_page.dart';
import 'package:real_state/ui/widgets/moderation/moderation_menu.dart';
import 'package:real_state/ui/widgets/project_card.dart';
import 'package:real_state/ui/widgets/request/save_request_button.dart';
import 'package:real_state/ui/widgets/request/withheld_details.dart';

const String _id = '01a0c1d2-0000-7000-8000-00000000dd01';
const String _brief = 'ترميم مطبخ كامل مع تغيير البلاط';
// The two lines, written out — not read back from `WithheldDetails.textFor`, which is the code under
// test: a test that asked it for the expected text could not see the two swapped.
const String _guestLine = 'سجّل دخولك كمقاول لقراءة وصف المشروع';
const String _customerLine = 'وصف المشروع يظهر للمقاولين فقط';

/// A row as `RequestsApi` builds one from D1: no customer, the API's address.
AskedService _row({bool withheld = true, List<String> services = const <String>['سباكة', 'كهرباء']}) =>
    AskedService.fromJson(<String, dynamic>{
      'apiId': _id, 'customerName': '', 'customerImageUrl': '', 'customerPhone': '',
      'serviceDetails': withheld ? '' : _brief, 'detailsWithheld': withheld,
      'date': '2026-09-24T10:00:00.000Z', 'location': 'الرياض', 'isOpen': true, 'status': 'open',
      'services': services, 'photoCount': 3, 'budgetMin': 5000, 'budgetMax': 15000,
    });

/// The cubit, with the one read the page makes and the one write it would make stubbed.
class _Cubit extends UsersCubit {
  _Cubit({this.whole});
  final AskedService? whole;
  final List<String> loaded = <String>[];
  int viewsRegistered = 0;
  @override
  Future<AskedService?> loadBoardProject(String apiId) async {
    loaded.add(apiId);
    return whole;
  }

  @override
  Future<void> registerAskedServiceView(AskedService askedService) async => viewsRegistered++;

  /// Every poster the page asked for — an API row has none, and a read by '' would ask Firestore
  /// for a user document at the collection's root.
  final List<String> posterReads = <String>[];
  @override
  Future<UserModel> getEachWorkerDataFromCubit(String phone) async {
    posterReads.add(phone);
    throw StateError('no poster in this test');
  }
}

/// A contractor signed in on an API build: their own quote asked of a seam that has none yet, and
/// `phone` named here, since it reads Firebase Auth's session in the app (declared in
/// backend/etl/fixtures/known-numbers.txt).
class _Quotes implements ContractorQuotes {
  final List<String> asked = <String>[];
  @override
  bool get tellsTheCustomer => true;
  @override
  bool get timesTheResponse => true;
  @override
  bool get negotiates => false;
  @override
  Future<ServiceApplication?> fetchMyQuote(AskedService project, {required String contractorPhone}) async {
    asked.add(project.apiId);
    return null;
  }

  @override
  Future<bool> fileQuote(AskedService project, ServiceApplication application) async => true;
  @override
  Future<QueryPage> fetchMyOffers({required String contractorPhone, bool reset = false, OfferFilter filter = OfferFilter.all}) async =>
      QueryPage.end;

  @override
  Future<void> withdrawOffer(MyOffer offer) async {}
}

class _ContractorCubit extends _Cubit {
  _ContractorCubit(this.quotes) : super(whole: _row()) {
    contractorQuotes = quotes;
    currentUserModel = UserModel(
      name: 'مقاول', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '', services: <dynamic>[],
      comments: <dynamic>[], phone: '+966552160052', stars: '0', wasCustomer: false, jobsDone: <dynamic>[],
      assessments: <dynamic>[], imageUrl: '', hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[],
    );
  }
  final _Quotes quotes;
  @override
  String get phone => '+966552160052';
}

Future<void> _pump(WidgetTester tester, Widget child, {UsersCubit? cubit}) async {
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: BlocProvider<UsersCubit>(create: (_) => cubit ?? _Cubit(), child: child),
      ),
    ),
  ));
  await tester.pump();
}

void main() {
  late bool wasGuest;
  setUp(() => wasGuest = isGuestUser);
  tearDown(() => isGuestUser = wasGuest);

  group('the board card', () {
    testWidgets('A WITHHELD row: the job named where the customer was, the withheld line said, and the photos COUNTED though none can show', (WidgetTester tester) async {
      isGuestUser = true;
      await _pump(tester, Scaffold(body: ProjectCard(askedService: _row(), onTap: () {})));
      expect(find.text('سباكة · كهرباء'), findsOneWidget, reason: 'the heading names the job — the API sends no person');
      expect(find.byType(WithheldDetails), findsOneWidget);
      expect(find.text(_guestLine), findsOneWidget);
      expect(find.text('3 صور'), findsOneWidget, reason: 'D1 carries a count and no photo; the chip shows it');
    });

    testWidgets('A READER\'s row: the description itself, and no withheld line', (WidgetTester tester) async {
      isGuestUser = false;
      await _pump(tester, Scaffold(body: ProjectCard(askedService: _row(withheld: false), onTap: () {})));
      expect(find.text(_brief), findsOneWidget);
      expect(find.byType(WithheldDetails), findsNothing);
    });
  });

  group('the project page', () {
    testWidgets('A GUEST on an API row: the page reads the whole project once, says to sign in as a contractor, shows no person, hides save and report, and is offered no quote', (WidgetTester tester) async {
      isGuestUser = true;
      final _Cubit cubit = _Cubit(whole: _row());
      await _pump(tester, FullAskedServcePoge(askedService: _row()), cubit: cubit);
      await tester.pump();
      expect(cubit.loaded, <String>[_id], reason: 'D2 is read once, by the address');
      expect(cubit.posterReads, isEmpty, reason: 'an API row has no poster to read');
      expect(find.text(_guestLine), findsOneWidget);
      expect(find.text('سباكة · كهرباء'), findsWidgets, reason: 'the poster card names the job, not a person');
      expect(find.byType(SaveRequestButton), findsNothing);
      expect(find.byType(ModerationMenu), findsNothing);
      // The quote section is on an API row since H5-1b-3 (a contractor's own quote, through the
      // seam) — and draws nothing for a guest.
      expect(find.text('تقديم عرض سعر'), findsNothing);
    });

    testWidgets('A CONTRACTOR on an API row is offered «تقديم عرض سعر» on the page itself — the quote section is there, asking the seam by the project\'s address (H5-1b-3)', (WidgetTester tester) async {
      isGuestUser = false;
      final _ContractorCubit cubit = _ContractorCubit(_Quotes());
      await _pump(tester, FullAskedServcePoge(askedService: _row()), cubit: cubit);
      await tester.pump();
      await tester.scrollUntilVisible(find.text('تقديم عرض سعر'), 200);
      expect(find.text('تقديم عرض سعر'), findsOneWidget);
      expect(cubit.quotes.asked, <String>[_id]);
    });

    testWidgets('A SIGNED-IN CUSTOMER browsing: told the description is for contractors, not to sign in', (WidgetTester tester) async {
      isGuestUser = false;
      await _pump(tester, FullAskedServcePoge(askedService: _row()), cubit: _Cubit(whole: _row()));
      await tester.pump();
      expect(find.text(_customerLine), findsOneWidget);
      expect(find.text(_guestLine), findsNothing);
    });

    testWidgets('A PARTY opening a project that has since been finished: D2 says so, and the page shows its state, not the card\'s «open» (H5-1b-2)', (WidgetTester tester) async {
      isGuestUser = false;
      final AskedService finished = _row(withheld: false)..status = AskedServiceStatus.completed;
      await _pump(tester, FullAskedServcePoge(askedService: _row()), cubit: _Cubit(whole: finished));
      await tester.pump();
      expect(find.text('مكتمل'), findsOneWidget, reason: 'the badge still reads the card\'s state');
      expect(find.text('مفتوح'), findsNothing);
    });

    testWidgets('A CONTRACTOR opening the same card row: D2 answers the description, and the page takes it in place of the withheld line', (WidgetTester tester) async {
      isGuestUser = false;
      await _pump(tester, FullAskedServcePoge(askedService: _row()), cubit: _Cubit(whole: _row(withheld: false)));
      await tester.pump();
      expect(find.text(_brief), findsOneWidget);
      expect(find.byType(WithheldDetails), findsNothing);
    });
  });
}
