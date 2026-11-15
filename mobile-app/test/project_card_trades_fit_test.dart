// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The owner, 14 Nov 2026, first-hand (to the session `general`): «perojets has overflow», then «in the homw page chech
// 5556». On the home page's «المشاريع المعروضة» a card with the photos, a budget and three trades, two of them long
// («ملاعب رياضية», «تنسيق حدائق و عشب صناعي»), drew «BOTTOM OVERFLOWED BY 21 PIXELS»: the chips took four lines (the
// photos, the two trades, the «+1» on its own, the budget) and pushed the footer out of the carousel's fixed height.
// Held here in the phone's own Arabic font, in the carousel's own frame: the photos and the trades share ONE line that
// never wraps (as many trades as fit, the rest counted), the budget takes the next, and nothing overflows.
// Design B (the owner, 15 Nov 2026: «B is good but add also the avatar of the publisher»): the budget left the chips for
// the price box at the card's top end, and the photos for the counts line under the trades; the trades keep their ONE
// line, now beside nothing, and the carousel's card is 270.w wide.
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart' show RenderParagraph;
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser;
import 'package:real_state/ui/widgets/home/asked_services_carousel.dart';
import 'package:real_state/ui/widgets/project_card.dart';
import 'package:real_state/ui/widgets/request/trade_picker.dart';

const List<String> _ownersTrades = <String>['ملاعب رياضية', 'تنسيق حدائق و عشب صناعي', 'مقاول عام'];
const String _details = 'نحتاج تجهيز ملعب صغير مع تنسيق الحديقة حوله وتركيب عشب صناعي وإنارة للملعب وسور حديدي حول الحديقة كلها';

/// The owner's card as the API's board row carries it: one photo, a budget, two applicants, three trades.
AskedService _row({List<String> services = _ownersTrades, bool budget = true, int photos = 1}) =>
    AskedService.fromJson(<String, dynamic>{
      'apiId': '01a0c1d2-0000-7000-8000-00000000ee01', 'customerName': '', 'customerImageUrl': '', 'customerPhone': '',
      'posterFirstName': 'elsaid', 'serviceDetails': _details,
      'date': '2026-11-02T10:00:00.000Z', 'location': 'الرياض', 'isOpen': true, 'status': 'open',
      'services': services, 'photoCount': photos, 'applicationsCount': 2,
      if (budget) ...<String, dynamic>{'budgetMin': 160000, 'budgetMax': 225000},
    });

/// The card in the carousel's own frame (asked_services_carousel.dart): its height, horizontal, 270.w wide.
Future<void> _pumpCarousel(WidgetTester tester, AskedService row) async {
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(400, 800),
    builder: (BuildContext context, Widget? _) => MaterialApp(
      home: Directionality(
        textDirection: TextDirection.rtl,
        child: BlocProvider<UsersCubit>(
          create: (_) => UsersCubit(),
          child: Scaffold(
            body: Builder(
              builder: (BuildContext context) => SizedBox(
                height: AskedServicesCarousel.cardHeight(context),
                child: ListView(scrollDirection: Axis.horizontal, children: <Widget>[
                  ProjectCard(askedService: row, onTap: () {}, compact: true, width: 270.w),
                ]),
              ),
            ),
          ),
        ),
      ),
    ),
  ));
  await tester.pump();
}

Rect _rectOf(WidgetTester tester, String text) => tester.getRect(find.text(text));

void main() {
  late bool wasGuest;
  setUpAll(() async {
    // The app's own Arabic font (assets/fonts/font.ttf), as board_api_screens_test.dart loads it: the test font draws
    // every glyph a full square, and a fit measured in it is a fit of that font, not of the phone.
    final ByteData font = ByteData.sublistView(File('assets/fonts/font.ttf').readAsBytesSync());
    for (final String family in <String>['font', 'Roboto']) {
      await (FontLoader(family)..addFont(Future<ByteData>.value(font))).load();
    }
  });
  setUp(() {
    wasGuest = isGuestUser;
    // A guest reads the description, so the card's slack holds text, as on the home page.
    isGuestUser = true;
  });
  tearDown(() => isGuestUser = wasGuest);

  for (final double scale in <double>[1.0, 1.3, 2.0]) {
    for (final double width in <double>[360, 390, 411]) {
      testWidgets('THE OWNER\'S CARD (two long trades, a third, the photos, a budget) fits the home carousel\'s card at '
          '$width wide, text ×$scale: the trades on ONE line, the counts under them, the last line inside, the price whole',
          (WidgetTester tester) async {
        tester.view.physicalSize = Size(width * 3, 2400);
        tester.view.devicePixelRatio = 3;
        addTearDown(tester.view.reset);
        tester.platformDispatcher.textScaleFactorTestValue = scale;
        addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
        await _pumpCarousel(tester, _row());

        expect(tester.takeException(), isNull, reason: 'nothing overflowed at $width, ×$scale');
        final Rect card = tester.getRect(find.byType(ProjectCard));
        // Design E: the last line (counts, age) is inside the card, and the poster is named nowhere on it.
        final Rect line = tester.getRect(find.byKey(const ValueKey<String>('projectCardBottomLine')));
        expect(line.bottom, lessThanOrEqualTo(card.bottom), reason: 'the last line is inside the card at $width, ×$scale');
        expect(find.text('elsaid'), findsNothing, reason: 'no poster name on the card at $width, ×$scale');
        // The description takes the height the rest leaves, never a whole number of lines: it shows whole lines only, never one
        // cut through its middle (as on 5556 once the chips took two lines).
        final RenderParagraph details = tester.renderObject<RenderParagraph>(find.text(_details));
        expect(details.size.height, greaterThanOrEqualTo(details.getMaxIntrinsicHeight(details.size.width) - 1),
            reason: 'no line of the description cut through at $width, ×$scale (a pixel of its foot\'s leading may go)');
        expect(details.maxLines, 2, reason: 'the measured height leaves the fullest card its two lines at $width, ×$scale');

        // Every trade is either drawn or counted: none is dropped without a word.
        final List<String> drawn = _ownersTrades.where((String t) => find.text(t).evaluate().isNotEmpty).toList();
        expect(drawn, isNotEmpty, reason: 'at least the first trade is drawn at $width, ×$scale');
        expect(drawn.first, _ownersTrades.first, reason: 'in their order');
        final int counted = _ownersTrades.length - drawn.length;
        if (counted > 0) {
          expect(find.text('+$counted'), findsOneWidget, reason: 'the rest counted at $width, ×$scale ($drawn)');
        } else {
          expect(find.textContaining('+'), findsNothing, reason: 'nothing counted when all are drawn');
        }

        // ONE line for the trades; the counts (the offers, the photos) on the next.
        final Rect first = _rectOf(tester, _ownersTrades.first);
        for (final String trade in drawn) {
          expect((_rectOf(tester, trade).center.dy - first.center.dy).abs(), lessThan(1),
              reason: '«$trade» on the trades\' line at $width, ×$scale');
        }
        if (counted > 0) {
          expect((_rectOf(tester, '+$counted').center.dy - first.center.dy).abs(), lessThan(1),
              reason: 'the count on the trades\' line at $width, ×$scale');
        }
        final Rect photos = _rectOf(tester, 'صورة واحدة');
        expect(photos.top, greaterThan(first.bottom), reason: 'the counts under the trades at $width, ×$scale');
        expect(find.text('عرضان'), findsOneWidget, reason: 'two offers, in their Arabic form, at $width, ×$scale');
        // The price box (owner, 15 Nov 2026: «add from to»): «من 160,000» over «إلى 225,000 ريال», each figure whole.
        for (final String amount in <String>['160,000', '225,000']) {
          expect(tester.renderObject<RenderParagraph>(find.text(amount)).didExceedMaxLines, isFalse,
              reason: '$amount is drawn whole at $width, ×$scale');
        }
        expect(_rectOf(tester, '225,000').top, greaterThan(_rectOf(tester, '160,000').top), reason: 'من over إلى');
      });
    }
  }

  // The fullest card the carousel's height was measured for (asked_services_carousel.dart): the widest value each field
  // takes. Urgent, the longest type that wraps, a long district, a budget of 100,000,000 to 100,000,000, three long
  // trades, 12 offers, six photos, the stale line, a long first name: it keeps its two description lines and overflows
  // nothing, from the smallest width to the largest text.
  for (final double scale in <double>[1.0, 1.3, 1.5, 2.0]) {
    for (final double width in <double>[320, 360, 411]) {
      testWidgets('THE FULLEST CARD fits the carousel at $width wide, text ×$scale, its description two whole lines', (WidgetTester tester) async {
        tester.view.physicalSize = Size(width * 3, 2340);
        tester.view.devicePixelRatio = 3;
        addTearDown(tester.view.reset);
        tester.platformDispatcher.textScaleFactorTestValue = scale;
        addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
        final AskedService fullest = AskedService.fromJson(<String, dynamic>{
          ..._row().toJson(),
          'projectType': 'extension', 'contractScope': 'maintenanceContract', 'location': 'المنطقة الشرقية',
          // The widest price box: two lines, «من 90,000,000» over «إلى 100,000,000 ريال».
          'districtName': 'حي الأمير عبدالعزيز بن مساعد', 'budgetMin': 90000000, 'budgetMax': 100000000, 'isUrgent': true,
          'date': DateTime.now().toUtc().subtract(const Duration(days: 400)).toIso8601String(),
          'applicationsCount': 12, 'views': 1234, 'photoCount': 6, 'posterFirstName': 'عبدالرحمنالطويلالاسم',
          // The photo beside the description and the longest start window (owner's «A», 15 Nov 2026).
          'coverPhoto': 'https://files.example/public/cover.webp', 'startWindow': 'خلال ٣ أشهر',
        });
        expect(fullest.districtName, isNotEmpty, reason: 'CONTROL: the district reaches the card');
        await _pumpCarousel(tester, fullest);
        expect(tester.takeException(), isNull, reason: 'nothing overflowed at $width, ×$scale');
        expect(find.text('طلب قديم'), findsOneWidget, reason: 'CONTROL: the stale line is drawn');
        expect(find.text('البدء: خلال ٣ أشهر'), findsOneWidget, reason: 'CONTROL: the start window is drawn');
        expect(find.text('إلى'), findsOneWidget, reason: 'CONTROL: the price box has its two lines');
        final RenderParagraph details = tester.renderObject<RenderParagraph>(find.text(_details));
        expect(details.maxLines, 2, reason: 'two description lines at $width, ×$scale');
        expect(tester.getRect(find.byKey(const ValueKey<String>('projectCardAge'))).bottom,
            lessThanOrEqualTo(tester.getRect(find.byType(ProjectCard)).bottom), reason: 'the age, in the last line, inside at $width, ×$scale');
      });
    }
  }

  testWidgets('TWO SHORT TRADES are both drawn on their line, with nothing counted', (WidgetTester tester) async {
    tester.view.physicalSize = const Size(411 * 3, 2400);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    await _pumpCarousel(tester, _row(services: <String>['سباكة', 'كهرباء']));
    expect(tester.takeException(), isNull);
    expect(find.text('سباكة'), findsOneWidget);
    expect(find.text('كهرباء'), findsOneWidget);
    expect(find.textContaining('+'), findsNothing);
    expect((_rectOf(tester, 'كهرباء').center.dy - _rectOf(tester, 'سباكة').center.dy).abs(), lessThan(1));
  });

  testWidgets('THE COUNT IS PART OF THE MEASURE: a first trade that fits its line alone but not beside its «+1» is '
      'shortened, its count kept, and the line is never overrun', (WidgetTester tester) async {
    tester.view.physicalSize = const Size(411 * 3, 2400);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    const String long = 'تنسيق حدائق و عشب صناعي';
    Future<void> pumpChips(List<String> services, {double? width}) async {
      final Widget chips = TradeChips(services: services, compact: true, max: 2, oneLine: true);
      await tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(400, 800),
        builder: (BuildContext context, Widget? _) => MaterialApp(
          home: Directionality(
            textDirection: TextDirection.rtl,
            child: Scaffold(
              body: Align(
                alignment: Alignment.topRight,
                child: width == null ? UnconstrainedBox(child: chips) : SizedBox(width: width, child: chips),
              ),
            ),
          ),
        ),
      ));
      await tester.pump();
    }

    await pumpChips(<String>[long]);
    final double alone = tester.getSize(find.byType(TradeChips)).width;
    expect(tester.renderObject<RenderParagraph>(find.text(long)).didExceedMaxLines, isFalse,
        reason: 'CONTROL: alone, the first trade is drawn whole');
    // Room for the first trade alone and two pixels more: not for its «+1» beside it.
    await pumpChips(<String>[long, 'مقاول عام'], width: alone + 2);
    expect(tester.takeException(), isNull, reason: 'the count does not push the line past its room');
    expect(find.text('+1'), findsOneWidget, reason: 'the second trade still counted');
    expect(tester.renderObject<RenderParagraph>(find.text(long)).didExceedMaxLines, isTrue,
        reason: 'the first trade shortened to leave its count room');
  });

  testWidgets('THE BOARD\'S CARD (not the carousel\'s) still draws three trades in its wrap', (WidgetTester tester) async {
    tester.view.physicalSize = const Size(411 * 3, 2400);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(ScreenUtilInit(
      designSize: const Size(400, 800),
      builder: (BuildContext context, Widget? _) => MaterialApp(
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: BlocProvider<UsersCubit>(
            create: (_) => UsersCubit(),
            child: Scaffold(body: ListView(children: <Widget>[ProjectCard(askedService: _row(), onTap: () {})])),
          ),
        ),
      ),
    ));
    await tester.pump();
    expect(tester.takeException(), isNull);
    for (final String trade in _ownersTrades) {
      expect(find.text(trade), findsOneWidget, reason: '«$trade» on the board\'s card');
    }
    expect(find.textContaining('+'), findsNothing);
  });
}
