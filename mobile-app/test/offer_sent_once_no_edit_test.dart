// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// APP-NOEDIT (offrw B2, plan §6.1, cases CO2 and CO3). The owner, 23 Nov 2026, first-hand: «the offer should be done once and
// the edit should be in the offer card only», «no edit allowed». An offer is SENT ONCE: there is no «تعديل عرضك» anywhere, the
// sheet «تقديم عرض سعر» is the first send's alone, and every later change is a step of the offer's path («سعر جديد»,
// «تحديث التفاصيل»). Held three ways: no source file of the app carries the sentence (so «عروضي» and every page that was ever
// given the button are covered at once), no page draws it over a quote in any state, and the first send is still the one door.
// Every word expected is written out here, never read from the code.
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser;
import 'package:real_state/ui/pages/my_quote_page.dart';
import 'package:real_state/ui/widgets/applications_section.dart';
import 'package:real_state/ui/widgets/quotes/quote_form.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966500000001';
const String _project = '01a0c1d2-0000-7000-8000-00000000d486';

/// The sentence this file holds out of the app: written here once, so a rename of the button is not a rename of the test.
const String _edit = 'تعديل عرضك';

AskedService _row() => AskedService.fromJson(<String, dynamic>{
      'apiId': _project, 'customerName': '', 'customerImageUrl': '', 'customerPhone': '',
      'date': '2026-11-18T07:00:00.000Z', 'isOpen': true, 'status': 'open', 'location': 'الرياض',
      'projectType': 'bathroom', 'serviceDetails': 'ترميم حمامين', 'services': <String>['سباك'], 'images': <String>[],
    });

/// The quote in each state a talk can leave it in; every one is still `pending`, so every one could once be edited.
Map<String, ServiceApplication> _quotes() {
  ServiceApplication quote(Map<String, dynamic> more) => ServiceApplication.fromJson(<String, dynamic>{
        'apiId': 'q-mine', 'contractorPhone': _me, 'message': 'أنفذ العمل خلال أسبوعين', 'price': 30000, 'status': 'pending',
        'date': '2026-11-18T10:00:00.000Z', 'priceMode': 'total', 'warranty': 'سنة على السباكة',
        ...more,
      });
  return <String, ServiceApplication>{
    'no talk': quote(<String, dynamic>{}),
    'the customer\'s price waits': quote(<String, dynamic>{
      'negotiation': 'countered',
      'rounds': <Map<String, dynamic>>[<String, dynamic>{'by': 'customer', 'kind': 'counter', 'price': 25000, 'note': 'أقل قليلًا'}],
    }),
    'the price is agreed': quote(<String, dynamic>{
      'negotiation': 'agreed',
      'rounds': <Map<String, dynamic>>[
        <String, dynamic>{'by': 'customer', 'kind': 'counter', 'price': 25000, 'note': 'أقل قليلًا'},
        <String, dynamic>{'by': 'contractor', 'kind': 'accepted', 'price': 25000},
      ],
    }),
    'no price yet': quote(<String, dynamic>{'price': 0}),
  };
}

UserModel _user() => UserModel(
      name: 'مقاول', location: 'الرياض', date: '2026-08-20 10:00:00.000', serial: '', services: <dynamic>[],
      comments: <dynamic>[], phone: _me, stars: '0', wasCustomer: false, jobsDone: <dynamic>[],
      assessments: <dynamic>[], imageUrl: '', hourlyRate: '', goods: <dynamic>[], projects: <dynamic>[],
    );

class _Users extends UsersCubit {
  _Users(this.quote) {
    currentUserModel = _user();
  }
  final ServiceApplication? quote;
  @override
  String get phone => _me;
  @override
  Future<AskedService?> loadBoardProject(String apiId) async => _row();
  @override
  Future<ServiceApplication?> loadMyApplication(AskedService askedService) async => quote;
  @override
  Future<void> registerAskedServiceView(AskedService askedService) async {}
  @override
  Future<bool> ownsRequestOnServer(String apiId) async => false;
}

Future<void> _frames(WidgetTester tester) async {
  for (int i = 0; i < 10; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// [child] over a contractor's cubit that answers [quote] as the contractor's own quote on the project.
Future<void> _pump(WidgetTester tester, ServiceApplication? quote, Widget child) async {
  final _Users users = _Users(quote);
  addTearDown(users.close);
  tester.view.physicalSize = const Size(411 * 3, 2600);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(const SizedBox());
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MultiBlocProvider(
      providers: <BlocProvider<dynamic>>[
        BlocProvider<UsersCubit>.value(value: users),
        BlocProvider<ChatCubit>(create: (_) => ChatCubit()),
      ],
      child: MaterialApp(home: Directionality(textDirection: TextDirection.rtl, child: child)),
    ),
  ));
  await _frames(tester);
}

Finder _anywhere(String text) => find.text(text, skipOffstage: false);

void main() {
  late bool wasGuest;
  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    wasGuest = isGuestUser;
    isGuestUser = false;
  });
  tearDown(() => isGuestUser = wasGuest);

  test('NO SOURCE FILE OF THE APP says «$_edit» — not a button, not a sheet\'s title, not a comment that a later reader would '
      'take for a door — and the sheet has no `isEditing`', () {
    final List<String> carrying = <String>[
      for (final FileSystemEntity f in Directory('lib').listSync(recursive: true))
        if (f is File && f.path.endsWith('.dart') && f.readAsStringSync().contains(_edit)) f.path,
    ];
    expect(carrying, isEmpty, reason: 'grep the SENTENCE, not the file: «عروضي» and every page that ever had the button');
    expect(File('lib/ui/widgets/quotes/quote_form.dart').readAsStringSync().contains('isEditing'), isFalse);
  });

  for (final MapEntry<String, ServiceApplication> q in _quotes().entries) {
    testWidgets('«عرضي على هذا المشروع» over a quote — ${q.key}: «سحب العرض» is the bar\'s only button; no «$_edit», no second send, '
        'no sheet', (WidgetTester tester) async {
      await _pump(tester, q.value, MyQuotePage(askedService: _row()));
      expect(find.byKey(const ValueKey<String>('myQuoteBar')), findsOneWidget, reason: 'CONTROL: the bar is there');
      expect(find.byKey(const ValueKey<String>('myQuoteWithdraw')), findsOneWidget, reason: 'CONTROL: and carries its button');
      expect(_anywhere(_edit), findsNothing);
      expect(_anywhere('تقديم عرض سعر'), findsNothing, reason: 'a second send is no more a door than an edit');
      expect(find.byType(QuoteFormSheet), findsNothing);
      expect(
        find.descendant(of: find.byKey(const ValueKey<String>('myQuoteBar')), matching: find.byType(ElevatedButton)),
        findsNothing,
        reason: 'the bar has no primary button at all',
      );
    });

    testWidgets('THE SECTION ALONE (no bar) over a quote — ${q.key}: no button under the path, no «$_edit»',
        (WidgetTester tester) async {
      await _pump(tester, q.value, Scaffold(body: SingleChildScrollView(child: ApplicationsSection(askedService: _row()))));
      expect(find.byType(ApplicationsSection), findsOneWidget);
      expect(_anywhere('عرضك قيد المراجعة'), findsWidgets, reason: 'CONTROL: the quote is drawn');
      expect(_anywhere(_edit), findsNothing);
      expect(_anywhere('تقديم عرض سعر'), findsNothing);
      // The path has its own moves (the three answers are buttons): what must be gone is a button for the offer as a whole.
      expect(find.widgetWithText(ElevatedButton, 'تقديم عرض سعر'), findsNothing);
      expect(find.byIcon(Icons.edit), findsNothing, reason: 'the pencil that came with the edit button');
    });
  }

  testWidgets('NO QUOTE YET is the one case with a door: the bar says «تقديم عرض سعر», and its sheet is the first send\'s, titled the '
      'same, never «$_edit»', (WidgetTester tester) async {
    await _pump(tester, null, MyQuotePage(askedService: _row()));
    expect(find.descendant(of: find.byKey(const ValueKey<String>('myQuoteBar')), matching: find.text('تقديم عرض سعر')),
        findsOneWidget);
    await tester.tap(find.text('تقديم عرض سعر'));
    await _frames(tester);
    expect(find.byType(QuoteFormSheet), findsOneWidget, reason: 'the first send\'s sheet');
    expect(find.descendant(of: find.byType(QuoteFormSheet), matching: find.text('تقديم عرض سعر')), findsOneWidget);
    expect(_anywhere(_edit), findsNothing);
  });

  testWidgets('THE SECTION ALONE with no quote draws the first send\'s button in the card, and it opens the same sheet',
      (WidgetTester tester) async {
    await _pump(tester, null, Scaffold(body: SingleChildScrollView(child: ApplicationsSection(askedService: _row()))));
    expect(find.widgetWithText(ElevatedButton, 'تقديم عرض سعر'), findsOneWidget);
    await tester.tap(find.widgetWithText(ElevatedButton, 'تقديم عرض سعر'));
    await _frames(tester);
    expect(find.byType(QuoteFormSheet), findsOneWidget);
    expect(_anywhere(_edit), findsNothing);
  });
}
