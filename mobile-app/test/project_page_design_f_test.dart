// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The project page, design F (the owner, 16 Nov 2026, first-hand: «F», of six rendered designs; then «put the publisher
// avatar to the top below the image»): the photos fill the top with the title, the place and the price written on them;
// the publisher right under them; «مواصفات المشروع» next (16 Nov: «DO IT», «ما تحتاجه للتسعير» removed); and the quote button in a bar fixed at the
// screen's bottom, drawn exactly where the section would have drawn it. Each rule with a fixture where the wrong answer
// exists: no photo still draws the words; one photo draws no counter; the pricing list is drawn for nobody; a
// closed project, a guest and a contractor's page with no bar keep the old places.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/my_offer.dart';
import 'package:real_state/data/models/service_application_model.dart';
import 'package:real_state/logic/chat_cubit/chat_cubit.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser;
import 'package:real_state/styles/app_theme.dart';
import 'package:real_state/ui/pages/full_asked_service_page.dart';
import 'package:real_state/ui/pages/my_quote_page.dart';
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
  ServiceApplication? mine;
  int myReads = 0;
  final List<MyOffer> withdrawn = <MyOffer>[];
  @override
  String get phone => contractor ? _me : '';
  @override
  Future<AskedService?> loadBoardProject(String apiId) async => null;
  @override
  Future<void> registerAskedServiceView(AskedService askedService) async {}
  @override
  Future<bool> ownsRequestOnServer(String apiId) async => false;
  @override
  Future<ServiceApplication?> loadMyApplication(AskedService askedService) async {
    myReads++;
    return mine;
  }
  @override
  Future<void> withdrawOfferFromCubit(MyOffer offer) async {
    withdrawn.add(offer);
    // As the server answers it: the next read of the quote says it was withdrawn.
    mine = ServiceApplication.fromJson(<String, dynamic>{..._quoteJson, 'status': 'withdrawn'});
  }
}

const Map<String, dynamic> _quoteJson = <String, dynamic>{
  'contractorPhone': _me, 'message': 'أنفذ العمل خلال أسبوعين', 'price': 30000, 'status': 'pending',
  'date': '2026-11-16T10:00:00.000Z',
};

ServiceApplication _quote([String status = 'pending']) =>
    ServiceApplication.fromJson(<String, dynamic>{..._quoteJson, 'status': status});

/// A loading photo animates for ever, so a step is waited for, never settled.
Future<void> _frames(WidgetTester tester) async {
  for (int i = 0; i < 5; i++) {
    await tester.pump(const Duration(milliseconds: 200));
  }
}

Future<void> _pump(WidgetTester tester, AskedService row, {_Cubit? cubit}) async {
  tester.view.physicalSize = const Size(411 * 3, 2400);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  // Above the app, as main.dart has them: a page pushed on top (the quote's own) reads them too, and the hired
  // quote's «فتح المحادثة» asks the chats.
  await tester.pumpWidget(MultiBlocProvider(
    providers: <BlocProvider<dynamic>>[
      BlocProvider<UsersCubit>(create: (_) => cubit ?? _Cubit()),
      BlocProvider<ChatCubit>(create: (_) => ChatCubit()),
    ],
    child: ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Directionality(textDirection: TextDirection.rtl, child: FullAskedServcePoge(askedService: row)),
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

  testWidgets('«مواصفات المشروع» right BELOW «وصف المشروع» (the owner, 16 Nov 2026: «make the project details below the '
      'project description and that\'s it»); «ما تحتاجه للتسعير» is gone, for a contractor and for the customer '
      '(«ملخص مشروعك»), and no answer is lost', (WidgetTester tester) async {
    for (final bool owner in <bool>[false, true]) {
      isGuestUser = false;
      await _pump(tester, _row(owner ? <String, dynamic>{'customerPhone': _me} : const <String, dynamic>{}),
          cubit: _Cubit(contractor: true));
      final String who = owner ? 'the customer' : 'a contractor';
      expect(find.text('ما تحتاجه للتسعير'), findsNothing, reason: who);
      expect(find.text('ملخص مشروعك'), findsNothing, reason: who);
      expect(find.byKey(const ValueKey<String>('projectQuoteChecklist')), findsNothing, reason: who);
      final Finder specs = find.byKey(const ValueKey<String>('projectSpecsCard'));
      expect(specs, findsOneWidget, reason: who);
      final Rect card = tester.getRect(specs);
      final Rect description = tester.getRect(find.ancestor(of: find.text('وصف المشروع'), matching: find.byType(Container)).first);
      expect(card.top, greaterThan(tester.getRect(find.text('وصف المشروع')).bottom), reason: '$who: below the description');
      // Right under it: nothing between the description's card and this one but the gap between cards.
      expect(card.top - description.bottom, lessThan(30), reason: '$who: the next card after the description');
      // «على المقاول بالكامل» (`materialsBy`) is not among them since 22 Nov 2026: under «توريد وتنفيذ» the scope is that
      // answer, and the page, like the form, no longer asks it a second time (pathwalk F05).
      for (final String words in <String>['حمام عائلي مشترك', 'دش', 'الدخول من الباب الخلفي']) {
        expect(find.descendant(of: specs, matching: find.text(words)), findsOneWidget, reason: '$who: $words');
      }
    }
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
    expect(find.byKey(const ValueKey<String>('projectTopIsReference')), findsNothing);
  });

  testWidgets('REFERENCE PHOTOS ONLY (the owner, 18 Nov 2026: «it should contain the images and if there are not images to be '
      'green»): the top shows them, says «صور مرجعية», and is not the green', (WidgetTester tester) async {
    await _pump(tester, _row(<String, dynamic>{
      'images': <String>[],
      'inspirationImages': <String>['https://x/i1.webp', 'https://x/i2.webp'],
    }));
    expect(find.byKey(const ValueKey<String>('projectPagePhotos')), findsOneWidget);
    expect(find.byType(ColoredBox).evaluate().where((Element e) => e.widget.key == _top), isEmpty, reason: 'no green top');
    expect(find.descendant(of: find.byKey(_top), matching: find.text('صور مرجعية')), findsOneWidget);
    expect(find.descendant(of: find.byKey(_top), matching: find.text('1 / 2')), findsOneWidget);

    // The site's photos win over the reference ones, and then the top makes no «صور مرجعية» claim.
    await _pump(tester, _row(<String, dynamic>{
      'images': <String>['https://x/a.webp'],
      'inspirationImages': <String>['https://x/i1.webp'],
    }));
    expect(find.byKey(const ValueKey<String>('projectTopIsReference')), findsNothing);
    expect(find.byKey(const ValueKey<String>('projectPhotoCount')), findsNothing, reason: 'one site photo, the reference not counted');
  });

  testWidgets('THE PUBLISHER right under the photos (the owner, 16 Nov), above what to price from; the counts under the name', (WidgetTester tester) async {
    await _pump(tester, _row());
    final Rect top = tester.getRect(find.byKey(_top));
    final Rect avatar = tester.getRect(find.byKey(const ValueKey<String>('requestPosterAvatar')));
    final Rect specs = tester.getRect(find.byKey(const ValueKey<String>('projectSpecsCard')));
    expect(avatar.top, greaterThanOrEqualTo(top.bottom - 0.5));
    expect(avatar.top - top.bottom, lessThan(30), reason: 'the first thing under the photos');
    expect(avatar.bottom, lessThan(specs.top));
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

  testWidgets('A QUOTE FILED (the owner, 16 Nov 2026): the project page draws no quote card; its bar says how it stands '
      'and opens «تفاصيل عرضك», where the quote and «سحب العرض» are, and no edit button (an offer is sent once)',
      (WidgetTester tester) async {
    isGuestUser = false;
    await _pump(tester, _row(), cubit: _Cubit(contractor: true, mine: _quote()));
    final Finder bar = find.byKey(_bar);
    expect(find.descendant(of: bar, matching: find.text('عرضك قيد المراجعة')), findsOneWidget);
    expect(find.descendant(of: bar, matching: find.text('30,000 ريال')), findsOneWidget);
    expect(find.descendant(of: bar, matching: find.text('تفاصيل عرضك')), findsOneWidget);
    expect(find.text('تعديل عرضك'), findsNothing, reason: 'the edit button is on the quote\'s own page');
    expect(find.text('أنفذ العمل خلال أسبوعين'), findsNothing, reason: 'no quote card at the project page\'s end');
    expect(find.byType(MyQuotePage), findsNothing, reason: 'CONTROL: not open before the tap');

    await tester.tap(find.descendant(of: bar, matching: find.text('تفاصيل عرضك')));
    await _frames(tester);
    expect(find.byType(MyQuotePage), findsOneWidget);
    expect(find.text('عرضي على هذا المشروع'), findsOneWidget);
    expect(find.text('أنفذ العمل خلال أسبوعين'), findsOneWidget, reason: 'the quote\'s words, on its page');
    expect(find.text('عرضك قيد المراجعة'), findsOneWidget, reason: 'its status on its page (the bar is behind it)');
    expect(find.byKey(const ValueKey<String>('myQuoteBar')), findsOneWidget, reason: 'the page\'s bar is there');
    expect(find.text('تعديل عرضك'), findsNothing, reason: 'no edit button in the page\'s bar: an offer is sent once');
    expect(find.text('تقديم عرض سعر'), findsNothing, reason: 'nor a second send');
    expect(find.byKey(const ValueKey<String>('myQuoteWithdraw')), findsOneWidget, reason: 'a waiting quote may be withdrawn');
    expect(find.byType(QuoteFormSheet), findsNothing, reason: 'and no sheet to open over a sent quote');
  });

  testWidgets('«سحب العرض» on the quote\'s page: confirmed, withdrawn by the project\'s address, and the project page\'s bar '
      'reads it again on the way back', (WidgetTester tester) async {
    isGuestUser = false;
    final _Cubit cubit = _Cubit(contractor: true, mine: _quote());
    await _pump(tester, _row(), cubit: cubit);
    await tester.tap(find.text('تفاصيل عرضك'));
    await _frames(tester);
    await tester.tap(find.byKey(const ValueKey<String>('myQuoteWithdraw')));
    await _frames(tester);
    expect(cubit.withdrawn, isEmpty, reason: 'CONTROL: nothing before the confirmation');
    await tester.tap(find.descendant(of: find.byType(AlertDialog), matching: find.widgetWithText(TextButton, 'سحب العرض')));
    await _frames(tester);
    expect(cubit.withdrawn.single.projectApiId, '01a0c1d2-0000-7000-8000-00000000f001');
    expect(find.text('سحبت هذا العرض'), findsOneWidget, reason: 'the quote\'s page read it again');
    expect(find.byKey(const ValueKey<String>('myQuoteWithdraw')), findsNothing);
    await tester.tap(find.widgetWithIcon(IconButton, Icons.arrow_back));
    await _frames(tester);
    expect(find.byType(MyQuotePage), findsNothing);
    expect(find.descendant(of: find.byKey(_bar), matching: find.text('سحبت هذا العرض')), findsOneWidget,
        reason: 'shown again, the project page read the quote again');
    await tester.pump(const Duration(seconds: 5)); // the «تم سحب عرضك» toast's timer
  });

  testWidgets('A HIRED QUOTE: the bar says «تم قبول عرضك» and still opens it; its page has no edit and no withdrawal (locked)',
      (WidgetTester tester) async {
    isGuestUser = false;
    await _pump(tester, _row(), cubit: _Cubit(contractor: true, mine: _quote('approved')));
    expect(find.descendant(of: find.byKey(_bar), matching: find.text('تم قبول عرضك')), findsOneWidget);
    await tester.tap(find.text('تفاصيل عرضك'));
    await _frames(tester);
    expect(find.byType(MyQuotePage), findsOneWidget);
    expect(find.text('تم قبول عرضك'), findsWidgets);
    expect(find.byKey(const ValueKey<String>('myQuoteBar')), findsNothing);
    expect(find.text('تعديل عرضك'), findsNothing);
    expect(find.byKey(const ValueKey<String>('myQuoteWithdraw')), findsNothing);
  });

  testWidgets('A CLOSED PROJECT with no quote: the bar says it takes none, with no button; a guest gets no bar',
      (WidgetTester tester) async {
    isGuestUser = false;
    await _pump(tester, _row(<String, dynamic>{'status': 'closed', 'isOpen': false}), cubit: _Cubit(contractor: true));
    expect(find.descendant(of: find.byKey(_bar), matching: find.text('لم يعد هذا الطلب يستقبل عروضًا')), findsOneWidget);
    expect(find.text('لم يعد هذا الطلب يستقبل عروضًا'), findsOneWidget, reason: 'once: in the bar, not again at the end');
    expect(find.text('تقديم عرض سعر'), findsNothing);
    expect(find.descendant(of: find.byKey(_bar), matching: find.byType(ElevatedButton)), findsNothing);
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
