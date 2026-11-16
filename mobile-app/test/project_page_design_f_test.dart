// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The project page, design F (the owner, 16 Nov 2026, first-hand: «F», of six rendered designs; then «put the publisher
// avatar to the top below the image»): the photos fill the top with the title, the place and the price written on them;
// the publisher right under them; «ما تحتاجه للتسعير» read from the catalogue; and the quote button in a bar fixed at the
// screen's bottom, drawn exactly where the section would have drawn it. Each rule with a fixture where the wrong answer
// exists: no photo still draws the words; one photo draws no counter; a «لا» and a free-text answer are not lines; a
// closed project, a guest and a contractor's page with no bar keep the old places.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser;
import 'package:real_state/styles/app_theme.dart';
import 'package:real_state/ui/pages/full_asked_service_page.dart';
import 'package:real_state/ui/widgets/applications_section.dart';
import 'package:real_state/ui/widgets/project_card.dart';
import 'package:real_state/ui/widgets/quotes/quote_form.dart';

// A number declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966500000001';

Map<String, dynamic> _json([Map<String, dynamic> m = const <String, dynamic>{}]) => <String, dynamic>{
      'apiId': '01a0c1d2-0000-7000-8000-00000000f001', 'customerName': '', 'customerImageUrl': '', 'customerPhone': '',
      'date': DateTime.now().toUtc().subtract(const Duration(hours: 3)).toIso8601String(),
      'isOpen': true, 'status': 'open', 'location': 'الرياض', 'districtName': 'الملقا',
      'projectType': 'bathroom', 'contractScope': 'supplyAndInstall', 'budgetMin': 20000, 'budgetMax': 40000,
      'serviceDetails': 'ترميم حمامين في شقة مسكونة', 'services': <String>['سباك', 'مبلط'], 'applicationsCount': 4,
      'views': 37, 'images': <String>['https://x/a.webp', 'https://x/b.webp', 'https://x/c.webp'], 'posterFirstName': 'سلطان',
      'startWindow': 'خلال أسبوع',
      'specs': <String, dynamic>{
        'bathroomSubType': 'حمام عائلي مشترك', 'bathroomCount': 2, 'stripToSlab': false, 'replumb': true,
        'waterproofingRequired': true, 'fixturesBy': 'المقاول', 'showerType': 'دش', 'builtArea': 18,
        'accessNotes': 'الدخول من الباب الخلفي', 'siteVisitWelcome': true, 'materialsBy': 'على المقاول بالكامل',
      },
      ...m,
    };

AskedService _row([Map<String, dynamic> m = const <String, dynamic>{}]) => AskedService.fromJson(_json(m));

class _Cubit extends UsersCubit {
  _Cubit({this.contractor = false, this.mine}) {
    if (contractor) {
      currentUserModel = UserModel.fromJson(<String, dynamic>{'apiId': 'c1', 'name': 'مقاول', 'phone': _me, 'wasCustomer': false});
    }
  }
  final bool contractor;
  final ServiceApplication? mine;
  @override
  String get phone => contractor ? _me : '';
  @override
  Future<AskedService?> loadBoardProject(String apiId) async => null;
  @override
  Future<void> registerAskedServiceView(AskedService askedService) async {}
  @override
  Future<bool> ownsRequestOnServer(String apiId) async => false;
  @override
  Future<ServiceApplication?> loadMyApplication(AskedService askedService) async => mine;
}

Future<void> _pump(WidgetTester tester, AskedService row, {_Cubit? cubit}) async {
  tester.view.physicalSize = const Size(411 * 3, 2400);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: BlocProvider<UsersCubit>(create: (_) => cubit ?? _Cubit(), child: FullAskedServcePoge(askedService: row)),
      ),
    ),
  ));
  await tester.pump();
  await tester.pump();
}

const Key _top = ValueKey<String>('projectPageTop');
const Key _bar = ValueKey<String>('projectQuoteBar');

void main() {
  late bool wasGuest;
  setUp(() {
    wasGuest = isGuestUser;
    isGuestUser = true;
  });
  tearDown(() => isGuestUser = wasGuest);

  test('THE PRICE AS ONE LINE: the card\'s words, «ريال» last; none without a budget', () {
    String? of(num min, num max) => projectPriceSentence(_row(<String, dynamic>{'budgetMin': min, 'budgetMax': max}));
    expect(of(20000, 40000), 'من 20,000 إلى 40,000 ريال');
    expect(of(0, 15000), 'حتى 15,000 ريال');
    expect(of(80000, 0), 'من 80,000 ريال');
    expect(of(50000, 50000), '50,000 ريال');
    expect(of(0, 0), isNull);
  });

  test('«ما تحتاجه للتسعير»: a yes as its question, an answer as «السؤال: الجواب», then the visit and the materials; never a «لا», free text, or a stray key', () {
    expect(projectQuoteChecklist(_row(<String, dynamic>{
      'specs': <String, dynamic>{..._json()['specs'] as Map<String, dynamic>, 'notAField': 'x'},
    })), <String>[
      'نوع الحمام: حمام عائلي مشترك',
      'عدد دورات المياه: 2',
      'تغيير السباكة بالكامل',
      'مطلوب عزل مائي',
      'الأطقم والخلاطات على: المقاول',
      'نوع الحمام: دش',
      'يرحّب بزيارة الموقع قبل التسعير',
      'توريد المواد: على المقاول بالكامل',
    ]);
    // A «لا» to the visit is no line; a project the catalogue does not describe has none at all.
    expect(projectQuoteChecklist(_row(<String, dynamic>{'specs': <String, dynamic>{'siteVisitWelcome': false, 'replumb': false}})), isEmpty);
    expect(projectQuoteChecklist(_row(<String, dynamic>{'projectType': ''})), isEmpty);
  });

  testWidgets('THE TOP: the title, the contract and place, and the price on the photos; the counter only for more than one', (WidgetTester tester) async {
    await _pump(tester, _row());
    for (final String words in <String>['تجديد حمامات', 'توريد وتنفيذ · الرياض، الملقا', 'من 20,000 إلى 40,000 ريال', '1 / 3']) {
      expect(find.descendant(of: find.byKey(_top), matching: find.text(words)), findsOneWidget, reason: words);
    }
    expect(find.byKey(const ValueKey<String>('projectPagePhotos')), findsOneWidget);

    await _pump(tester, _row(<String, dynamic>{'images': <String>['https://x/a.webp']}));
    expect(find.byKey(const ValueKey<String>('projectPhotoCount')), findsNothing, reason: 'one photo: no «1 / 1»');
    expect(find.byKey(const ValueKey<String>('projectPagePhotos')), findsOneWidget);
  });

  testWidgets('NO PHOTO: the same words on the app\'s green, never an empty frame; the board\'s cover stands in for the photos', (WidgetTester tester) async {
    await _pump(tester, _row(<String, dynamic>{'images': <String>[], 'budgetMin': 0, 'budgetMax': 0}));
    expect(find.byKey(const ValueKey<String>('projectPagePhotos')), findsNothing);
    expect(tester.widget<ColoredBox>(find.byKey(_top)).color, AppTheme.accent);
    expect(find.descendant(of: find.byKey(_top), matching: find.text('تجديد حمامات')), findsOneWidget);
    expect(find.descendant(of: find.byKey(_top), matching: find.text('بدون ميزانية')), findsOneWidget);

    await _pump(tester, _row(<String, dynamic>{'images': <String>[], 'coverPhoto': 'https://x/cover.webp'}));
    expect(find.byKey(const ValueKey<String>('projectPagePhotos')), findsOneWidget, reason: 'the cover until the whole read lands');
  });

  testWidgets('THE PUBLISHER right under the photos (the owner, 16 Nov), above what to price from; the counts under the name', (WidgetTester tester) async {
    await _pump(tester, _row());
    final Rect top = tester.getRect(find.byKey(_top));
    final Rect avatar = tester.getRect(find.byKey(const ValueKey<String>('requestPosterAvatar')));
    final Rect checklist = tester.getRect(find.byKey(const ValueKey<String>('projectQuoteChecklist')));
    expect(avatar.top, greaterThanOrEqualTo(top.bottom - 0.5));
    expect(avatar.top - top.bottom, lessThan(30), reason: 'the first thing under the photos');
    expect(avatar.bottom, lessThan(checklist.top));
    expect(find.text('سلطان'), findsOneWidget);
    expect(find.text('4 عروض'), findsOneWidget);
    expect(find.text('البدء: خلال أسبوع'), findsOneWidget);
    expect(tester.getRect(find.text('4 عروض')).top, greaterThan(avatar.bottom));
  });

  testWidgets('THE BAR: a contractor on an open project quotes from the bar, and the section draws no second button', (WidgetTester tester) async {
    isGuestUser = false;
    await _pump(tester, _row(), cubit: _Cubit(contractor: true));
    expect(find.byKey(_bar), findsOneWidget);
    expect(find.text('تقديم عرض سعر'), findsOneWidget, reason: 'once: in the bar');
    expect(find.descendant(of: find.byKey(_bar), matching: find.text('من 20,000 إلى 40,000 ريال')), findsOneWidget);
    await tester.tap(find.descendant(of: find.byKey(_bar), matching: find.text('تقديم عرض سعر')));
    // A photo still loading animates for ever, so the sheet is waited for, not settled.
    for (int i = 0; i < 5; i++) {
      await tester.pump(const Duration(milliseconds: 200));
    }
    expect(find.byType(QuoteFormSheet), findsOneWidget, reason: 'the bar opens the section\'s own quote form');
  });

  testWidgets('THE BAR after a quote: «تعديل عرضك»', (WidgetTester tester) async {
    isGuestUser = false;
    final ServiceApplication quote = ServiceApplication.fromJson(<String, dynamic>{
      'contractorPhone': _me, 'message': 'أنفذ العمل خلال أسبوعين', 'price': 30000, 'status': 'pending',
      'date': '2026-11-16T10:00:00.000Z',
    });
    await _pump(tester, _row(), cubit: _Cubit(contractor: true, mine: quote));
    expect(find.descendant(of: find.byKey(_bar), matching: find.text('تعديل عرضك')), findsOneWidget);
    expect(find.text('تعديل عرضك'), findsOneWidget);
  });

  testWidgets('NO BAR where the section draws no button: a closed project, and a guest', (WidgetTester tester) async {
    isGuestUser = false;
    await _pump(tester, _row(<String, dynamic>{'status': 'closed', 'isOpen': false}), cubit: _Cubit(contractor: true));
    expect(find.byKey(_bar), findsNothing);
    expect(find.text('لم يعد هذا الطلب يستقبل عروضًا'), findsOneWidget, reason: 'the section says so in its place');
    isGuestUser = true;
    await _pump(tester, _row());
    expect(find.byKey(_bar), findsNothing);
    expect(find.text('تقديم عرض سعر'), findsNothing);
  });

  testWidgets('THE SECTION ALONE (no bar handed in) keeps its own button', (WidgetTester tester) async {
    isGuestUser = false;
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: BlocProvider<UsersCubit>(
          create: (_) => _Cubit(contractor: true),
          child: Scaffold(body: SingleChildScrollView(child: ApplicationsSection(askedService: _row()))),
        ),
      ),
    ));
    await tester.pump();
    await tester.pump();
    expect(find.text('تقديم عرض سعر'), findsOneWidget);
  });
}
