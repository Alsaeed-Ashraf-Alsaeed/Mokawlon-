// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// pwR5-L8 (the block review's N-1; offrw's R11): a path «حسابي ← الإعدادات ← الحسابات المحظورة» never begins a line with an arrow, and never cuts a word. The two
// constants that hold a path (`kBlockedListPath`, `kMyWorkPath`) joined their three labels with «←» between plain spaces, so in a narrow box or at a large
// text size a line could end in «… الإعدادات ←» or begin with «← الحسابات المحظورة», which reads as a path cut in two. The space BEFORE each arrow is now
// U+00A0 NO-BREAK SPACE and the one after it stays plain (the lead's call, pwR5-L8): the arrow stays with the label it follows, so a line may END with the
// arrow (it points on to the next line) and never BEGINS with one. Both sides glued (the first build) made «حسابي ← الإعدادات ← الحسابات» one piece, 349 wide
// at text ×2.0 in the phone's face, which the block confirmation's box (315 on a 411 dp phone, 264 on a 360 dp one) cut mid-word («الحسابا» / «ت المحظورة»).
//
// WHAT IT HOLDS:
//  1. THE TEXT: each arrow of each constant has U+00A0 before it and a plain space after it (the character, not only the layout).
//  2. THE LAYOUT: the two constants and the four sentences that carry one (the apply sheet's line, the invite sheet's line, the block confirmation's
//     sentence and the idea gallery's empty state, the last two read from the widgets that draw them) are laid out with a `TextPainter` (right to left)
//     at every width from 120 to 411 logical pixels, in two faces, at text ×1.0 and ×2.0; no line begins with «←» once the edge spaces (plain,
//     no-break, word joiner, direction marks) are trimmed, in any box that can hold the widest piece with no break opportunity in it (see THE LIMIT).
//     The control arm lays out the old plain-space path and finds a line that begins with the arrow.
//  3. THE RENDER: the block confirmation and the gallery's empty state, as a contractor sees them, at 411 and 360 wide, text ×1.0 and ×2.0, with no
//     overflow, no missed tap, a box that holds every piece (so no word is cut), and no drawn line that begins with the arrow. With `R5L8_PNG_DIR` set, each frame is
//     written there as a PNG, and one line of facts per frame (its box, its widest piece, its lines) to `lines.txt` (no golden is compared).
//
// THE LIMIT, measured: the glue adds only the arrow to the label before it («الإعدادات ←»), so the widest piece with no break opportunity stays a word and
// an arrow, and every box in the render holds it at ×1.0 and ×2.0. In a box narrower than a piece the engine breaks it at a character, wherever the line is
// full (no text can stop that); the sweep names those widths apart, and the render refuses a frame whose box is narrower than its widest piece.
// Every word expected is written out here, never read from the code, except the two sentences that no constant holds.
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart' show ByteData, FontLoader;
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:real_state/data/api/blocked_remote.dart';
import 'package:real_state/data/api/content_ref.dart';
import 'package:real_state/data/api/ideas_reads.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/content_report_model.dart';
import 'package:real_state/logic/moderation/blocked_users.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart' show isGuestUser, userPhone;
import 'package:real_state/ui/pages/idea_gallery_page.dart';
import 'package:real_state/ui/pages/profile_page.dart'
    show kBlockedListPath, kMyWorkPath;
import 'package:real_state/ui/widgets/moderation/moderation_menu.dart';
import 'package:real_state/ui/widgets/quotes/offer_door_run.dart';
import 'package:real_state/ui/widgets/request/invite_to_bid_sheet.dart';
import 'package:shared_preferences/shared_preferences.dart';

// Declared in backend/etl/fixtures/known-numbers.txt.
const String _me = '+966552160053';
const String _mine = '01a0c1d2-0000-7000-8000-0000000000c9';
const String _poster = '01a0c1d2-0000-7000-8000-0000000000a1';

/// The owner's two paths, written out: every arrow between two U+00A0, the spaces inside a label plain.
const String _blockedPath = 'حسابي\u00A0← الإعدادات\u00A0← الحسابات المحظورة';
const String _workPath =
    'حسابي\u00A0← ملفي الشخصي\u00A0← أعمالي و مشاريعي السابقة';

/// The old shape (plain spaces), the wrong pick the sweep is written against.
const String _oldBlockedPath = 'حسابي ← الإعدادات ← الحسابات المحظورة';
const String _oldWorkPath = 'حسابي ← ملفي الشخصي ← أعمالي و مشاريعي السابقة';

/// The face that is in the repo (the sweep must not depend on a font a machine may lack); `null` is the test font.
const String _repoFace = 'PathFace';

/// What is trimmed from a line's edges before it is asked whether it begins or ends with the arrow: the plain space, the no-break space, a word joiner,
/// a thin no-break space, the direction marks, and the line's own ends.
const String _edge = ' \t\r\n\u00A0\u2060\u202F\u200E\u200F\u061C';

String _trimEdges(String line) {
  int a = 0, b = line.length;
  while (a < b && _edge.contains(line[a])) {
    a++;
  }
  while (b > a && _edge.contains(line[b - 1])) {
    b--;
  }
  return line.substring(a, b);
}

/// The lines of [text] as a paragraph laid them out: each one's text, in order, from the paragraph's own `getLineBoundary`.
List<String> _linesFrom(
    String text, TextRange Function(TextPosition) boundary) {
  final List<String> lines = <String>[];
  int offset = 0, lastStart = -1;
  while (offset < text.length) {
    final TextRange r = boundary(TextPosition(offset: offset));
    if (r.start != lastStart && r.end > r.start) {
      lines.add(text.substring(r.start, r.end));
      lastStart = r.start;
    }
    offset = r.end > offset ? r.end : offset + 1;
  }
  return lines;
}

bool _edgeArrow(String line) {
  final String t = _trimEdges(line);
  return t.startsWith('←');
}

/// The width of the widest piece of [text] that has no break opportunity in it: the stretch between two plain spaces. Every no-break space joins a hop of
/// the path into one such piece («حسابي ← الإعدادات ← الحسابات»), and a box narrower than that piece cannot hold it on one line: the engine then breaks it
/// at a character, wherever the line is full, which can be beside an arrow. That is the engine's emergency break, not a break opportunity the text offers.
double _widestPiece(String text,
    {required TextStyle? style, required TextScaler scaler}) {
  double widest = 0;
  for (final String piece in text.split(' ')) {
    final TextPainter p = TextPainter(
        text: TextSpan(text: piece, style: style),
        textDirection: TextDirection.rtl,
        textScaler: scaler)
      ..layout();
    if (p.width > widest) widest = p.width;
    p.dispose();
  }
  return widest;
}

/// One line of [text] that begins with «←» at [width].
typedef _Broken = ({int width, bool ends, String line});

/// Every width from 120 to 411 logical pixels (steps of 1) at which a line of [text] begins with «←» (a line that ends with it is allowed: it points on).
List<_Broken> _brokenAtArrow(String text,
    {required String? face, required double scale}) {
  final List<_Broken> bad = <_Broken>[];
  for (int w = 120; w <= 411; w++) {
    final TextPainter p = TextPainter(
      text: TextSpan(
          text: text, style: TextStyle(fontSize: 14, fontFamily: face)),
      textDirection: TextDirection.rtl,
      textScaler: TextScaler.linear(scale),
    )..layout(maxWidth: w.toDouble());
    final List<String> lines = _linesFrom(text, p.getLineBoundary);
    // The lines were read: as many as the paragraph has, and together the whole text (a read that found no line would pass for ever).
    expect(lines.length, p.computeLineMetrics().length,
        reason: 'width $w, ×$scale: the lines read are the lines laid out');
    expect(lines.join(), text,
        reason: 'width $w, ×$scale: the lines read are the whole text');
    for (final String line in lines) {
      final String t = _trimEdges(line);
      if (t.startsWith('←')) bad.add((width: w, ends: false, line: line));
    }
    p.dispose();
  }
  return bad;
}

/// What the sweep finds for [text], over both faces and both text sizes, in two lists: the lines that break beside an arrow in a box WIDE ENOUGH for the
/// widest unbreakable piece (`stranded`: the glue failed, or was never there), and those in a box narrower than it (`emergency`: the engine's own break).
({List<String> stranded, List<String> emergency}) _sweep(String text) {
  final List<String> stranded = <String>[], emergency = <String>[];
  for (final String? face in <String?>[null, _repoFace]) {
    for (final double scale in <double>[1.0, 2.0]) {
      final double widest = _widestPiece(text,
          style: TextStyle(fontSize: 14, fontFamily: face),
          scaler: TextScaler.linear(scale));
      for (final _Broken b in _brokenAtArrow(text, face: face, scale: scale)) {
        final String said =
            '${face ?? 'test font'}, ×$scale, width ${b.width} (widest piece ${widest.toStringAsFixed(1)}): a line ${b.ends ? 'ENDS' : 'BEGINS'} '
            'with the arrow: «${b.line.replaceAll('\u00A0', '<NBSP>')}»';
        (b.width >= widest ? stranded : emergency).add(said);
      }
    }
  }
  return (stranded: stranded, emergency: emergency);
}

/// Fails, naming the first widths, if a line of [text] begins with the arrow in any box that can hold its widest unbreakable piece.
void _noneStranded(String text) {
  final List<String> stranded = _sweep(text).stranded;
  expect(stranded.length, 0,
      reason:
          '${stranded.length} lines break beside an arrow; the first: ${stranded.take(4).join(' | ')}');
}

class _Server implements BlockedRemote {
  @override
  Future<List<BlockedAccount>> fetchBlocked(String ownerPhone) async =>
      const <BlockedAccount>[];

  @override
  Future<void> block(
      {required String ownerPhone, required String blockedId}) async {}

  @override
  Future<void> unblock(
      {required String ownerPhone, required String blockedId}) async {}

  @override
  Future<String> blockByContent(ContentRef content) async => _poster;
}

/// C7 with no photograph at all, so the page draws its empty state.
class _Nothing implements IdeasReads {
  @override
  Future<IdeasPage> paginateIdeas(
          {bool? reset, String? trade, String? city, int? limit}) async =>
      IdeasPage.end;
}

UserModel _contractor() => UserModel(
      name: 'مقاول',
      location: 'الرياض',
      date: '2026-08-20 10:00:00.000',
      serial: '',
      services: <dynamic>[],
      comments: <dynamic>[],
      phone: _me,
      stars: '0',
      wasCustomer: false,
      jobsDone: <dynamic>[],
      assessments: <dynamic>[],
      imageUrl: '',
      hourlyRate: '',
      goods: <dynamic>[],
      projects: <dynamic>[],
      apiId: _mine,
    );

/// The face a phone draws Arabic in, when this machine has it; else the repo's (a layout preview, not an on-device check).
File _phoneFace() {
  final String home = Platform.environment['HOME'] ?? '';
  final File noto = File(
      '$home/Library/Android/sdk/platforms/android-29/data/fonts/NotoNaskhArabicUI-Regular.ttf');
  return noto.existsSync() ? noto : File('assets/fonts/font.ttf');
}

Future<void> _load(String family, File file) async => (FontLoader(family)
      ..addFont(
          Future<ByteData>.value(ByteData.sublistView(file.readAsBytesSync()))))
    .load();

void main() {
  late bool wasGuest;
  late String? wasPhone;

  setUpAll(() async {
    await _load(_repoFace, File('assets/fonts/font.ttf'));
    await _load('Roboto', _phoneFace());
    final String? flutterRoot = Platform.environment['FLUTTER_ROOT'];
    final File icons = File(
        '${flutterRoot ?? ''}/bin/cache/artifacts/material_fonts/MaterialIcons-Regular.otf');
    if (icons.existsSync()) await _load('MaterialIcons', icons);
    // The Arabic face has no «←»; a phone draws it from Android's symbols face, so the frame borrows that one for the glyph (else it is a box).
    final File symbols = File(
        '${Platform.environment['HOME'] ?? ''}/Library/Android/sdk/platforms/android-29/data/fonts/NotoSansSymbols-Regular-Subsetted.ttf');
    if (symbols.existsSync()) await _load('ArrowFace', symbols);
  });

  setUp(() async {
    SharedPreferences.setMockInitialValues(<String, Object>{});
    WidgetController.hitTestWarningShouldBeFatal = true;
    wasGuest = isGuestUser;
    wasPhone = userPhone;
    isGuestUser = false;
    userPhone = _me;
    BlockedUsers.instance.remoteForTesting = _Server();
    BlockedUsers.instance.clearInMemory();
    await BlockedUsers.instance.load(owner: _me);
  });
  tearDown(() {
    WidgetController.hitTestWarningShouldBeFatal = false;
    BlockedUsers.instance.remoteForTesting = null;
    BlockedUsers.instance.clearInMemory();
    userPhone = wasPhone;
    isGuestUser = wasGuest;
  });

  group(
      'THE TEXT: every arrow of both paths has a no-break space before it and a plain space after it',
      () {
    void joined(String path, {required String label}) {
      final List<int> runes = path.runes.toList();
      final List<int> arrows = <int>[
        for (int i = 0; i < runes.length; i++)
          if (runes[i] == 0x2190) i
      ];
      expect(arrows.length, 2, reason: '$label has two hops, so two arrows');
      for (final int i in arrows) {
        expect(runes[i - 1], 0x00A0,
            reason:
                '$label: the character before the arrow at $i is U+00A0, not a plain space');
        expect(runes[i + 1], 0x0020,
            reason:
                '$label: the character after the arrow at $i is a plain space, so a line may break after the arrow and the hop is not one piece');
      }
      expect(runes, isNot(contains(0x2060)),
          reason:
              '$label holds no word joiner: it would leave the break after a plain space');
      expect(path.contains(' ←'), isFalse,
          reason: '$label: no plain space before an arrow');
    }

    test(
        'kBlockedListPath is «حسابي ← الإعدادات ← الحسابات المحظورة» with U+00A0 before each arrow',
        () {
      expect(kBlockedListPath, _blockedPath);
      joined(kBlockedListPath, label: 'kBlockedListPath');
    });

    test(
        'kMyWorkPath is «حسابي ← ملفي الشخصي ← أعمالي و مشاريعي السابقة» with U+00A0 before each arrow',
        () {
      expect(kMyWorkPath, _workPath);
      joined(kMyWorkPath, label: 'kMyWorkPath');
    });

    test(
        'the two sentences a constant builds say the same path (the apply sheet\'s and the invite sheet\'s)',
        () {
      expect(kApplyBlockedListLine, 'يمكنك إلغاء الحظر من: $_blockedPath.');
      expect(kInviteBlockedListLine, 'ألغِ الحظر أولًا من: $_blockedPath');
    });

    test(
        'THE CONTROL: the old plain-space shape fails the same pin (the pin is live)',
        () {
      expect(() => joined(_oldBlockedPath, label: 'old'),
          throwsA(isA<TestFailure>()));
      expect(() => joined(_oldWorkPath, label: 'old'),
          throwsA(isA<TestFailure>()));
    });
  });

  group(
      'THE LAYOUT: no line begins with «←», at every width from 120 to 411, in two faces, at text ×1.0 and ×2.0',
      () {
    test(
        'THE CONTROL: the old plain-space paths DO begin a line with an arrow, in boxes that hold every piece, and the glued ones do not (the sweep reads real lines)',
        () {
      for (final (String old, String now) in <(String, String)>[
        (_oldBlockedPath, _blockedPath),
        (_oldWorkPath, _workPath)
      ]) {
        final List<String> broken = _sweep(old).stranded;
        expect(broken.where((String b) => b.contains('BEGINS')), isNotEmpty,
            reason:
                'the old shape began a line with the arrow somewhere in the sweep, or the sweep sees nothing');
        _noneStranded(now);
      }
    });

    test(
        'THE LIMIT, measured: the glue adds only an arrow to a piece, so the widest piece stays short; gluing both sides would make one long piece (cut mid-word at ×2.0)',
        () {
      // Holds the sweep honest: the pieces are the ones the text really has, so «wide enough» is not a number picked to make the sweep pass.
      final double widest = _widestPiece(kBlockedListPath,
          style: const TextStyle(fontSize: 14, fontFamily: _repoFace),
          scaler: TextScaler.noScaling);
      final double plain = _widestPiece(_oldBlockedPath,
          style: const TextStyle(fontSize: 14, fontFamily: _repoFace),
          scaler: TextScaler.noScaling);
      expect(widest, lessThan(plain * 1.5),
          reason:
              'the glue added only the arrow to a piece ($widest vs $plain)');
      final String bothSides = kBlockedListPath.replaceAll('← ', '←\u00A0');
      expect(
          _widestPiece(bothSides,
              style: const TextStyle(fontSize: 14, fontFamily: _repoFace),
              scaler: TextScaler.noScaling),
          greaterThan(plain * 1.5),
          reason:
              'CONTROL: no-break spaces on both sides make one long piece of what were three short ones');
      expect(
          _widestPiece(kBlockedListPath,
              style: const TextStyle(fontSize: 14, fontFamily: _repoFace),
              scaler: const TextScaler.linear(2.0)),
          closeTo(widest * 2, 1),
          reason: 'and it scales with the text');
    });

    test('kBlockedListPath alone', () {
      _noneStranded(kBlockedListPath);
    });

    test('kMyWorkPath alone', () {
      _noneStranded(kMyWorkPath);
    });

    test('the apply sheet\'s line, kApplyBlockedListLine (S7)', () {
      _noneStranded(kApplyBlockedListLine);
    });

    test('the invite sheet\'s second sentence, kInviteBlockedListLine (S8)',
        () {
      _noneStranded(kInviteBlockedListLine);
    });
  });

  group(
      'THE RENDER, in the phone\'s face: the block confirmation and the idea gallery\'s empty state, as a contractor sees them',
      () {
    /// One frame, written as a PNG when `R5L8_PNG_DIR` names a folder.
    Future<void> shoot(
        WidgetTester tester, GlobalKey boundary, String name) async {
      final String? dir = Platform.environment['R5L8_PNG_DIR'];
      if (dir == null) return;
      await tester.runAsync(() async {
        final RenderRepaintBoundary b = boundary.currentContext!
            .findRenderObject()! as RenderRepaintBoundary;
        final ui.Image image = await b.toImage(pixelRatio: 2);
        final ByteData? bytes =
            await image.toByteData(format: ui.ImageByteFormat.png);
        Directory(dir).createSync(recursive: true);
        File('$dir/$name').writeAsBytesSync(bytes!.buffer.asUint8List());
      });
    }

    /// What the `Text` that [sentence] finds shows in this frame: its lines as the paragraph laid them out, the width of the box it was given, and the width
    /// of its widest piece with no break opportunity (a box narrower than that breaks the piece at a character: see [_widestPiece]).
    ({List<String> lines, double box, double piece}) drawn(
        WidgetTester tester, Finder sentence) {
      final String text = tester.widget<Text>(sentence).data!;
      final RenderParagraph paragraph = tester.renderObject<RenderParagraph>(
          find.descendant(of: sentence, matching: find.byType(RichText)));
      // A paragraph that is drawn answers where each character sits, not where a line ends: a new line is where a character's box starts lower than the last.
      final List<String> lines = <String>[];
      final StringBuffer line = StringBuffer();
      double? top;
      for (int i = 0; i < text.length; i++) {
        final List<TextBox> boxes = paragraph.getBoxesForSelection(
            TextSelection(baseOffset: i, extentOffset: i + 1));
        if (boxes.isNotEmpty) {
          final double t = boxes.first.top;
          if (top != null && (t - top).abs() > 1) {
            lines.add(line.toString());
            line.clear();
          }
          top = t;
        }
        line.write(text[i]);
      }
      if (line.isNotEmpty) lines.add(line.toString());
      return (
        lines: lines,
        box: paragraph.constraints.maxWidth,
        piece: _widestPiece(text,
            style: (paragraph.text as TextSpan).style,
            scaler: paragraph.textScaler),
      );
    }

    /// What the drawn sentence must be, whole, and the frame it is drawn in: the box holds the widest piece (so the engine never cuts a word), and no drawn
    /// line begins with the arrow.
    Future<void> look(WidgetTester tester, Finder sentence, GlobalKey boundary,
        String name, String expected) async {
      final String said = tester.widget<Text>(sentence).data!;
      final ({List<String> lines, double box, double piece}) d =
          drawn(tester, sentence);
      final String facts =
          '$name: box ${d.box.toStringAsFixed(1)}, widest piece ${d.piece.toStringAsFixed(1)} (${d.box >= d.piece ? 'holds it' : 'too narrow for it'}), '
          '${d.lines.length} lines: ${d.lines.map((String l) => '«${l.replaceAll('\u00A0', '<NBSP>')}»').join(' / ')}';
      printOnFailure(facts);
      final String? dir = Platform.environment['R5L8_PNG_DIR'];
      if (dir != null) {
        Directory(dir).createSync(recursive: true);
        File('$dir/lines.txt')
            .writeAsStringSync('$facts\n', mode: FileMode.append);
      }
      expect(d.lines.length, greaterThan(1),
          reason:
              'CONTROL: the sentence wraps here, so a break could have fallen at an arrow: ${d.lines}');
      expect(d.lines.join(), said);
      expect(d.box, greaterThanOrEqualTo(d.piece),
          reason:
              'the box holds the widest piece, so no word is cut: ${d.lines}');
      expect(d.lines.where(_edgeArrow), isEmpty,
          reason: 'drawn lines, none may begin with the arrow: ${d.lines}');
      await shoot(tester, boundary, '$name.png');
      expect(said, expected);
      // The sentence's own sweep, from the widget that drew it (not retyped).
      _noneStranded(said);
    }

    Widget framed(GlobalKey boundary, double scale, Widget home) =>
        RepaintBoundary(
          key: boundary,
          child: ScreenUtilInit(
            designSize: const Size(400, 800),
            builder: (BuildContext context, Widget? _) => MaterialApp(
              debugShowCheckedModeBanner: false,
              theme: ThemeData(
                  fontFamilyFallback: const <String>['ArrowFace'],
                  colorScheme: ColorScheme.fromSeed(
                      seedColor: const Color.fromRGBO(48, 101, 67, 1.0))),
              builder: (BuildContext context, Widget? child) => MediaQuery(
                data: MediaQuery.of(context)
                    .copyWith(textScaler: TextScaler.linear(scale)),
                child: Directionality(
                    textDirection: TextDirection.rtl, child: child!),
              ),
              home: home,
            ),
          ),
        );

    for (final (String face, double w, double h) in <(String, double, double)>[
      ('411', 411, 891),
      ('360', 360, 800)
    ]) {
      for (final double scale in <double>[1.0, 2.0]) {
        testWidgets(
            'THE BLOCK CONFIRMATION ($face wide, text ×$scale): the path is drawn whole at its arrows, nothing overflows, the buttons are hit',
            (WidgetTester tester) async {
          tester.view.devicePixelRatio = 2.625;
          tester.view.physicalSize = Size(w * 2.625, h * 2.625);
          addTearDown(tester.view.reset);
          final GlobalKey boundary = GlobalKey();
          final UsersCubit users = UsersCubit()
            ..currentUserModel = _contractor();
          addTearDown(users.close);
          await tester.pumpWidget(framed(
            boundary,
            scale,
            BlocProvider<UsersCubit>.value(
              value: users,
              child: Scaffold(
                appBar: AppBar(actions: const <Widget>[
                  ModerationMenu(
                      authorPhone: '',
                      authorId: _poster,
                      authorName: 'مقاول',
                      kind: ReportedContentKind.profile,
                      contentId: '',
                      content: null),
                ]),
              ),
            ),
          ));
          await tester.tap(find.byIcon(Icons.more_vert));
          await tester.pumpAndSettle();
          await tester.tap(find.textContaining('حظر هذا الحساب'));
          await tester.pumpAndSettle();
          expect(tester.takeException(), isNull, reason: 'no overflow stripes');
          final Finder sentence = find.descendant(
              of: find.byType(AlertDialog),
              matching: find.textContaining('يمكنك إلغاء الحظر'));
          expect(sentence, findsOneWidget);
          await look(
              tester,
              sentence,
              boundary,
              'block-dialog-$face-x${scale.toStringAsFixed(1)}',
              'لن تظهر لك إعلاناته أو طلباته أو رسائله بعد الآن. يمكنك إلغاء الحظر في أي وقت من: $_blockedPath.');
          for (final String button in <String>['إلغاء', 'حظر']) {
            final Rect screen = tester.getRect(find.byType(MaterialApp).first);
            final Rect r =
                tester.getRect(find.widgetWithText(TextButton, button));
            expect(screen.contains(r.topLeft) && screen.contains(r.bottomRight),
                isTrue,
                reason: '«$button» is on the screen: $r in $screen');
          }
          await tester.tap(find.widgetWithText(TextButton, 'إلغاء'),
              warnIfMissed: true);
          await tester.pumpAndSettle();
        });

        testWidgets(
            'THE IDEA GALLERY\'S EMPTY STATE for a contractor ($face wide, text ×$scale): the path is drawn whole at its arrows, nothing overflows',
            (WidgetTester tester) async {
          tester.view.devicePixelRatio = 2.625;
          tester.view.physicalSize = Size(w * 2.625, h * 2.625);
          addTearDown(tester.view.reset);
          final GlobalKey boundary = GlobalKey();
          final UsersCubit users = UsersCubit()..ideasReads = _Nothing();
          addTearDown(users.close);
          users.currentUserModel = _contractor();
          await users.paginateIdeas(reset: true);
          await tester.pumpWidget(framed(
              boundary,
              scale,
              BlocProvider<UsersCubit>.value(
                  value: users, child: const IdeaGalleryPage())));
          for (int i = 0; i < 8; i++) {
            await tester.pump(const Duration(milliseconds: 100));
          }
          expect(tester.takeException(), isNull, reason: 'no overflow stripes');
          expect(find.text('لا توجد أعمال منشورة بعد'), findsOneWidget,
              reason: 'CONTROL: the empty state is what is drawn');
          final Finder sentence =
              find.textContaining('أضف صور أعمالك السابقة من');
          expect(sentence, findsOneWidget);
          await look(
              tester,
              sentence,
              boundary,
              'idea-gallery-empty-$face-x${scale.toStringAsFixed(1)}',
              'أضف صور أعمالك السابقة من: $_workPath، لتظهر هنا لكل العملاء.');
        });
      }
    }
  });
}
