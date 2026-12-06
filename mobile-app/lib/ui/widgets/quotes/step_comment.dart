// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../styles/app_theme.dart';
import '../../pages/contractor_works_page.dart' show kLoadMore;
import 'person_avatar.dart';

/// The rail of the offer's path, and the stroke of the elbow that leaves it: one colour, so the two read as one line (Design A, the
/// owner's pick of 23 Nov 2026: «I pick design A»).
const Color kPathRail = Color(0xFFC8CDD0);

/// Who wrote the message a step carries, as its bubble draws them (plan §6.9, «who is who»):
///   * the CUSTOMER reading: the contractor's bubble is the contractor's [name] and [imageUrl]; their own is «أنت» and their own photo;
///   * the CONTRACTOR reading: the customer's bubble is the customer's FIRST name (else «العميل») and the photograph the project page
///     shows every reader for her ([imageUrl] is the project's `customerImageUrl`: the owner's decision of 25 Nov 2026, «b real photo»),
///     or the stock picture of a customer where she has none; their own is «أنت» and their own photo.
class PathWriter {
  const PathWriter({required this.name, required this.imageUrl, required this.contractor, this.mine = false});

  /// «أنت», a first name, «العميل», or the contractor's name.
  final String name;

  /// The photograph, or '' for the stock picture of the person's role.
  final String imageUrl;

  /// The writer is the contractor: picks the stock picture where [imageUrl] is empty.
  final bool contractor;

  /// The reader wrote it.
  final bool mine;
}

/// The direction a message reads in: the one of its FIRST STRONG letter, as the server's notices isolate the quoted text
/// (`notice_quote`, U+2068…U+2069; plan §5.6, LY14). An English or a numbers-first message such as «150000 SAR all in» in an Arabic
/// page runs left to right and sits at its left edge, and an Arabic one that starts with a number («150 ألف ريال») runs right to
/// left. Digits, punctuation, marks and emoji are not strong: a message made of them alone keeps the page's [fallback].
TextDirection stepMessageDirection(String text, {required TextDirection fallback}) {
  for (final int rune in text.runes) {
    if (_isRtlLetter(rune)) return TextDirection.rtl;
    if (_isLetter(rune)) return TextDirection.ltr;
  }
  return fallback;
}

/// [text] as an isolate: U+2068 (first-strong isolate) … U+2069 (pop), so the letters inside read in their own order whatever surrounds
/// them, and a full stop at its end stays at its end.
String isolated(String text) => '\u2068$text\u2069';

/// The OTHER person's name as ONE isolate inside an Arabic sentence (offrw A1's helper, moved here beside [isolated] by N2): trimmed first, and '' stays ''
/// (no pair of invisible marks around nothing). Bare, a Latin name such as «Al Waha Contracting & Maintenance Est.» sits in the sentence's right-to-left
/// run and its closing full stop is drawn at the wrong end of it; isolated, the letters read in their own order and the stop stays where it is.
/// **A caller must hand the RAW name.** A name that is already isolated is isolated once more, and that draws two nested pairs, which is a defect (the
/// marks are invisible, so nobody sees it and the tests that count marks are the only thing that does): the sentences that say a name isolate it HERE,
/// inside their own builder or at the one binding that feeds them, and never take a name from a caller that has isolated it.
String isolatedPersonName(String name) {
  final String trimmed = name.trim();
  return trimmed.isEmpty ? '' : isolated(trimmed);
}

final RegExp _letter = RegExp(r'\p{L}', unicode: true);

bool _isLetter(int rune) => _letter.hasMatch(String.fromCharCode(rune));

/// Hebrew, Arabic and its supplements and presentation forms, Syriac, Thaana: the right-to-left scripts a person here may write.
bool _isRtlLetter(int rune) =>
    _isLetter(rune) &&
    ((rune >= 0x0590 && rune <= 0x08FF) || (rune >= 0xFB1D && rune <= 0xFDFF) || (rune >= 0xFE70 && rune <= 0xFEFF));

/// A message that lays out taller than this many lines is folded (offrw B6 fix, review B, L-4; the lead's decision). The longest message
/// a step carries is 500 code points (the database's CHECK): 12 lines at the normal text size on a 360-wide phone and 17 at ×1.3
/// (the phone-face render of plain Arabic words), which one bubble must not spend a screen on.
const int kFoldAboveLines = 8;

/// … and a folded message shows this many of them, with «عرض المزيد» under it.
const int kFoldedLines = 6;

/// «عرض المزيد»'s button, at least this big in LOGICAL px (never `.h` or `.w`: a target that scales with the screen is smallest on the
/// smallest phone). With Material's padded tap target the area a thumb hits is 48x48, Android's own minimum.
const double kStepMoreMinWidth = 48;
const double kStepMoreMinHeight = 40;

/// Which bubbles of a path the reader has unfolded, kept by the step's identity ([OfferPathItem.id]: its moment, its kind and its
/// ordinal), not by its place in the list: the state survives the minute redraw and the page's own re-read, and a step that arrives
/// before it moves the list under it without moving the unfolded bubble onto another step. The caller of a path ([QuoteJourney],
/// [NegotiationThread]) holds one above its steps. Unfolding is one way: there is no way back, and nothing is stored.
class StepFolds extends StatefulWidget {
  const StepFolds({super.key, required this.child});

  final Widget child;

  @override
  State<StepFolds> createState() => _StepFoldsState();
}

class _StepFoldsState extends State<StepFolds> {
  Set<String> _open = <String>{};

  void _unfold(String id) {
    if (_open.contains(id)) return;
    setState(() => _open = <String>{..._open, id});
  }

  @override
  Widget build(BuildContext context) => _StepFoldScope(open: _open, unfold: _unfold, child: widget.child);
}

class _StepFoldScope extends InheritedWidget {
  const _StepFoldScope({required this.open, required this.unfold, required super.child});

  final Set<String> open;
  final void Function(String id) unfold;

  @override
  bool updateShouldNotify(_StepFoldScope old) => !identical(open, old.open);
}

/// How many lines [message] lays out to in [width], in [dir], as a [Text] with [style] would draw it under [context]: the same default
/// style, text scale, locale and height behaviour, so the count is the phone's own at the reader's text size, not a guess.
@visibleForTesting
int messageLinesAt(BuildContext context, String message, TextStyle style, TextDirection dir, double width) {
  final DefaultTextStyle defaults = DefaultTextStyle.of(context);
  TextStyle effective = defaults.style.merge(style);
  if (MediaQuery.boldTextOf(context)) effective = effective.merge(const TextStyle(fontWeight: FontWeight.bold));
  final TextPainter painter = TextPainter(
    text: TextSpan(text: message, style: effective),
    textDirection: dir,
    textScaler: MediaQuery.textScalerOf(context),
    locale: Localizations.maybeLocaleOf(context),
    textWidthBasis: defaults.textWidthBasis,
    textHeightBehavior: defaults.textHeightBehavior ?? DefaultTextHeightBehavior.maybeOf(context),
  )..layout(maxWidth: width);
  final int lines = painter.computeLineMetrics().length;
  painter.dispose();
  return lines;
}

/// The message of a step as a comment under it (Design A): the writer's picture OUTSIDE the bubble on the start side, a grey bubble
/// with the writer's name in bold and the message under it, and an [ElbowPainter] from the path's rail into the picture, as the
/// replies of a social feed hang from their thread.
///
/// The MESSAGE takes the direction of its own text ([stepMessageDirection]); the NAME keeps the page's, isolated by U+2068…U+2069 (the
/// same marks the server's notices put round a quoted text), so a Latin or a mixed name reads whole whatever the message is («مؤسسة ABC
/// للمقاولات» stays in order, and «… Est.» does not turn into «.Est») and the name stays beside the picture it belongs to. The picture
/// and the elbow stay on the page's start side. A message wraps anywhere (a run of letters with no space breaks at the edge, a letter is
/// never cut from its marks).
///
/// A message that lays out taller than [kFoldAboveLines] lines, at the bubble's real width and the phone's text size (measured with a
/// TextPainter), is folded to its first [kFoldedLines] with «عرض المزيد» under it, which unfolds it in place; nothing folds it back. The
/// name stays in view. Only a bubble with a [foldId] under a [StepFolds] is ever folded: it is the key its unfolded state is kept by.
class StepComment extends StatelessWidget {
  const StepComment({
    super.key,
    required this.writer,
    required this.message,
    required this.reach,
    this.foldId,
    this.nameKey,
    this.messageKey,
  });

  final PathWriter writer;
  final String message;

  /// How far the path's rail is from this comment's start edge, so the elbow starts on the rail.
  final double reach;

  /// The step's identity ([OfferPathItem.id]), which its unfolded state is kept by. Null: never folded.
  final String? foldId;

  final Key? nameKey;
  final Key? messageKey;

  /// Where the elbow starts above the comment, and the avatar's size it runs to the middle of.
  static const double _elbowRise = 8;
  static const double _stroke = 2;

  @override
  Widget build(BuildContext context) {
    final TextDirection page = Directionality.of(context);
    final TextDirection dir = stepMessageDirection(message, fallback: page);
    final double avatar = PersonAvatar.size.r;
    final TextStyle messageStyle = TextStyle(fontSize: 13.r, height: 1.5, color: const Color(0xFF1C1E21));
    final String? id = foldId;
    final _StepFoldScope? folds = id == null ? null : context.dependOnInheritedWidgetOfExactType<_StepFoldScope>();
    final bool foldable = folds != null && !folds.open.contains(id);
    return Padding(
      padding: EdgeInsets.only(top: 6.h),
      child: Stack(
        clipBehavior: Clip.none,
        children: <Widget>[
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              PersonAvatar(url: writer.imageUrl, contractor: writer.contractor),
              SizedBox(width: 6.w),
              Flexible(
                child: Container(
                  padding: EdgeInsetsDirectional.fromSTEB(12.w, 7.h, 12.w, 8.h),
                  decoration: BoxDecoration(color: const Color(0xFFF0F2F5), borderRadius: BorderRadius.circular(18.r)),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: <Widget>[
                      Text(isolated(writer.name),
                          key: nameKey,
                          textDirection: page,
                          style: TextStyle(fontSize: 12.5.r, height: 1.4, fontWeight: FontWeight.w700, color: const Color(0xFF050505))),
                      Padding(
                        padding: EdgeInsets.only(top: 1.h),
                        child: !foldable
                            ? Text(message, key: messageKey, textDirection: dir, style: messageStyle)
                            : LayoutBuilder(builder: (BuildContext context, BoxConstraints box) {
                                final bool folded = messageLinesAt(context, message, messageStyle, dir, box.maxWidth) > kFoldAboveLines;
                                final Text text = Text(message,
                                    key: messageKey,
                                    textDirection: dir,
                                    style: messageStyle,
                                    maxLines: folded ? kFoldedLines : null,
                                    overflow: folded ? TextOverflow.ellipsis : null);
                                if (!folded) return text;
                                return Column(
                                  mainAxisSize: MainAxisSize.min,
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: <Widget>[
                                    text,
                                    // The label is Arabic whatever the message's direction is: it sits at the page's start.
                                    Directionality(
                                      textDirection: page,
                                      child: Align(
                                        alignment: AlignmentDirectional.centerStart,
                                        child: TextButton(
                                          key: ValueKey<String>('stepMore:$id'),
                                          onPressed: () => folds.unfold(id!),
                                          // The one way to read the rest of a long message, inside a bubble a thumb also scrolls through: a target in
                                          // plain logical px, never `.h`, which shrinks it on a shorter phone (22 dp tall at 320x568, offrw B6 re-check, RC-1).
                                          // The button is 48x40 at least; Material's own padded target brings what a thumb hits to 48x48.
                                          style: TextButton.styleFrom(
                                            foregroundColor: AppTheme.accent,
                                            padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 6),
                                            minimumSize: const Size(kStepMoreMinWidth, kStepMoreMinHeight),
                                            tapTargetSize: MaterialTapTargetSize.padded,
                                          ),
                                          child: Text(kLoadMore, style: TextStyle(fontSize: 12.5.r, fontWeight: FontWeight.w700)),
                                        ),
                                      ),
                                    ),
                                  ],
                                );
                              }),
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ),
          PositionedDirectional(
            start: -reach,
            top: -_elbowRise.r,
            child: IgnorePointer(
              child: CustomPaint(
                key: const ValueKey<String>('stepElbow'),
                size: Size(math.max(reach - _stroke, _stroke * 2), _elbowRise.r + avatar / 2),
                painter: ElbowPainter(colour: kPathRail, textDirection: page, radius: 13.r),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// The elbow of a comment: a stroke down from the rail, a quarter circle, and a short run into the picture's start edge. Drawn from
/// the START corner of its box: its vertical stroke on the start edge, its run towards the end, mirrored in right-to-left.
class ElbowPainter extends CustomPainter {
  const ElbowPainter({required this.colour, required this.textDirection, this.stroke = 2, this.radius = 13});

  final Color colour;
  final TextDirection textDirection;
  final double stroke;
  final double radius;

  @override
  void paint(Canvas canvas, Size size) {
    if (textDirection == TextDirection.rtl) {
      canvas.translate(size.width, 0);
      canvas.scale(-1, 1);
    }
    final double r = math.min(radius, math.min(size.width - stroke / 2, size.height - stroke / 2));
    final double x = stroke / 2;
    final double bottom = size.height - stroke / 2;
    final Path path = Path()
      ..moveTo(x, 0)
      ..lineTo(x, bottom - r)
      ..arcToPoint(Offset(x + r, bottom), radius: Radius.circular(r), clockwise: false)
      ..lineTo(size.width, bottom);
    canvas.drawPath(
      path,
      Paint()
        ..color = colour
        ..style = PaintingStyle.stroke
        ..strokeWidth = stroke
        ..strokeCap = StrokeCap.butt,
    );
  }

  @override
  bool shouldRepaint(ElbowPainter old) =>
      old.colour != colour || old.textDirection != textDirection || old.stroke != stroke || old.radius != radius;
}
