// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The project card's photo and start window (the owner, 15 Nov 2026, first-hand: «yes is should» to a real photo of the
// project and «موعد البدء» on the card, then, of three rendered placements, «A»: a small photo beside the description).
// The board card carries the first site photo (`coverPhoto`) and a catalogue choice (`startWindow`); a project's own
// read carries its photos. Each rule with a fixture where the wrong answer exists: the photo is the own read's first
// before the cover; no photo, no picture; «غير محدد» and nothing are no line; the carousel's card drops the photo where
// its room is too small rather than cut it.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/places_api.dart';
import 'package:real_state/data/api/requests_api.dart';
import 'package:real_state/data/api/trades_api.dart';
import 'package:real_state/data/models/asked_service_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser;
import 'package:real_state/ui/widgets/home/remote_image.dart' show RemoteImage;
import 'package:real_state/ui/widgets/project_card.dart';

const String _cover = 'https://files.example/public/cover.webp';
const Key _photo = ValueKey<String>('projectCardPhoto');

AskedService _row([Map<String, dynamic> m = const <String, dynamic>{}]) => AskedService.fromJson(<String, dynamic>{
      'apiId': '01a0c1d2-0000-7000-8000-00000000cb02', 'customerName': '', 'customerImageUrl': '', 'customerPhone': '',
      'serviceDetails': 'ترميم حمامين في شقة مسكونة مع تغيير السباكة', 'location': 'الرياض', 'isOpen': true, 'status': 'open',
      'date': DateTime.now().toUtc().subtract(const Duration(hours: 3)).toIso8601String(),
      'services': <String>['سباك', 'مبلط'], 'posterFirstName': 'سلطان', 'photoCount': 3, ...m,
    });

Future<void> _pump(WidgetTester tester, AskedService row, {bool compact = false, double height = 400, bool overflowOk = false}) async {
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
          child: Scaffold(
            body: compact
                ? SizedBox(
                    height: height,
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
  if (!overflowOk) expect(tester.takeException(), isNull);
}

/// The address the card's photo draws, or null where it draws none.
String? _drawn(WidgetTester tester) {
  final Finder photo = find.byKey(_photo);
  if (photo.evaluate().isEmpty) return null;
  return tester.widget<RemoteImage>(find.descendant(of: photo, matching: find.byType(RemoteImage))).url;
}

void main() {
  late bool wasGuest;
  setUp(() {
    wasGuest = isGuestUser;
    isGuestUser = true;
  });
  tearDown(() => isGuestUser = wasGuest);

  test('THE BOARD MAPPER carries the cover and the start window as strings, and nothing else as either', () {
    final PlaceNames names = PlaceNames.fromJson(const <String, dynamic>{});
    final TradeNames trades = TradeNames.fromJson(const <String, dynamic>{});
    AskedService of(Map<String, dynamic> a) =>
        AskedService.fromJson(requestJsonFromBoard(<String, dynamic>{'id': 'r1', 'status': 'open', ...a}, names, trades));
    final AskedService both = of(<String, dynamic>{'coverPhoto': _cover, 'startWindow': 'خلال أسبوع'});
    expect(<String>[both.coverPhoto, both.startWindow], <String>[_cover, 'خلال أسبوع']);
    for (final Map<String, dynamic> none in <Map<String, dynamic>>[
      <String, dynamic>{},
      <String, dynamic>{'coverPhoto': null, 'startWindow': null},
      <String, dynamic>{'coverPhoto': 7, 'startWindow': <String>['فوراً']},
    ]) {
      expect(<String>[of(none).coverPhoto, of(none).startWindow], <String>['', ''], reason: '$none');
    }
    // A project's own read carries its photos and no cover: the photos stay where they were.
    final AskedService page = of(<String, dynamic>{'sitePhotos': <String>['https://x/a.webp', 'https://x/b.webp']});
    expect(<Object>[page.images, page.coverPhoto], <Object>[<String>['https://x/a.webp', 'https://x/b.webp'], '']);
  });

  test('THE START LINE\'S WORDS: «البدء: …» for a choice; none for «غير محدد» or nothing', () {
    expect(projectCardStart(_row(<String, dynamic>{'startWindow': 'خلال أسبوع'})), 'البدء: خلال أسبوع');
    expect(projectCardStart(_row(<String, dynamic>{'startWindow': 'فوراً'})), 'البدء: فوراً');
    expect(projectCardStart(_row(<String, dynamic>{'startWindow': 'غير محدد'})), isNull);
    expect(projectCardStart(_row()), isNull);
  });

  testWidgets('THE PHOTO beside the description, on the board card and the carousel\'s: the cover; none without one',
      (WidgetTester tester) async {
    for (final bool compact in <bool>[false, true]) {
      await _pump(tester, _row(<String, dynamic>{'coverPhoto': _cover}), compact: compact);
      expect(_drawn(tester), _cover, reason: 'compact=$compact');
      final Rect photo = tester.getRect(find.byKey(_photo));
      final Rect words = tester.getRect(find.textContaining('ترميم حمامين'));
      expect(photo.right, lessThanOrEqualTo(tester.getRect(find.byType(ProjectCard)).right), reason: 'inside, compact=$compact');
      expect(photo.left, greaterThanOrEqualTo(words.right - 0.5), reason: 'at the start of the description\'s row (RTL), compact=$compact');
      expect((photo.top - words.top).abs(), lessThan(1), reason: 'beside the description, compact=$compact');
      expect(photo.height, closeTo((compact ? 52.0 : 64.0).r, 0.5), reason: 'its size, compact=$compact');
      expect(find.text('3 صور'), findsOneWidget, reason: 'the count stays beside one photo, compact=$compact');

      await _pump(tester, _row(), compact: compact);
      expect(_drawn(tester), isNull, reason: 'no cover, no photo, compact=$compact');
    }
  });

  testWidgets('A PROJECT\'S OWN READ shows its own first photo, not a cover beside it', (WidgetTester tester) async {
    await _pump(tester, _row(<String, dynamic>{
      'images': <String>['https://x/first.webp', 'https://x/second.webp'],
      'coverPhoto': _cover,
    }));
    expect(_drawn(tester), 'https://x/first.webp');
  });

  testWidgets('THE CAROUSEL\'S CARD drops the photo where its room is under 40, rather than cut it', (WidgetTester tester) async {
    final AskedService row = _row(<String, dynamic>{'coverPhoto': _cover, 'budgetMin': 20000, 'budgetMax': 40000});
    // Shrink the carousel until the card itself no longer fits: at every height it draws in, the photo is either whole
    // (40 to 52) or absent, and at the least of them, where the description has no room, it is absent.
    double? least;
    bool sawWhole = false;
    for (double height = 320; height >= 150; height -= 2) {
      await _pump(tester, row, compact: true, height: height, overflowOk: true);
      if (tester.takeException() != null) break;
      least = height;
      if (_drawn(tester) != null) {
        sawWhole = true;
        final double side = tester.getRect(find.byKey(_photo)).height;
        expect(side, inInclusiveRange(40.0.r - 0.01, 52.0.r + 0.01), reason: 'a cut photo at $height');
      }
    }
    expect(sawWhole, isTrue, reason: 'CONTROL: the card with room draws the photo');
    await _pump(tester, row, compact: true, height: least!);
    expect(_drawn(tester), isNull, reason: 'at $least, the least the card fits, its description has no room for a photo');
  });

  testWidgets('THE START WINDOW is a line of the counts, on the board card and the carousel\'s; not «غير محدد»',
      (WidgetTester tester) async {
    for (final bool compact in <bool>[false, true]) {
      await _pump(tester, _row(<String, dynamic>{'startWindow': 'خلال أسبوع'}), compact: compact);
      expect(find.text('البدء: خلال أسبوع'), findsOneWidget, reason: 'compact=$compact');
      final Finder counts = find.ancestor(of: find.text('3 صور'), matching: find.byType(Wrap));
      expect(find.descendant(of: counts, matching: find.text('البدء: خلال أسبوع')), findsOneWidget,
          reason: 'in the counts\' line, compact=$compact');
      await _pump(tester, _row(<String, dynamic>{'startWindow': 'غير محدد'}), compact: compact);
      expect(find.textContaining('البدء'), findsNothing, reason: 'compact=$compact');
    }
  });
}
