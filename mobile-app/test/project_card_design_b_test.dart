// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The project card, design B (the owner, 15 Nov 2026, first-hand: «projects cards in the home page or in all projects
// page … way better modern look and the price more highlighted, add more details», then, of six rendered designs, «B is
// good but add also the avatar of the publisher»). Every rule the card draws by, each with a fixture where the wrong
// answer exists: the title is the job, not the person; the place line names the contract, the city and the district; the
// price box's figure is the largest text on the card and says which bound it is; the offers are counted in Arabic forms
// and a contractor is invited where there are none; «مفتوح» is no badge on the board; the poster's picture, else the
// first letter of the name.
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart' show RenderParagraph;
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/requests_api.dart';
import 'package:real_state/data/api/requests_owner.dart';
import 'package:real_state/data/api/trades_api.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser;
import 'package:real_state/ui/widgets/home/remote_image.dart' show RemoteAvatar;
import 'package:real_state/ui/widgets/project_card.dart';
import 'package:real_state/ui/widgets/request/save_request_button.dart';

const String _phone = '+966500000001';

AskedService _row([Map<String, dynamic> m = const <String, dynamic>{}]) => AskedService.fromJson(<String, dynamic>{
      'apiId': '01a0c1d2-0000-7000-8000-00000000cb01', 'customerName': '', 'customerImageUrl': '', 'customerPhone': '',
      'serviceDetails': 'ترميم حمامين في شقة مسكونة مع تغيير السباكة', 'location': 'الرياض', 'isOpen': true, 'status': 'open',
      'date': DateTime.now().toUtc().subtract(const Duration(hours: 3)).toIso8601String(),
      'services': <String>['سباك', 'مبلط'], 'posterFirstName': 'سلطان', ...m,
    });

class _Me extends UsersCubit {
  _Me(UserModel me) {
    currentUserModel = me;
  }
}

Future<void> _pump(WidgetTester tester, AskedService row, {bool compact = false, UserModel? me}) async {
  tester.view.physicalSize = const Size(411 * 3, 2400);
  tester.view.devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: BlocProvider<UsersCubit>(
          create: (_) => me == null ? UsersCubit() : _Me(me),
          child: Scaffold(
            body: compact
                ? SizedBox(
                    height: 400,
                    child: ListView(scrollDirection: Axis.horizontal, children: <Widget>[
                      ProjectCard(askedService: row, onTap: () {}, compact: true, width: 270.w),
                    ]),
                  )
                : ListView(children: <Widget>[ProjectCard(askedService: row, onTap: () {})]),
          ),
        ),
      ),
    ),
  ));
  await tester.pump();
  expect(tester.takeException(), isNull);
}

void main() {
  late bool wasGuest;
  setUp(() {
    wasGuest = isGuestUser;
    isGuestUser = true;
  });
  tearDown(() => isGuestUser = wasGuest);

  group('the words', () {
    test('THE TITLE is the type\'s own name; else the trades; else «طلب مشروع» — never the poster', () {
      expect(projectCardTitle(_row(<String, dynamic>{'projectType': 'bathroom'})), 'تجديد حمامات');
      expect(projectCardTitle(_row(<String, dynamic>{'projectType': 'noSuchType'})), 'سباك · مبلط', reason: 'a type this build does not know');
      expect(projectCardTitle(_row(<String, dynamic>{'services': <String>[]})), 'طلب مشروع');
      expect(projectCardTitle(_row(<String, dynamic>{'customerName': 'سعود', 'projectType': 'bathroom'})), 'تجديد حمامات',
          reason: 'the queue\'s row names the customer, and the title is still the job');
    });

    test('THE PLACE LINE: the scope it names (only a known one), the city, the district', () {
      expect(projectCardPlace(_row(<String, dynamic>{'contractScope': 'labourOnly', 'districtName': 'الملقا'})), 'مصنعية فقط · الرياض، الملقا');
      expect(projectCardPlace(_row(<String, dynamic>{'contractScope': 'labourOnly'})), 'مصنعية فقط · الرياض');
      expect(projectCardPlace(_row(<String, dynamic>{'contractScope': 'somethingNew', 'districtName': 'الملقا'})), 'الرياض، الملقا',
          reason: 'an unknown scope is not printed as the widest one');
      expect(projectCardPlace(_row(<String, dynamic>{'location': ''})), 'مدينة غير محددة');
    });

    test('THE PRICE: «من» and «إلى» for a range, «حتى» for a most, «من» for a least, one amount for equal bounds; nothing where none was stated', () {
      expect(projectCardPrice(_row(<String, dynamic>{'budgetMin': 20000, 'budgetMax': 40000})),
          <ProjectPriceLine>[(word: 'من', figure: '20,000'), (word: 'إلى', figure: '40,000')]);
      expect(projectCardPrice(_row(<String, dynamic>{'budgetMax': 15000})), <ProjectPriceLine>[(word: 'حتى', figure: '15,000')]);
      expect(projectCardPrice(_row(<String, dynamic>{'budgetMin': 80000})), <ProjectPriceLine>[(word: 'من', figure: '80,000')]);
      expect(projectCardPrice(_row(<String, dynamic>{'budgetMin': 50000, 'budgetMax': 50000})), <ProjectPriceLine>[(word: '', figure: '50,000')],
          reason: 'the same bound twice is one amount');
      expect(projectCardPrice(_row()), isNull);
    });

    test('THE OFFERS in Arabic number forms', () {
      // «100 عرض», not «100 عرضًا»: past a hundred the last two digits decide (arabicCounted, 15 Nov 2026).
      expect(<String>[for (final int n in <int>[1, 2, 3, 10, 11, 100, 105, 150]) offersCountLabel(n)],
          <String>['عرض واحد', 'عرضان', '3 عروض', '10 عروض', '11 عرضًا', '100 عرض', '105 عروض', '150 عرضًا']);
    });

    test('THE MAPPERS carry the district\'s name, from the catalogue, on the board\'s row and on «طلباتي»\'s', () {
      final PlaceNames names = PlaceNames.fromJson(<String, dynamic>{
        'cities': <Map<String, dynamic>>[<String, dynamic>{'id': 1, 'name': 'الرياض', 'regionId': 1}],
        'districts': <Map<String, dynamic>>[<String, dynamic>{'id': 7, 'cityId': 1, 'name': 'الملقا'}],
      });
      final TradeNames trades = TradeNames.fromJson(const <String, dynamic>{});
      final Map<String, dynamic> api = <String, dynamic>{'id': 'r1', 'cityId': 1, 'districtId': 7, 'status': 'open'};
      expect(AskedService.fromJson(requestJsonFromBoard(api, names, trades)).districtName, 'الملقا');
      expect(AskedService.fromJson(requestJsonFromMine(api, names, trades, phone: _phone)).districtName, 'الملقا');
      expect(AskedService.fromJson(requestJsonFromBoard(<String, dynamic>{...api, 'districtId': null}, names, trades)).districtName, '');
      expect(AskedService.fromJson(requestJsonFromBoard(<String, dynamic>{...api, 'districtId': 99}, names, trades)).districtName, '',
          reason: 'a district the catalogue does not know');
    });
  });

  group('the card', () {
    testWidgets('THE PRICE BOX reads «من … / إلى … ريال», at the top end beside the title, its figures under the title\'s size and no taller than the header (owner: «add from to», «reduce it», «the size of the cards is the same»)',
        (WidgetTester tester) async {
      for (final bool compact in <bool>[false, true]) {
        await _pump(tester, _row(<String, dynamic>{'projectType': 'bathroom', 'budgetMin': 20000, 'budgetMax': 40000, 'isUrgent': true}),
            compact: compact);
        final Finder box = find.byKey(const ValueKey<String>('projectCardPrice'));
        String line(int i) => tester
            .renderObjectList<RenderParagraph>(find.descendant(of: find.byKey(ValueKey<String>('projectCardPriceLine$i')), matching: find.byType(RichText)))
            .map((RenderParagraph p) => p.text.toPlainText())
            .join(' ');
        expect(<String>[line(0), line(1)], <String>['من 20,000', 'إلى 40,000 ريال'], reason: 'compact=$compact');
        expect(tester.getRect(find.text('40,000')).top, greaterThan(tester.getRect(find.text('20,000')).top), reason: 'من over إلى');
        final RenderParagraph title = tester.renderObject<RenderParagraph>(find.text('تجديد حمامات'));
        for (final String amount in <String>['20,000', '40,000']) {
          final RenderParagraph p = tester.renderObject<RenderParagraph>(find.text(amount));
          expect(p.text.style!.fontSize, lessThan(title.text.style!.fontSize!), reason: '$amount under the title\'s size, compact=$compact');
          expect(p.text.style!.fontWeight, FontWeight.w800, reason: 'bold, compact=$compact');
        }
        // In the box at the card's top END (the left, in Arabic), beside the title, and no taller than the header beside it.
        final Rect card = tester.getRect(find.byType(ProjectCard));
        final Rect at = tester.getRect(box);
        final Rect heading = tester.getRect(find.text('تجديد حمامات'));
        expect(at.center.dx, lessThan(card.center.dx), reason: 'at the end, compact=$compact');
        expect(at.right, lessThan(heading.left), reason: 'beside the title, compact=$compact');
        expect(at.top, lessThan(heading.bottom), reason: 'at the top, compact=$compact');
        expect(at.bottom, lessThanOrEqualTo(tester.getRect(find.textContaining('الرياض')).bottom + 0.5),
            reason: 'the box ends by the place line: the card grows for nothing, compact=$compact');
      }
    });

    testWidgets('NO BUDGET: a grey «بدون / ميزانية», not a figure', (WidgetTester tester) async {
      await _pump(tester, _row());
      expect(find.text(kNoBudgetTop), findsOneWidget);
      expect(find.text(kNoBudgetBottom), findsOneWidget);
      expect(find.byKey(const ValueKey<String>('projectCardPriceFigure0')), findsNothing);
    });

    testWidgets('THE OFFERS: counted; none on an open board card invites the first; none on the viewer\'s own, or a closed one, says nothing',
        (WidgetTester tester) async {
      await _pump(tester, _row(<String, dynamic>{'applicationsCount': 11}));
      expect(find.text('11 عرضًا'), findsOneWidget);
      expect(find.text(kFirstOfferInvite), findsNothing);
      await _pump(tester, _row());
      expect(find.text(kFirstOfferInvite), findsOneWidget, reason: 'an open board card with no offer');
      await _pump(tester, _row(<String, dynamic>{'status': 'closed', 'isOpen': false}));
      expect(find.text(kFirstOfferInvite), findsNothing, reason: 'a closed project takes no offer');
      await _pump(tester, _row(<String, dynamic>{'customerPhone': _phone}));
      expect(find.text(kFirstOfferInvite), findsNothing, reason: 'the customer is not invited to quote on their own project');
    });

    testWidgets('THE BADGE: «عاجل» while open; no «مفتوح» on the board; «مفتوح» on the viewer\'s own list; every other status always',
        (WidgetTester tester) async {
      await _pump(tester, _row(<String, dynamic>{'isUrgent': true}));
      expect(find.text('عاجل'), findsOneWidget);
      expect(find.text('مفتوح'), findsNothing);
      await _pump(tester, _row());
      expect(find.text('عاجل'), findsNothing);
      expect(find.text('مفتوح'), findsNothing, reason: 'every board card is open: the pill said nothing');
      await _pump(tester, _row(<String, dynamic>{'customerPhone': _phone}));
      expect(find.text('مفتوح'), findsOneWidget, reason: 'on «طلباتي», open is news beside pending and rejected');
      await _pump(tester, _row(<String, dynamic>{'isUrgent': true, 'status': 'closed', 'isOpen': false}));
      expect(find.text('عاجل'), findsNothing, reason: 'a closed urgent job is finished business');
      expect(find.text('مغلق'), findsOneWidget);
      await _pump(tester, _row(<String, dynamic>{'customerPhone': _phone, 'status': 'pending', 'isOpen': false}));
      expect(find.text(AskedServiceStatus.pending.label), findsOneWidget);
    });

    testWidgets('THE LAST LINE (design E, owner 15 Nov: «remove the publisher avatar», «the time … to the left below beside the number '
        'of images and the number of applications», then «E»): one grey strip, the counts at its start, the age and the save at its '
        'end; no poster picture or name on the card, the viewer\'s own included', (WidgetTester tester) async {
      isGuestUser = false;
      final UserModel me = UserModel.fromJson(<String, dynamic>{'apiId': 'u1', 'name': 'مها العتيبي', 'phone': _phone, 'imageUrl': 'https://files.mokawlon.com/public/images/me.webp'});
      for (final (String what, AskedService row, bool compact) in <(String, AskedService, bool)>[
        ('a board card with a picture', _row(<String, dynamic>{'customerImageUrl': 'https://files.mokawlon.com/public/images/p.webp', 'applicationsCount': 4, 'photoCount': 3}), false),
        ('the carousel\'s card', _row(<String, dynamic>{'applicationsCount': 4, 'photoCount': 3}), true),
        ('the viewer\'s own row', _row(<String, dynamic>{'customerPhone': _phone, 'posterFirstName': '', 'applicationsCount': 4, 'photoCount': 3}), false),
      ]) {
        await _pump(tester, row, compact: compact, me: me);
        expect(find.byType(RemoteAvatar), findsNothing, reason: '$what: no poster picture');
        expect(find.text('سلطان'), findsNothing, reason: '$what: no poster name');
        expect(find.text('مها'), findsNothing, reason: '$what: not the viewer\'s own name either');
        final Finder strip = find.byKey(const ValueKey<String>('projectCardBottomLine'));
        // The grey of the design the owner picked (E, rendered at 0xFFF3F5F4), held here as a literal, not read from the code.
        expect((tester.widget<Container>(strip).decoration! as BoxDecoration).color, const Color(0xFFF3F5F4), reason: '$what: the grey strip');
        final Rect line = tester.getRect(strip);
        final Rect age = tester.getRect(find.byKey(const ValueKey<String>('projectCardAge')));
        final Rect offers = tester.getRect(find.text('4 عروض'));
        for (final Rect r in <Rect>[age, offers, tester.getRect(find.text('3 صور'))]) {
          expect(line.contains(r.center), isTrue, reason: '$what: in the strip');
        }
        expect(age.right, lessThan(offers.left), reason: '$what: the age at the end (left), the counts at the start');
        expect(line.bottom, greaterThan(tester.getRect(find.text('سباك')).bottom), reason: '$what: the strip is the last line');
        if (compact) {
          expect(find.byType(SaveRequestButton), findsNothing, reason: '$what: no save on the narrow card');
        } else {
          final Rect save = tester.getRect(find.byType(SaveRequestButton));
          expect(line.contains(save.center) && save.right <= age.left + 0.5, isTrue, reason: '$what: the save at the strip\'s far end');
        }
      }
    });

    testWidgets('THE COUNTS: the views and the photos on the board card; the carousel\'s leaves the views; the save button on the board card alone',
        (WidgetTester tester) async {
      final AskedService row = _row(<String, dynamic>{'views': 37, 'photoCount': 3, 'applicationsCount': 4});
      await _pump(tester, row);
      expect(find.text('37'), findsOneWidget);
      expect(find.text('3 صور'), findsOneWidget);
      expect(find.text('4 عروض'), findsOneWidget);
      expect(find.byType(SaveRequestButton), findsOneWidget);
      await _pump(tester, row, compact: true);
      expect(find.text('37'), findsNothing);
      expect(find.text('3 صور'), findsOneWidget);
      expect(find.byType(SaveRequestButton), findsNothing);
    });

    testWidgets('THE DISTRICT AND THE SCOPE are drawn under the title', (WidgetTester tester) async {
      await _pump(tester, _row(<String, dynamic>{'projectType': 'bathroom', 'contractScope': 'supplyAndInstall', 'districtName': 'الملقا'}));
      final Rect title = tester.getRect(find.text('تجديد حمامات'));
      final Rect place = tester.getRect(find.text('توريد وتنفيذ · الرياض، الملقا'));
      expect(place.top, greaterThanOrEqualTo(title.bottom - 0.5));
    });
  });
}
