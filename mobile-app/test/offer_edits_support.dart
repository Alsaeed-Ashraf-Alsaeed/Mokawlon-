// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// What the tests of «تحديث التفاصيل» and of the agreed offer's re-split share (offrw B2, push 4a): a contractor's own offer, the
// offer's page it lives on, and fakes for the two stores the page reads and writes through (`ContractorQuotes`, `OfferEdits`).
// A fake that lands a write changes what the page reads next, as the server does; one that lands it and then goes silent is the
// timeout the app reads before it speaks about.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/api_client.dart' show ApiException;
import 'package:real_state/data/api/contractor_quotes.dart';
import 'package:real_state/data/api/offer_edits.dart';
import 'package:real_state/data/api/page.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/my_offer.dart';
import 'package:real_state/data/models/offer_change_model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/data/nafath/nafath_gate.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/widgets/applications_section.dart';
import 'package:real_state/ui/widgets/quotes/quote_terms.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String offerTestMe = '+966552160052';
const String offerTestProject = '01a0c1d2-0000-7000-8000-00000000ee03';

/// A day the whole file stands on, so the dates drawn are the same on any day the tests run.
final DateTime offerTestPhoneNow = DateTime.utc(2026, 11, 1, 9, 0);

class OfferTestGate implements NafathGateSource {
  OfferTestGate(this.on);
  final bool on;
  @override
  Future<Map<String, dynamic>?> read() async => <String, dynamic>{'requiredForPublishers': on};
}

/// The page's own store: `fetchMyQuote` answers [mine] and counts how often it was asked.
class OfferTestQuotes implements ContractorQuotes {
  ServiceApplication? mine;

  /// What the page read.
  int reads = 0;

  @override
  Future<ServiceApplication?> fetchMyQuote(AskedService project, {required String contractorPhone}) async {
    reads++;
    return mine;
  }

  @override
  Future<bool> fileQuote(AskedService project, ServiceApplication application) async => true;
  @override
  Future<QueryPage> fetchMyOffers(
          {required String contractorPhone, bool reset = false, OfferFilter filter = OfferFilter.all, OfferSort sort = OfferSort.latest}) async =>
      QueryPage.end;
  @override
  Future<void> withdrawOffer(MyOffer offer) async {}
}

/// The doors of 0513, «تحديث التفاصيل» and the re-split recorded («حدد السعر» is not driven here).
class OfferTestEdits implements OfferEdits {
  final List<OfferDetailsDraft> details = <OfferDetailsDraft>[];
  final List<({List<StageAmount>? stageAmounts, List<num>? lineAmounts})> resplits =
      <({List<StageAmount>? stageAmounts, List<num>? lineAmounts})>[];
  ApiException? failWith;

  /// What the server does as it takes the write (the offer changes under the page).
  void Function(OfferDetailsDraft draft)? onDetails;
  void Function(List<StageAmount>? stageAmounts, List<num>? lineAmounts)? onResplit;

  /// The write lands, and then no answer comes.
  bool landThenSilent = false;

  @override
  Future<List<OfferChange>> setDetails(AskedService project, OfferDetailsDraft draft) async {
    if (failWith != null) throw failWith!;
    details.add(draft);
    onDetails?.call(draft);
    if (landThenSilent) throw const ApiException(0, 'network');
    return <OfferChange>[
      const OfferChange(ordinal: 1, kind: OfferChangeKind.details, at: '2026-11-24T10:00:00.000Z', changed: <String>['message']),
    ];
  }

  @override
  Future<List<OfferChange>> resplit(AskedService project, {List<StageAmount>? stageAmounts, List<num>? lineAmounts}) async {
    if (failWith != null) throw failWith!;
    resplits.add((stageAmounts: stageAmounts, lineAmounts: lineAmounts));
    onResplit?.call(stageAmounts, lineAmounts);
    if (landThenSilent) throw const ApiException(0, 'network');
    return <OfferChange>[
      const OfferChange(ordinal: 1, kind: OfferChangeKind.resplit, at: '2026-11-24T10:00:00.000Z', changed: <String>['stages']),
    ];
  }

  @override
  Future<List<OfferChange>> setPrice(AskedService project, OfferPriceDraft draft) => throw UnimplementedError();
}

class OfferTestContractor extends UsersCubit {
  OfferTestContractor(OfferTestQuotes quotes, OfferTestEdits edits, {bool verified = true}) : super() {
    contractorQuotes = quotes;
    offerEdits = edits;
    currentUserModel = UserModel(
      name: 'مقاول', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '', services: <dynamic>[],
      comments: <dynamic>[], phone: offerTestMe, stars: '0', wasCustomer: false, jobsDone: <dynamic>[], assessments: <dynamic>[],
      imageUrl: '', hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[],
    )..nafathVerified = verified;
  }
  @override
  String get phone => offerTestMe;
}

AskedService offerTestRow({String status = 'open', bool takenDown = false, bool blocked = false}) =>
    AskedService.fromJson(<String, dynamic>{
      'apiId': offerTestProject, 'customerPhone': '', 'date': '2026-09-24T10:00:00.000Z', 'serviceDetails': 'ترميم مطبخ',
      'status': status, 'isOpen': status == 'open', 'services': <String>['سباكة'],
      if (takenDown) 'takenDown': true,
      if (blocked) 'customerBlockedByCaller': true,
    });

/// Two milestones, 25,000 and 15,000 by default; [amounts] changes what each is worth.
List<Map<String, dynamic>> offerTestStages({List<num> amounts = const <num>[25000, 15000]}) => <Map<String, dynamic>>[
      <String, dynamic>{'id': 'k1', 'title': 'الحفر', 'amount': amounts[0], 'durationDays': 0, 'note': 'أعمال الحفر', 'endsOn': '2026-12-10'},
      <String, dynamic>{'id': 'k2', 'title': 'التشطيب', 'amount': amounts[1], 'durationDays': 0, 'note': '', 'endsOn': '2026-12-31'},
    ];

/// Two parts, 25,000 and 15,000 by default.
List<Map<String, dynamic>> offerTestLines({List<num> amounts = const <num>[25000, 15000]}) => <Map<String, dynamic>>[
      <String, dynamic>{'label': 'المصنعية', 'amount': amounts[0]},
      <String, dynamic>{'label': 'المواد', 'amount': amounts[1]},
    ];

/// The old four-way cost lines of an offer from before the parts: no line rows, `legacy`.
List<Map<String, dynamic>> offerTestLegacyLines() => <Map<String, dynamic>>[
      <String, dynamic>{'label': 'المصنعية', 'amount': 25000, 'legacy': true},
      <String, dynamic>{'label': 'المواد', 'amount': 15000, 'legacy': true},
    ];

/// The two rounds of an agreed price: the customer countered, the contractor accepted.
List<Map<String, dynamic>> offerTestAgreedRounds({num price = 40000}) => <Map<String, dynamic>>[
      <String, dynamic>{'by': 'customer', 'kind': 'counter', 'price': price, 'note': 'أقل قليلًا', 'durationDays': 0, 'at': '2026-10-26T10:00:00.000Z'},
      <String, dynamic>{'by': 'contractor', 'kind': 'accepted', 'price': price, 'note': '', 'durationDays': 0, 'at': '2026-10-27T10:00:00.000Z'},
    ];

/// The contractor's own offer, as D12 answers it.
ServiceApplication offerTestOffer({
  num price = 40000,
  String message = 'عرض تفصيلي للمشروع بكامل التفاصيل',
  String warranty = '',
  String starts = '2026-12-01',
  String ends = '2026-12-31',
  List<Map<String, dynamic>> stages = const <Map<String, dynamic>>[],
  List<Map<String, dynamic>> lines = const <Map<String, dynamic>>[],
  String mode = 'total',
  String status = 'pending',
  List<Map<String, dynamic>> rounds = const <Map<String, dynamic>>[],
  List<Map<String, dynamic>> changes = const <Map<String, dynamic>>[],
}) =>
    ServiceApplication.fromJson(<String, dynamic>{
      'apiId': 'q-1', 'contractorPhone': offerTestMe, 'status': status, 'price': price, 'filedPrice': price, 'message': message,
      'warranty': warranty, 'date': '2026-10-25T10:00:00.000Z',
      'negotiation': rounds.isEmpty ? 'none' : (rounds.last['kind'] == 'accepted' ? 'agreed' : 'countered'),
      'rounds': rounds, 'durationDays': 30, 'priceMode': mode,
      if (starts.isNotEmpty) 'startsOn': starts,
      if (ends.isNotEmpty) 'endsOn': ends,
      if (stages.isNotEmpty) 'proposedStages': stages,
      if (lines.isNotEmpty) 'priceLines': lines,
      if (changes.isNotEmpty) 'changes': changes,
    });

Future<void> frames(WidgetTester tester, [int n = 6]) async {
  for (int i = 0; i < n; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// The offer's page, as the contractor reads it, over the two fakes.
Future<OfferTestContractor> pumpOfferPage(WidgetTester tester, OfferTestQuotes quotes, OfferTestEdits edits,
    {AskedService? row, bool verified = true, Size size = const Size(1080, 2400), double dpr = 2.625, double textScale = 1}) async {
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = dpr;
  addTearDown(tester.view.reset);
  final OfferTestContractor cubit = OfferTestContractor(quotes, edits, verified: verified);
  await tester.pumpWidget(const SizedBox());
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      builder: (BuildContext c, Widget? child) =>
          MediaQuery(data: MediaQuery.of(c).copyWith(textScaler: TextScaler.linear(textScale)), child: child!),
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: BlocProvider<UsersCubit>.value(
          value: cubit,
          child: BlocProvider<ChatCubit>(
            create: (_) => ChatCubit(),
            child: Scaffold(body: SingleChildScrollView(child: ApplicationsSection(askedService: row ?? offerTestRow()))),
          ),
        ),
      ),
    ),
  ));
  await frames(tester, 4);
  return cubit;
}

Finder keyed(String key) => find.byKey(ValueKey<String>(key));

/// A tap that waits for scrolls to come to rest first (a Scrollable ignores pointers while its activity is in motion, and a field
/// just typed in scrolls its caret into view), then brings the target in.
Future<void> tapSettled(WidgetTester tester, Finder f) async {
  await tester.pumpAndSettle(const Duration(milliseconds: 50));
  await tester.ensureVisible(f);
  await tester.pumpAndSettle(const Duration(milliseconds: 50));
  await tester.tap(f);
  await frames(tester);
}

Future<void> typeIn(WidgetTester tester, Finder f, String text) async {
  await tester.ensureVisible(f);
  await tester.enterText(f, text);
  await tester.pump();
}

ApiException conflict(String reason) => ApiException(409, 'conflict', extra: <String, dynamic>{'reason': reason});

/// What a test of these two doors stands on: the guest flag, the phone, the phone's clock, fatal tap warnings.
void offerTestHooks() {
  late bool wasGuest;
  late String? wasPhone;
  setUp(() {
    wasGuest = isGuestUser;
    wasPhone = userPhone;
    isGuestUser = false;
    userPhone = offerTestMe;
    quoteNow = () => offerTestPhoneNow;
    // A tap that lands on nothing is a failed test, not a warning (a scroll in motion ignores pointers).
    WidgetController.hitTestWarningShouldBeFatal = true;
    SharedPreferences.setMockInitialValues(<String, Object>{});
  });
  tearDown(() {
    isGuestUser = wasGuest;
    userPhone = wasPhone;
    quoteNow = DateTime.now;
    WidgetController.hitTestWarningShouldBeFatal = false;
    NafathConfig.debugSource = null;
  });
}
