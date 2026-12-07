// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A contractor's own first send counts on the page it was sent from, at once: the cubit adds the offer to the project's
// `applicationsCount`, and the section tells the page (`onLifecycleChanged`), whose header then says «عرض واحد» where it said
// «كن أول من يقدّم». Before, the page kept the invitation until the next visit (the walk of 7 Dec 2026, B1). A send the server
// refused counts nothing, and the header keeps its invitation.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart' show ApiException;
import 'package:real_state/data/api/contractor_quotes.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/my_offer.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/widgets/applications_section.dart';
import 'package:real_state/ui/widgets/project_card.dart' show kFirstOfferInvite, offersCountLabel;
import 'package:real_state/ui/widgets/quotes/quote_form.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160052';
const String _p1 = '01a0c1d2-0000-7000-8000-00000000ee03';
const String _messageHint = 'خبرتك، وكيف ستنفذ المشروع، وما يشمله السعر وما لا يشمله';

class _Quotes implements ContractorQuotes {
  ApiException? failWith;

  @override
  Future<ServiceApplication?> fetchMyQuote(AskedService project, {required String contractorPhone}) async => null;

  @override
  Future<bool> fileQuote(AskedService project, ServiceApplication application) async {
    if (failWith != null) throw failWith!;
    return true;
  }

  @override
  Future<QueryPage> fetchMyOffers(
          {required String contractorPhone, bool reset = false, OfferFilter filter = OfferFilter.all, OfferSort sort = OfferSort.latest}) async =>
      QueryPage.end;
  @override
  Future<void> withdrawOffer(MyOffer offer) async {}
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

/// The page's header line, drawn as full_asked_service_page.dart draws it, over the section, which tells it when an offer changed.
class _Page extends StatefulWidget {
  const _Page(this.project);
  final AskedService project;
  @override
  State<_Page> createState() => _PageState();
}

class _PageState extends State<_Page> {
  @override
  Widget build(BuildContext context) {
    final AskedService s = widget.project;
    return Column(children: <Widget>[
      Text(s.applicationsCount == 0 && s.isOpen ? kFirstOfferInvite : offersCountLabel(s.applicationsCount), key: const ValueKey<String>('header')),
      ApplicationsSection(askedService: s, onLifecycleChanged: () {
        if (mounted) setState(() {});
      }),
    ]);
  }
}

Future<void> _frames(WidgetTester tester, [int n = 8]) async {
  for (int i = 0; i < n; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Future<void> _pump(WidgetTester tester, _Quotes quotes, AskedService project) async {
  tester.view.physicalSize = const Size(1080, 2400);
  tester.view.devicePixelRatio = 2.625;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: BlocProvider<UsersCubit>.value(
          value: _Contractor(quotes),
          child: BlocProvider<ChatCubit>(
            create: (_) => ChatCubit(),
            child: Scaffold(body: SingleChildScrollView(child: _Page(project))),
          ),
        ),
      ),
    ),
  ));
  await _frames(tester, 4);
}

Finder _keyed(String key) => find.byKey(ValueKey<String>(key));

String _header(WidgetTester tester) => tester.widget<Text>(_keyed('header')).data!;

Future<void> _send(WidgetTester tester) async {
  final Finder door = find.text('تقديم عرض سعر');
  await tester.scrollUntilVisible(door, 200);
  await tester.tap(door);
  await _frames(tester);
  expect(find.byType(QuoteFormSheet), findsOneWidget, reason: 'the sheet rose');
  final Finder message = find.byWidgetPredicate((Widget w) => w is TextField && w.decoration?.hintText == _messageHint);
  await tester.ensureVisible(message);
  await tester.enterText(message, 'أنفذ العمل خلال شهر بجودة عالية');
  await tester.pump();
  await tester.ensureVisible(_keyed('quote-total'));
  await tester.enterText(_keyed('quote-total'), '150000');
  await tester.pump();
  await tester.tap(find.text('إرسال العرض'));
  await _frames(tester, 30);
}

AskedService _project() => AskedService.fromJson(<String, dynamic>{
      'apiId': _p1, 'customerPhone': '', 'date': '2026-09-24T10:00:00.000Z', 'serviceDetails': 'ترميم مطبخ',
      'status': 'open', 'isOpen': true, 'services': <String>['سباكة'],
    });

void main() {
  late bool wasGuest;
  late String? wasPhone;
  setUp(() {
    wasGuest = isGuestUser;
    wasPhone = userPhone;
    isGuestUser = false;
    userPhone = _me;
    SharedPreferences.setMockInitialValues(<String, Object>{});
  });
  tearDown(() {
    isGuestUser = wasGuest;
    userPhone = wasPhone;
  });

  testWidgets('the first offer sent from the page: the header says «عرض واحد» at once, not «كن أول من يقدّم» until the next visit', (WidgetTester tester) async {
    final AskedService project = _project();
    await _pump(tester, _Quotes(), project);
    expect(_header(tester), kFirstOfferInvite, reason: 'nobody has offered yet');
    await _send(tester);
    expect(find.byType(QuoteFormSheet), findsNothing, reason: 'sent: the sheet closed');
    expect(project.applicationsCount, 1, reason: 'the cubit counted it');
    expect(_header(tester), 'عرض واحد', reason: 'the page drew the count it was told of');
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(seconds: 5));
  });

  testWidgets('CONTROL: a send the server refused counts nothing, and the header keeps its invitation', (WidgetTester tester) async {
    final AskedService project = _project();
    await _pump(tester, _Quotes()..failWith = const ApiException(422, 'price_required'), project);
    await _send(tester);
    expect(project.applicationsCount, 0);
    expect(_header(tester), kFirstOfferInvite);
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(seconds: 5));
  });
}
