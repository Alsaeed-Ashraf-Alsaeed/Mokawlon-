// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import 'person_avatar.dart';

/// The rail of the offer's path, and the stroke of the elbow that leaves it: one colour, so the two read as one line (Design A, the
/// owner's pick of 23 Nov 2026: «I pick design A»).
const Color kPathRail = Color(0xFFC8CDD0);

/// Who wrote the message a step carries, as its bubble draws them (plan §6.9, «who is who»):
///   * the CUSTOMER reading: the contractor's bubble is the contractor's [name] and [imageUrl]; their own is «أنت» and their own photo;
///   * the CONTRACTOR reading: the customer's bubble is the customer's FIRST name (else «العميل») and the stock picture ([imageUrl] is
///     '', by the plan's choice: PLAN-v2 §6.9, the owner's «5a» of 23 Nov 2026: «the customer's always the default to the
///     contractor»; the project page does show her photograph, and the path's builder is simply never given it); their own is «أنت»
///     and their own photo.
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

final RegExp _letter = RegExp(r'\p{L}', unicode: true);

bool _isLetter(int rune) => _letter.hasMatch(String.fromCharCode(rune));

/// Hebrew, Arabic and its supplements and presentation forms, Syriac, Thaana: the right-to-left scripts a person here may write.
bool _isRtlLetter(int rune) =>
    _isLetter(rune) &&
    ((rune >= 0x0590 && rune <= 0x08FF) || (rune >= 0xFB1D && rune <= 0xFDFF) || (rune >= 0xFE70 && rune <= 0xFEFF));

/// The message of a step as a comment under it (Design A): the writer's picture OUTSIDE the bubble on the start side, a grey bubble
/// with the writer's name in bold and the message under it, and an [ElbowPainter] from the path's rail into the picture, as the
/// replies of a social feed hang from their thread.
///
/// The MESSAGE takes the direction of its own text ([stepMessageDirection]); the NAME keeps the page's, isolated by U+2068…U+2069 (the
/// same marks the server's notices put round a quoted text), so a Latin or a mixed name reads whole whatever the message is («مؤسسة ABC
/// للمقاولات» stays in order, and «… Est.» does not turn into «.Est») and the name stays beside the picture it belongs to. The picture
/// and the elbow stay on the page's start side. A message wraps anywhere (a run of letters with no space breaks at the edge, a letter is
/// never cut from its marks) and is shown whole: nothing here folds it.
class StepComment extends StatelessWidget {
  const StepComment({
    super.key,
    required this.writer,
    required this.message,
    required this.reach,
    this.nameKey,
    this.messageKey,
  });

  final PathWriter writer;
  final String message;

  /// How far the path's rail is from this comment's start edge, so the elbow starts on the rail.
  final double reach;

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
                        child: Text(message,
                            key: messageKey,
                            textDirection: dir,
                            style: TextStyle(fontSize: 13.r, height: 1.5, color: const Color(0xFF1C1E21))),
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
