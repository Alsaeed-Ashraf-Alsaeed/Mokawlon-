// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show TextInputFormatter;
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/api/api_client.dart' show ApiException, sendMayBeTriedAgain;
import '../../../data/api/api_messages.dart' show apiMessage;
import '../../../data/api/project_reviews.dart' show AlreadyReviewedException;
import '../../../data/models/content_report_model.dart';
import '../../../data/models/rate__model.dart';
import '../../../data/text_cut.dart';
import '../../../styles/app_theme.dart';
import '../moderation/moderation_menu.dart';
import '../home/remote_image.dart';
import '../quotes/step_comment.dart' show isolatedPersonName;
import 'review_words_limit.dart';
import 'package:real_state/ui/widgets/notifications/arabic_relative_time.dart' show arabicDayOf;

/// The gold every star in the app is drawn in.
const Color kStarGold = Color(0xFFE8A33D);

/// A read-only score, drawn as five stars.
///
/// Half stars are real: an average of 4.6 shown as five whole stars is a
/// rounding error the reader cannot see, and this app's carousel, profile and
/// review list all render averages.
class ReviewStars extends StatelessWidget {
  const ReviewStars({
    super.key,
    required this.rating,
    this.size,
    this.emptyColor,
  });

  final double rating;
  final double? size;
  final Color? emptyColor;

  @override
  Widget build(BuildContext context) {
    final double glyph = size ?? 13.r;
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        for (int i = 0; i < 5; i++)
          Icon(
            rating >= i + 0.75
                ? Icons.star
                : (rating >= i + 0.25 ? Icons.star_half : Icons.star_border),
            size: glyph,
            color: rating >= i + 0.25
                ? kStarGold
                : (emptyColor ?? AppTheme.border),
          ),
      ],
    );
  }
}

/// Five tappable stars.
///
/// A row of stars rather than the slider this app used to rate with: a slider
/// hands back 3.7, which is not a thing anybody means to say about a builder,
/// and it gives no feedback about what the number stands for. [onChanged] is
/// handed whole stars only.
class StarInput extends StatelessWidget {
  const StarInput({
    super.key,
    required this.value,
    required this.onChanged,
    this.size,
  });

  final double value;
  final ValueChanged<double> onChanged;
  final double? size;

  @override
  Widget build(BuildContext context) {
    final double glyph = size ?? 30.r;
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        for (int i = 1; i <= 5; i++)
          InkResponse(
            onTap: () => onChanged(i.toDouble()),
            radius: glyph * 0.7,
            child: Padding(
              padding: EdgeInsets.symmetric(horizontal: 2.w),
              child: Icon(
                value >= i ? Icons.star_rounded : Icons.star_border_rounded,
                size: glyph,
                color: value >= i ? kStarGold : AppTheme.border,
              ),
            ),
          ),
      ],
    );
  }
}

/// What a whole-star score is called, so the number means something as it is
/// being chosen.
String labelForScore(double score) {
  if (score >= 5) return 'ممتاز';
  if (score >= 4) return 'جيد جدًا';
  if (score >= 3) return 'جيد';
  if (score >= 2) return 'مقبول';
  if (score >= 1) return 'سيئ';
  return '';
}

/// One rating, as a Facebook comment (the owner, 15 Nov 2026, picked «B» of the drawn options: «the top line names what was rated
/// with the stars beside it, then the Facebook comment and its reply … this good»):
///
/// * the top line: what was rated ([kindLabel] and [title], where the list knows them) with the stars and the number beside it,
///   or the stars and the day where it does not; the day and «عن مشروع منفَّذ» under it;
/// * the comment: the rater's photo beside a rounded grey bubble holding the name and the words; the detailed scores and the way to
///   answer under the bubble;
/// * the answer: a line from under the rater's photo down to the answerer's photo, and the answer in its own bubble with who
///   answered and the day. Labelled, so an answer never reads as another rating.
class ReviewTile extends StatelessWidget {
  const ReviewTile({
    super.key,
    required this.review,
    this.onReply,
    this.reportable = true,
    this.replyLabel = 'رد المقاول',
    this.onRaterTap,
    this.replierImageUrl = '',
    this.kindLabel,
    this.title,
  });

  final RateModel review;

  /// What was rated, on the top line: the kind («مشروع», «عقار», «سلعة») and the thing's title. Null where the list is of one thing
  /// already (a contractor's project ratings, a customer's): the top line is then the stars and the day.
  final String? kindLabel;
  final String? title;

  /// The photo of whoever answers, drawn beside the answer at the end of the thread (owner, 14 Nov 2026: «a Facebook-style reply
  /// thread … a line from the comment to the rated person's reply»). Empty where the tile does not know it: the avatar then draws
  /// the person icon every avatar falls back to.
  final String replierImageUrl;

  /// Opens the rater's public profile (S-C1), from the photo and the name. Null where the tile has nowhere to take it.
  final VoidCallback? onRaterTap;

  /// Who answered, over the answer: the reviewed contractor on a profile («رد المقاول»), the
  /// customer under their ratings as a customer («رد صاحب الطلب», 0391), «ردّك» on the account's own page.
  final String replyLabel;

  /// Whether to offer the report control.
  ///
  /// On by default and off only where the tile is a preview. A review is free
  /// text one user writes about another and, once reviews are documents rather
  /// than array elements, the app can no longer delete one — so this is the
  /// only route a defamatory review has out of the product, and Guideline 1.2
  /// asks for one on every kind of content, not most kinds.
  final bool reportable;

  /// Shown only to the contractor being reviewed, and only while the review has
  /// no answer on it yet. `null` for everybody else.
  final VoidCallback? onReply;

  /// The day the review was written, in Riyadh: F's stamps are UTC (`writtenAt`).
  String get _day => arabicDayOf(review.date);

  bool get _heading => (kindLabel ?? '').trim().isNotEmpty || (title ?? '').trim().isNotEmpty;

  @override
  Widget build(BuildContext context) {
    // The rater's photo, and the column it stands in: the bubble, the scores and the thread's line all hang from it.
    final double raterR = 18.r;
    final double column = 2 * raterR + 8.w;
    final bool thread = review.hasReply;
    return Container(
      margin: EdgeInsets.only(bottom: 10.h),
      padding: EdgeInsets.all(12.r),
      decoration: BoxDecoration(
        color: AppTheme.card,
        borderRadius: BorderRadius.circular(14.r),
        border: Border.all(color: AppTheme.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          _topLine(),
          if (_heading || review.isVerified) ...<Widget>[
            SizedBox(height: 3.h),
            Row(
              children: <Widget>[
                if (_heading) Text(_day, style: TextStyle(fontSize: 10.r, color: AppTheme.textFaint)),
                if (_heading && review.isVerified) SizedBox(width: 6.w),
                if (review.isVerified) _verifiedChip(),
              ],
            ),
          ],
          SizedBox(height: 10.h),
          Stack(
            children: <Widget>[
              Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: <Widget>[
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: <Widget>[
                      GestureDetector(
                        onTap: onRaterTap,
                        child: RemoteAvatar(url: review.raterImageUrl, radius: raterR, backgroundColor: AppTheme.tint),
                      ),
                      SizedBox(width: 8.w),
                      Expanded(child: _comment()),
                    ],
                  ),
                  if (thread) SizedBox(height: 10.h),
                ],
              ),
              // The thread: from under the rater's photo down to the answer, where the elbow takes it into the answerer's photo.
              if (thread)
                PositionedDirectional(
                  key: const ValueKey<String>('review-thread-line'),
                  start: raterR - 1,
                  top: 2 * raterR + 4.h,
                  bottom: 0,
                  width: 2,
                  child: const ColoredBox(color: kReviewThreadColor),
                ),
            ],
          ),
          if (thread) _reply(context, raterR, column),
        ],
      ),
    );
  }

  /// What was rated, with the stars beside it; or, in a list of one thing, the stars and the day. The report control at its end.
  Widget _topLine() {
    final Widget stars = Row(
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        ReviewStars(rating: review.rate, size: 13.r),
        SizedBox(width: 5.w),
        Text(
          review.rate.toStringAsFixed(1),
          textDirection: TextDirection.ltr,
          style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.bold, color: AppTheme.textPrimary),
        ),
      ],
    );
    return Row(
      key: const ValueKey<String>('review-top-line'),
      children: <Widget>[
        if (_heading) ...<Widget>[
          if ((kindLabel ?? '').trim().isNotEmpty) ...<Widget>[
            Container(
              padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 2.h),
              decoration: BoxDecoration(color: AppTheme.tint.withValues(alpha: 0.6), borderRadius: BorderRadius.circular(20.r)),
              child: Text(kindLabel!.trim(), style: TextStyle(fontSize: 10.r, color: AppTheme.accent, fontWeight: FontWeight.bold)),
            ),
            SizedBox(width: 6.w),
          ],
          Expanded(
            child: Text(
              (title ?? '').trim(),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(fontSize: 12.r, color: AppTheme.textSecondary, fontWeight: FontWeight.w600),
            ),
          ),
          SizedBox(width: 6.w),
          stars,
        ] else ...<Widget>[
          stars,
          const Spacer(),
          Text(_day, style: TextStyle(fontSize: 10.r, color: AppTheme.textFaint)),
        ],
        if (reportable && review.rateAdderPhone.isNotEmpty)
          // Hides itself on your own content, like every other use of it.
          ModerationMenu(
            authorPhone: review.rateAdderPhone,
            authorName: review.displayName,
            kind: ReportedContentKind.review,
            contentId: review.id,
            contentSummary: review.body,
          ),
      ],
    );
  }

  /// The Facebook comment: the name and the words in a rounded grey bubble; under it the detailed scores and, while there is no
  /// answer, the way to answer.
  Widget _comment() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        Container(
          key: const ValueKey<String>('review-comment-bubble'),
          padding: EdgeInsets.fromLTRB(12.w, 7.h, 12.w, 8.h),
          decoration: BoxDecoration(color: kReviewBubbleColor, borderRadius: BorderRadius.circular(18.r)),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              GestureDetector(
                onTap: onRaterTap,
                child: Text(
                  review.displayName,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(fontSize: 12.5.r, fontWeight: FontWeight.bold, color: AppTheme.textPrimary),
                ),
              ),
              if (review.hasBody) ...<Widget>[
                SizedBox(height: 2.h),
                Text(
                  review.body,
                  textAlign: TextAlign.right,
                  textDirection: TextDirection.rtl,
                  style: TextStyle(fontSize: 13.r, height: 1.6, color: AppTheme.textPrimary),
                ),
              ],
            ],
          ),
        ),
        if (review.criteria.isNotEmpty) ...<Widget>[
          SizedBox(height: 7.h),
          Wrap(
            spacing: 6.w,
            runSpacing: 6.h,
            children: <Widget>[
              for (final MapEntry<ReviewCriterion, double> entry in review.criteria.entries) _criterionChip(entry.key, entry.value),
            ],
          ),
        ],
        if (!review.hasReply && onReply != null) ...<Widget>[
          SizedBox(height: 4.h),
          TextButton.icon(
            onPressed: onReply,
            style: TextButton.styleFrom(
              padding: EdgeInsets.symmetric(horizontal: 8.w),
              minimumSize: Size.zero,
              tapTargetSize: MaterialTapTargetSize.shrinkWrap,
            ),
            icon: Icon(Icons.reply, size: 15.r, color: AppTheme.accent),
            label: Text(
              'رد على التقييم',
              style: TextStyle(fontSize: 12.r, color: AppTheme.accent, fontWeight: FontWeight.bold),
            ),
          ),
        ],
      ],
    );
  }

  /// "عن مشروع منفَّذ" — this reviewer hired this contractor for a named
  /// project, which the app checked before letting them write a word.
  ///
  /// The badge is the entire value of the gate. Without it the screen looks
  /// exactly as it did when anybody could rate anybody, and a customer reading
  /// it has no way to tell that it no longer can.
  Widget _verifiedChip() {
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 6.w, vertical: 2.h),
      decoration: BoxDecoration(
        color: AppTheme.tint.withValues(alpha: 0.55),
        borderRadius: BorderRadius.circular(20.r),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Icon(Icons.verified_user_outlined, size: 9.r, color: AppTheme.accent),
          SizedBox(width: 3.w),
          Text(
            'عن مشروع منفَّذ',
            style: TextStyle(
              fontSize: 9.r,
              color: AppTheme.accent,
              fontWeight: FontWeight.bold,
            ),
          ),
        ],
      ),
    );
  }

  Widget _criterionChip(ReviewCriterion criterion, double score) {
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 4.h),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(20.r),
        border: Border.all(color: AppTheme.border),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Text(
            criterion.label,
            style: TextStyle(fontSize: 10.r, color: AppTheme.textSecondary),
          ),
          SizedBox(width: 5.w),
          Icon(Icons.star, size: 10.r, color: kStarGold),
          SizedBox(width: 2.w),
          Text(
            // A half is a half («4.5»), a whole star a whole number («4»).
            score == score.roundToDouble() ? score.toStringAsFixed(0) : score.toStringAsFixed(1),
            textDirection: TextDirection.ltr,
            style: TextStyle(
              fontSize: 10.r,
              fontWeight: FontWeight.bold,
              color: AppTheme.textPrimary,
            ),
          ),
        ],
      ),
    );
  }

  /// The end of the thread: the elbow from the line into the answerer's photo, then the answer in its own bubble, labelled and
  /// dated. Set apart and labelled: an answer that looked like another review would let a contractor add five-star text to their own
  /// profile.
  Widget _reply(BuildContext context, double raterR, double column) {
    final double replierR = 14.r;
    final String day = review.replyDate.trim().isEmpty ? '' : arabicDayOf(review.replyDate);
    return Row(
      key: const ValueKey<String>('review-reply'),
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        SizedBox(
          width: column,
          // Down to the answerer's photo's middle, where the elbow turns into it.
          height: replierR,
          child: CustomPaint(
            key: const ValueKey<String>('review-thread-elbow'),
            painter: ReviewThreadElbow(x: raterR, radius: 10.r, color: kReviewThreadColor, direction: Directionality.of(context)),
          ),
        ),
        RemoteAvatar(
          key: const ValueKey<String>('review-replier-avatar'),
          url: replierImageUrl,
          radius: replierR,
          backgroundColor: AppTheme.tint,
        ),
        SizedBox(width: 6.w),
        Expanded(
          child: Container(
            key: const ValueKey<String>('review-reply-bubble'),
            padding: EdgeInsets.fromLTRB(12.w, 7.h, 12.w, 8.h),
            decoration: BoxDecoration(color: kReviewBubbleColor, borderRadius: BorderRadius.circular(18.r)),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                Row(
                  children: <Widget>[
                    Flexible(
                      child: Text(
                        replyLabel,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.bold, color: AppTheme.accent),
                      ),
                    ),
                    if (day.isNotEmpty) ...<Widget>[
                      SizedBox(width: 6.w),
                      Text(day, style: TextStyle(fontSize: 10.r, color: AppTheme.textFaint)),
                    ],
                  ],
                ),
                SizedBox(height: 2.h),
                Text(
                  review.reply,
                  textAlign: TextAlign.right,
                  textDirection: TextDirection.rtl,
                  style: TextStyle(fontSize: 12.5.r, height: 1.6, color: AppTheme.textPrimary),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}

/// The grey of a comment's bubble and of its answer's, as Facebook draws them.
const Color kReviewBubbleColor = Color(0xFFF0F2F5);

/// The thread's grey: the line under the rater's photo and the elbow into the answer.
const Color kReviewThreadColor = Color(0xFFD5D9DE);

/// The elbow at the end of a review's thread: down from the line under the rater's photo ([x] from the start edge), round a corner
/// of [radius], and along to the end edge, where the answerer's photo is, at the box's bottom (the photo's middle). Drawn from the
/// start edge, so right to left in Arabic.
class ReviewThreadElbow extends CustomPainter {
  const ReviewThreadElbow({required this.x, required this.radius, required this.color, required this.direction});

  final double x;
  final double radius;
  final Color color;
  final TextDirection direction;

  /// The path in the box: the elbow's corner is never rounder than the box is tall.
  Path pathIn(Size size) {
    final bool rtl = direction == TextDirection.rtl;
    final double sign = rtl ? -1 : 1;
    final double from = rtl ? size.width - x : x;
    final double to = rtl ? 0 : size.width;
    final double r = radius.clamp(0, size.height).toDouble();
    return Path()
      ..moveTo(from, 0)
      ..lineTo(from, size.height - r)
      ..quadraticBezierTo(from, size.height, from + sign * r, size.height)
      ..lineTo(to, size.height);
  }

  @override
  void paint(Canvas canvas, Size size) {
    canvas.drawPath(
      pathIn(size),
      Paint()
        ..color = color
        ..strokeWidth = 2
        ..style = PaintingStyle.stroke,
    );
  }

  @override
  bool shouldRepaint(ReviewThreadElbow old) => old.x != x || old.radius != radius || old.color != color || old.direction != direction;
}

/// What this contractor is rated on, averaged across every review that scored
/// it.
///
/// The single headline number cannot separate a builder whose work is superb
/// but who never turns up on time from one who is merely average at everything,
/// and those are different hires. Criteria nobody has scored are left out
/// rather than shown empty.
class ReviewCriteriaSummary extends StatelessWidget {
  const ReviewCriteriaSummary({
    super.key,
    required this.reviews,
    this.served = const <String, dynamic>{},
  });

  final List<RateModel> reviews;

  /// Per-criterion averages computed over ALL of this contractor's reviews by
  /// `onReviewWritten`, keyed by `ReviewCriterion.name`.
  ///
  /// Preferred over [reviews] whenever it is present, and that is not an
  /// optimisation. The list on screen is one page; averaging it would report
  /// the newest fifteen reviews as though they were all of them — silently, and
  /// wrongly, on the one part of the card that claims to summarise everything.
  /// Empty until the migration's aggregates phase has run, which is what the
  /// fallback below is for.
  final Map<String, dynamic> served;

  Map<ReviewCriterion, double> get _averages {
    if (served.isNotEmpty) {
      final Map<ReviewCriterion, double> parsed = <ReviewCriterion, double>{};
      for (final ReviewCriterion criterion in ReviewCriterion.values) {
        final dynamic value = served[criterion.name];
        if (value is num && value > 0) {
          parsed[criterion] = value.toDouble().clamp(1, 5).toDouble();
        }
      }
      if (parsed.isNotEmpty) return parsed;
    }
    return _averagedFromPage;
  }

  /// The fallback: averaged over whatever reviews are in hand.
  Map<ReviewCriterion, double> get _averagedFromPage {
    final Map<ReviewCriterion, double> totals = <ReviewCriterion, double>{};
    final Map<ReviewCriterion, int> counts = <ReviewCriterion, int>{};
    for (final RateModel review in reviews) {
      for (final MapEntry<ReviewCriterion, double> entry
          in review.criteria.entries) {
        totals[entry.key] = (totals[entry.key] ?? 0) + entry.value;
        counts[entry.key] = (counts[entry.key] ?? 0) + 1;
      }
    }
    return <ReviewCriterion, double>{
      for (final MapEntry<ReviewCriterion, double> entry in totals.entries)
        entry.key: entry.value / counts[entry.key]!,
    };
  }

  /// Two stacked boxes rather than a `LinearProgressIndicator`.
  ///
  /// That widget asserts `minHeight > 0`, and it is the only thing on this
  /// screen that *throws* rather than degrading when a size resolves to zero —
  /// which `ScreenUtil` does on any frame drawn before it has been configured.
  /// The whole card is otherwise unbothered by that, and a determinate bar is
  /// two containers.
  Widget _bar(double fraction) {
    return ClipRRect(
      borderRadius: BorderRadius.circular(4.r),
      child: Container(
        height: 6.h,
        color: Colors.white,
        child: FractionallySizedBox(
          alignment: AlignmentDirectional.centerStart,
          widthFactor: fraction.clamp(0.0, 1.0),
          child: const ColoredBox(color: kStarGold),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final Map<ReviewCriterion, double> averages = _averages;
    if (averages.isEmpty) return const SizedBox.shrink();

    return Container(
      margin: EdgeInsets.only(bottom: 12.h),
      padding: EdgeInsets.all(12.r),
      decoration: BoxDecoration(
        color: AppTheme.tint.withValues(alpha: 0.22),
        borderRadius: BorderRadius.circular(12.r),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          for (final ReviewCriterion criterion in ReviewCriterion.values)
            if (averages.containsKey(criterion))
              Padding(
                padding: EdgeInsets.only(bottom: 7.h),
                child: Row(
                  children: <Widget>[
                    SizedBox(
                      width: 96.w,
                      child: Text(
                        criterion.label,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          fontSize: 11.r,
                          color: AppTheme.textSecondary,
                        ),
                      ),
                    ),
                    Expanded(child: _bar(averages[criterion]! / 5)),
                    SizedBox(width: 8.w),
                    Text(
                      averages[criterion]!.toStringAsFixed(1),
                      textDirection: TextDirection.ltr,
                      style: TextStyle(
                        fontSize: 11.r,
                        fontWeight: FontWeight.bold,
                        color: AppTheme.textPrimary,
                      ),
                    ),
                  ],
                ),
              ),
        ],
      ),
    );
  }
}

/// A box's own send (the owner's ratings audit, 16 Nov 2026, «fix them all»: a send that failed after its box had closed threw
/// away what the person wrote). Null: done, and the box closes, with what it composed. Else the sentence the box shows while it
/// stays open with everything in it, for another try. A caller whose send can no longer succeed (the world moved: rated or
/// answered already, the thing gone) answers null too and says so itself once the box is closed.
typedef BoxSend<T> = Future<String?> Function(T value);

/// A box's button while its send is out.
const String kBoxSending = 'جارٍ الإرسال…';

/// Every rating and reply box sends through this: one send at a time (the button is off and turns, so a second tap sends
/// nothing), the box closes only on a send that is done, and a failure is said inside the box, above its button, where the
/// person is looking (the page's own messages draw beneath a box).
mixin SendsFromBox<W extends StatefulWidget> on State<W> {
  bool sending = false;
  String? sendFailure;

  /// [value] sent by [send], or handed back at once when the caller sends it itself ([send] null).
  Future<void> sendFromBox<T>(T value, BoxSend<T>? send) async {
    if (sending) return;
    if (send == null) {
      Navigator.of(context).pop(value);
      return;
    }
    setState(() {
      sending = true;
      sendFailure = null;
    });
    final String? failure = await send(value);
    if (!mounted) return;
    if (failure == null) {
      Navigator.of(context).pop(value);
      return;
    }
    setState(() {
      sending = false;
      sendFailure = failure;
    });
  }

  /// The failed send's sentence, or nothing.
  Widget sendFailureLine() {
    final String? say = sendFailure;
    if (say == null) return const SizedBox.shrink();
    return Padding(
      padding: EdgeInsets.only(bottom: 8.h),
      child: Text(
        say,
        key: const ValueKey<String>('box-send-failure'),
        textAlign: TextAlign.center,
        style: TextStyle(fontSize: 12.r, height: 1.5, fontWeight: FontWeight.w600, color: const Color(0xFFC62828)),
      ),
    );
  }

  /// The button's face: [label] at rest, «جارٍ الإرسال…» while the send is out (words, not a wheel: a wheel turns for ever).
  Widget sendingFace(Widget label) => sending
      ? Text(kBoxSending,
          key: const ValueKey<String>('box-sending'),
          style: TextStyle(fontSize: 14.r, color: Colors.white, fontWeight: FontWeight.bold))
      : label;
}

/// What a project rating's send says when it failed for no reason the server named.
const String kRateSendFailed = 'تعذر إضافة التقييم، حاول مرة أخرى';
/// What a rating box's send came to, for the page that opened it to act on however the box closed (a box swiped away while its
/// send was out still ends in its answer): taken, «already reviewed», or refused by name (said by the page once the box is
/// closed). A failure worth another try ([sendMayBeTriedAgain]) is the box's to say: the box stays open with the words.
class RatingBoxOutcome {
  bool taken = false;
  bool already = false;
  String? refused;

  Future<String?>? _out;

  /// The box's [BoxSend]: [write], and what it came to.
  Future<String?> send(Future<void> Function() write) => _out = _send(write);

  /// Done once the last send is answered: the box can be gone before it is.
  Future<void> get settled async {
    final Future<String?>? out = _out;
    if (out != null) await out;
  }

  Future<String?> _send(Future<void> Function() write) async {
    try {
      await write();
      taken = true;
      return null;
    } on AlreadyReviewedException {
      already = true;
      return null;
    } on ApiException catch (e) {
      if (sendMayBeTriedAgain(e)) return apiMessage(e);
      refused = apiMessage(e);
      return null;
    } catch (_) {
      return kRateSendFailed;
    }
  }
}

/// «قيّم العميل» (C2): the contractor's review of the customer who hired them, once the hire has
/// ended, done or cancelled (owner, 9 Nov, item 13; 0389). Word for word as agreed with the site.
const String kRateCustomerTitle = 'قيّم العميل';

/// «قيّم المقاول»: the customer's button to the box «قيّم …» ([ReviewComposerSheet]) once the hire has ended (the finished payment
/// plan's card drew it by this constant until the plan left, owner 27 Nov 2026). The hired contractor's card of the offers page
/// (`applications_section.dart`) writes the same words as a literal,
/// which the site's `hireClose.test.ts` reads; `test/project_rating_one_box_test.dart` holds the two together.
const String kRateContractorTitle = 'قيّم المقاول';
const String kRateCustomerCompletedBody = 'تم إنجاز المشروع. كيف كان التعامل مع العميل؟ تقييمك يساعد المقاولين الآخرين.';
const String kRateCustomerCancelledBody = 'أُلغي المشروع. كيف كان التعامل مع العميل؟ تقييمك يساعد المقاولين الآخرين.';
const String kRateCustomerHint = 'كيف كان التواصل والالتزام بالدفعات؟';
/// Under the words of both project boxes (named for the contractor's, which had it first): a rating is published and final.
const String kRateCustomerNote = 'يُنشر تقييمك ولا يمكن تعديله بعد الإرسال.';
const String kRateCustomerSend = 'أرسل التقييم';
const String kRateCustomerDone = 'شكرًا، تم تسجيل تقييمك لهذا العميل.';
const String kRateCustomerAlready = 'سبق أن قيّمت هذا المشروع';

/// «تقييم تفصيلي (اختياري)»: over the detailed scores, in both boxes.
const String kReviewCriteriaLabel = 'تقييم تفصيلي (اختياري)';

/// «اكتب تجربتك (اختياري)»: over the words, in both boxes.
const String kReviewWordsLabel = 'اكتب تجربتك (اختياري)';

/// The confirmation both boxes ask before a rating is sent. Kept from the screen the contractor's box replaced: a rating is
/// published under somebody else's name on a page they work from, and the app's own terms make the rater answerable for it. The
/// box rating a customer asks it too (the owner, 22 Nov 2026: «14-fix it», the two boxes one shape).
const String kReviewPledge = 'أقر بأن هذا التقييم يعبّر عن تجربة حقيقية، وأتحمل مسؤوليته كاملة.';

/// The line under the title of the customer's box («قيّم <المقاول>», [ReviewComposerSheet]).
const String kRateContractorPurpose = 'تقييمك يساعد غيرك على اختيار المقاول المناسب';

/// The line under the title of the contractor's box («قيّم <العميل>», [CustomerReviewSheet]): the same one line, for the rated side.
const String kRateCustomerPurpose = 'تقييمك يساعد المقاولين الآخرين على معرفة العميل';

/// The contractor's box's title: «قيّم <the customer's name>», or [kRateCustomerTitle] when the name is not known. The customer's box
/// names the contractor the same way ([rateContractorBoxTitle]). The name is the project's own poster name, with no read of its own, and it is said
/// as ONE isolate (offrw N2): the caller hands the RAW name, here, so a Latin name that ends in a full stop reads in its own order.
String rateCustomerBoxTitle(String customerName) {
  final String name = customerName.trim();
  return name.isEmpty ? kRateCustomerTitle : 'قيّم ${isolatedPersonName(name)}';
}

/// The customer's box's title: «قيّم <the contractor's name>», the contractor's name as ONE isolate (offrw N2), trimmed, and nothing at all for a name
/// that is empty (the title is then «قيّم », as it was). The caller hands the RAW name, the way the chat's own button (`chatRateLabel`) does.
String rateContractorBoxTitle(String contractorName) => 'قيّم ${isolatedPersonName(contractorName)}';

/// The reply box's title: «ردك على تقييم <the rater>», the rater's name as ONE isolate (offrw N2); a rating that names nobody says [RateModel.displayName]'s
/// own word for it, bare: there is no name to isolate.
String ratingReplyTitle(RateModel review) {
  final String named = isolatedPersonName(review.raterName);
  return 'ردك على تقييم ${named.isEmpty ? review.displayName : named}';
}

/// The head of both project boxes, one widget so the two cannot drift (the owner, 24 Nov 2026, fix 14: the contractor's box
/// named nobody and no project, where the customer's names both): the grabber, the title «قيّم <the person rated>», the line
/// saying what the rating is for, and — when the project's title is known — the chip naming which job is being asked about, for a
/// person who worked on the same account twice. Nothing below it: the boxes' stars and the rest are their own.
class RatingBoxHeader extends StatelessWidget {
  const RatingBoxHeader({super.key, required this.title, required this.purpose, this.projectSummary = ''});

  final String title;
  final String purpose;

  /// A one-line excerpt of the project; no chip when empty.
  final String projectSummary;

  @override
  Widget build(BuildContext context) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        Center(
          child: Container(
            width: 38.w,
            height: 4.h,
            margin: EdgeInsets.only(bottom: 14.h),
            decoration: BoxDecoration(
              color: AppTheme.border,
              borderRadius: BorderRadius.circular(4.r),
            ),
          ),
        ),
        Text(
          title,
          key: const ValueKey<String>('rating-box-title'),
          textAlign: TextAlign.center,
          style: AppTheme.title,
        ),
        SizedBox(height: 4.h),
        Text(
          purpose,
          key: const ValueKey<String>('rating-box-purpose'),
          textAlign: TextAlign.center,
          style: AppTheme.caption,
        ),
        if (projectSummary.trim().isNotEmpty) ...<Widget>[
          SizedBox(height: 10.h),
          // Named, because a person who worked with the same account twice is being asked about one of those jobs and not the
          // other.
          Container(
            key: const ValueKey<String>('rating-box-project'),
            padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 7.h),
            decoration: BoxDecoration(
              color: AppTheme.tint.withValues(alpha: 0.35),
              borderRadius: BorderRadius.circular(10.r),
            ),
            child: Row(
              children: <Widget>[
                Icon(Icons.work_outline, size: 13.r, color: AppTheme.accent),
                SizedBox(width: 6.w),
                Expanded(
                  child: Text(
                    projectSummary,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    textAlign: TextAlign.right,
                    style: TextStyle(
                      fontSize: 11.r,
                      height: 1.5,
                      color: AppTheme.textSecondary,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ],
      ],
    );
  }
}

/// Why a tap on «أرسل التقييم» sent nothing, said inside the box above the button (key 'rating-box-hint').
const String kReviewNeedsStars = 'اختر عدد النجوم أولًا';
const String kReviewNeedsPledge = 'برجاء الموافقة على الإقرار';
String reviewTooLong() => 'التقييم أطول من $kMaxReviewBodyChars حرف';

/// What stops a rating's send, in the order the box asks: a star, the confirmation, the words within their limit. Null: it may go.
String? reviewSendStopper({required double stars, required bool sworn, required String body}) => stars < 1
    ? kReviewNeedsStars
    : !sworn
        ? kReviewNeedsPledge
        : codePointCount(body) > kMaxReviewBodyChars
            ? reviewTooLong()
            : null;

/// The why of [reviewSendStopper], drawn in red over the button; nothing when there is none.
Widget reviewHintLine(String? say) {
  if (say == null) return const SizedBox.shrink();
  return Padding(
    padding: EdgeInsets.only(bottom: 8.h),
    child: Text(
      say,
      key: const ValueKey<String>('rating-box-hint'),
      textAlign: TextAlign.center,
      style: TextStyle(fontSize: 12.r, height: 1.5, fontWeight: FontWeight.w600, color: const Color(0xFFC62828)),
    ),
  );
}

/// E2E E10 (the owner's «fix them all», option b): how far the overall star may sit from the mean of the detailed scores before
/// the box says so. Two whole stars: 5 overall over details whose mean is 1 (the e2e walk's «ممتاز» over four 1s) is told; 4 over
/// a mean of 3 is not.
const double kReviewStarsFarGap = 2;

/// The mean of the detailed scores given, or null when none is: an empty detail section is optional and says nothing.
double? reviewDetailsMean(Map<ReviewCriterion, double> details) {
  if (details.isEmpty) return null;
  double sum = 0;
  for (final double score in details.values) {
    sum += score;
  }
  return sum / details.length;
}

/// The line under the detailed scores when the overall star is [kReviewStarsFarGap] or more away from their mean, else null. A
/// warning only: «أرسل التقييم» still sends (the rater may mean it), but the two numbers every viewer will see side by side are
/// put side by side first. No line before a star is chosen, or while no detail is scored.
String? reviewStarsFarLine({required double stars, required Map<ReviewCriterion, double> details}) {
  final double? mean = reviewDetailsMean(details);
  if (stars < 1 || mean == null || (stars - mean).abs() < kReviewStarsFarGap) return null;
  return 'تقييمك العام ${_scoreText(stars)} من 5، ومتوسط تقييمك التفصيلي ${_scoreText(mean)} من 5. '
      'راجعهما قبل الإرسال، فسيظهران معًا لكل من يقرأ التقييم.';
}

/// A score as the line writes it: whole when it is whole, else one decimal (1.5, 2.3).
String _scoreText(double v) {
  final double tenths = (v * 10).roundToDouble() / 10;
  return tenths == tenths.roundToDouble() ? tenths.toInt().toString() : tenths.toStringAsFixed(1);
}

/// [reviewStarsFarLine], drawn in amber under the detailed scores (key 'review-stars-far'); nothing when there is none.
Widget reviewStarsFarWarning({required double stars, required Map<ReviewCriterion, double> details}) {
  final String? say = reviewStarsFarLine(stars: stars, details: details);
  if (say == null) return const SizedBox.shrink();
  return Padding(
    padding: EdgeInsets.only(top: 2.h, bottom: 4.h),
    child: Text(
      say,
      key: const ValueKey<String>('review-stars-far'),
      textAlign: TextAlign.right,
      style: TextStyle(fontSize: 12.r, height: 1.5, fontWeight: FontWeight.w600, color: const Color(0xFF9A5B00)),
    ),
  );
}

/// A box's section heading: «تقييم تفصيلي (اختياري)», «اكتب تجربتك (اختياري)».
Widget reviewSectionLabel(String text) {
  return Padding(
    padding: EdgeInsets.only(bottom: 8.h),
    child: Text(
      text,
      textAlign: TextAlign.right,
      style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.bold, color: AppTheme.textSecondary),
    ),
  );
}

/// The detailed scores of one box: a row of small stars per criterion of [criteria] (the contractor's four, or the customer's
/// four), each optional. Tapping the star already chosen clears the criterion, the only way back to "not scored" once one is set.
class ReviewCriteriaInput extends StatelessWidget {
  const ReviewCriteriaInput({super.key, required this.criteria, required this.scores, required this.onChanged});

  final List<ReviewCriterion> criteria;
  final Map<ReviewCriterion, double> scores;

  /// The criterion and its new score, or null when it was cleared.
  final void Function(ReviewCriterion criterion, double? score) onChanged;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        for (final ReviewCriterion criterion in criteria)
          Padding(
            key: ValueKey<String>('review-criterion-${criterion.name}'),
            padding: EdgeInsets.only(bottom: 6.h),
            child: Row(
              children: <Widget>[
                Expanded(child: Text(criterion.label, style: TextStyle(fontSize: 12.r, color: AppTheme.textPrimary))),
                StarInput(
                  value: scores[criterion] ?? 0,
                  size: 20.r,
                  onChanged: (double picked) => onChanged(criterion, scores[criterion] == picked ? null : picked),
                ),
              ],
            ),
          ),
      ],
    );
  }
}

/// [kReviewPledge] as a ticked box. On its own Material: a tile paints its ink on the nearest one, and a sheet's white box sat
/// between them — the tap left no ripple, and every open tripped Flutter's ListTile assertion in a debug build.
Widget reviewPledgeTile({required bool value, required ValueChanged<bool> onChanged}) {
  return Material(
    type: MaterialType.transparency,
    child: CheckboxListTile(
      value: value,
      onChanged: (bool? v) => onChanged(v ?? false),
      contentPadding: EdgeInsets.zero,
      controlAffinity: ListTileControlAffinity.leading,
      activeColor: AppTheme.accent,
      title: Text(
        kReviewPledge,
        textAlign: TextAlign.right,
        style: TextStyle(fontSize: 11.r, height: 1.6, color: AppTheme.textSecondary),
      ),
    ),
  );
}

/// «قيّم العميل»: the contractor's rating of the customer he worked for, the same shape as the customer's rating of a contractor
/// (the owner, 22 Nov 2026, «14-fix it»): the stars, the customer's four detailed scores ([ReviewCriterion.ofCustomer], each
/// optional), the words, and the confirmation. The review names nobody (F4 finds the customer). «أرسل التقييم» says what is missing
/// (a star, the confirmation) in the box rather than sending; a rating is published and final (the note says so). Pops with the
/// composed [RateModel], or with `null` if dismissed; [onSend] sends it from the box ([BoxSend]).
class CustomerReviewSheet extends StatefulWidget {
  const CustomerReviewSheet({super.key, required this.raterName, this.customerName = '', this.projectSummary = '', this.onSend});

  /// The contractor's own name, as the review is stamped locally; the server keeps its own.
  final String raterName;

  /// The customer's name as the door holds it (the project's poster, the chat's other side): «قيّم <name>» heads the box, and
  /// [kRateCustomerTitle] stands where it is empty. The review names nobody: this is only what the box says.
  final String customerName;

  /// A one-line excerpt of the project, as the customer's box names it ([ReviewComposerSheet.projectSummary]): the chip under the title.
  final String projectSummary;

  final BoxSend<RateModel>? onSend;

  @override
  State<CustomerReviewSheet> createState() => _CustomerReviewSheetState();
}

class _CustomerReviewSheetState extends State<CustomerReviewSheet> with SendsFromBox<CustomerReviewSheet> {
  final TextEditingController _body = TextEditingController();
  final Map<ReviewCriterion, double> _criteria = <ReviewCriterion, double>{};
  double _stars = 0;
  bool _sworn = false;

  /// Why the last tap on «أرسل التقييم» sent nothing ([reviewSendStopper]), drawn in the box above the button.
  String? _hint;

  @override
  void dispose() {
    _body.dispose();
    super.dispose();
  }

  void _send() {
    final String body = _body.text.trim();
    final String? why = reviewSendStopper(stars: _stars, sworn: _sworn, body: body);
    setState(() => _hint = why);
    if (why != null) return;
    sendFromBox(
      RateModel(
        rateAdderPhone: '',
        date: DateTime.now().toString(),
        rate: _stars,
        raterName: widget.raterName,
        body: body,
        criteria: Map<ReviewCriterion, double>.from(_criteria),
      ),
      widget.onSend,
    );
  }

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Padding(
        // Clear of the keyboard, which otherwise covers the field.
        padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom),
        child: Container(
          padding: EdgeInsets.all(16.r),
          decoration: BoxDecoration(
            color: AppTheme.card,
            borderRadius: BorderRadius.vertical(top: Radius.circular(20.r)),
          ),
          child: SafeArea(
            top: false,
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: <Widget>[
                  RatingBoxHeader(
                    title: rateCustomerBoxTitle(widget.customerName),
                    purpose: kRateCustomerPurpose,
                    projectSummary: widget.projectSummary,
                  ),
                  SizedBox(height: 16.h),
                  Center(
                    child: StarInput(
                      value: _stars,
                      onChanged: (double value) => setState(() {
                        _stars = value;
                        _hint = null;
                      }),
                    ),
                  ),
                  SizedBox(height: 6.h),
                  Center(
                    child: Text(
                      labelForScore(_stars),
                      style: TextStyle(fontSize: 13.r, fontWeight: FontWeight.bold, color: AppTheme.accent),
                    ),
                  ),
                  SizedBox(height: 16.h),
                  reviewSectionLabel(kReviewCriteriaLabel),
                  ReviewCriteriaInput(
                    criteria: ReviewCriterion.ofCustomer,
                    scores: _criteria,
                    onChanged: (ReviewCriterion criterion, double? score) => setState(() {
                      if (score == null) {
                        _criteria.remove(criterion);
                      } else {
                        _criteria[criterion] = score;
                      }
                    }),
                  ),
                  reviewStarsFarWarning(stars: _stars, details: _criteria),
                  SizedBox(height: 12.h),
                  reviewSectionLabel(kReviewWordsLabel),
                  TextField(
                    controller: _body,
                    maxLines: 4,
                    maxLength: kMaxReviewBodyChars,
                    inputFormatters: kReviewWordsFormatters,
                    textAlign: TextAlign.right,
                    textDirection: TextDirection.rtl,
                    style: TextStyle(fontSize: 13.r, height: 1.6),
                    decoration: InputDecoration(
                      hintText: kRateCustomerHint,
                      hintStyle: TextStyle(fontSize: 12.r, color: AppTheme.textFaint),
                      border: OutlineInputBorder(borderRadius: BorderRadius.circular(12.r)),
                    ),
                  ),
                  Text(
                    kRateCustomerNote,
                    textAlign: TextAlign.right,
                    style: TextStyle(fontSize: 11.r, height: 1.6, color: AppTheme.textSecondary),
                  ),
                  reviewPledgeTile(
                    value: _sworn,
                    onChanged: (bool value) => setState(() {
                      _sworn = value;
                      _hint = null;
                    }),
                  ),
                  SizedBox(height: 6.h),
                  reviewHintLine(_hint),
                  sendFailureLine(),
                  SizedBox(
                    height: 46.h,
                    child: ElevatedButton.icon(
                      onPressed: sending ? null : _send,
                      style: ElevatedButton.styleFrom(
                        elevation: 0,
                        backgroundColor: AppTheme.accent,
                        disabledBackgroundColor: AppTheme.accent,
                        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12.r)),
                      ),
                      icon: sending ? const SizedBox.shrink() : Icon(Icons.send, size: 17.r, color: Colors.white),
                      label: sendingFace(Text(
                        kRateCustomerSend,
                        style: TextStyle(fontSize: 14.r, color: Colors.white, fontWeight: FontWeight.bold),
                      )),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// "قيّم هذا المقاول" — stars, the detailed scores, and the words, in one pass.
///
/// Replaces two separate flows that produced two unrelated records: a slider
/// that stored a number with no text, and a dialog that stored text with no
/// number. Pops with the composed [RateModel], or with `null` if dismissed;
/// [onSend] sends it from the box ([BoxSend]).
class ReviewComposerSheet extends StatefulWidget {
  const ReviewComposerSheet({
    super.key,
    required this.contractorName,
    required this.raterPhone,
    required this.raterName,
    required this.raterImageUrl,
    required this.projectDate,
    this.projectSummary = '',
    this.onSend,
  });

  final BoxSend<RateModel>? onSend;

  final String contractorName;
  final String raterPhone;
  final String raterName;
  final String raterImageUrl;

  /// The project the reviewer hired this contractor for. Stamped onto the
  /// review, which is what marks it verified.
  final String projectDate;

  /// A one-line excerpt of that project, shown at the top of the sheet so the
  /// reviewer can see which job they are being asked about.
  final String projectSummary;

  @override
  State<ReviewComposerSheet> createState() => _ReviewComposerSheetState();
}

class _ReviewComposerSheetState extends State<ReviewComposerSheet> with SendsFromBox<ReviewComposerSheet> {
  final TextEditingController _body = TextEditingController();
  final Map<ReviewCriterion, double> _criteria = <ReviewCriterion, double>{};

  double _overall = 0;
  bool _sworn = false;

  @override
  void dispose() {
    _body.dispose();
    super.dispose();
  }

  /// Why the last tap on «أرسل التقييم» sent nothing, drawn INSIDE the box above the button (key 'rating-box-hint'). It was a
  /// snack on the page's messenger, which paints under this sheet: the tap did nothing anyone could see (the rating walk, 16 Nov).
  String? _hint;

  void _submit() {
    final String body = _body.text.trim();
    final String? why = reviewSendStopper(stars: _overall, sworn: _sworn, body: body);
    setState(() => _hint = why);
    if (why != null) return;

    sendFromBox(
      RateModel(
        rateAdderPhone: widget.raterPhone,
        date: DateTime.now().toString(),
        rate: _overall,
        raterName: widget.raterName,
        raterImageUrl: widget.raterImageUrl,
        body: body,
        criteria: Map<ReviewCriterion, double>.from(_criteria),
        projectDate: widget.projectDate,
      ),
      widget.onSend,
    );
  }

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Padding(
        // Lifts the sheet clear of the keyboard, which otherwise covers the
        // text field it exists to hold.
        padding: EdgeInsets.only(
          bottom: MediaQuery.of(context).viewInsets.bottom,
        ),
        child: Container(
          padding: EdgeInsets.all(16.r),
          decoration: BoxDecoration(
            color: AppTheme.card,
            borderRadius: BorderRadius.vertical(top: Radius.circular(20.r)),
          ),
          child: SafeArea(
            top: false,
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: <Widget>[
                  RatingBoxHeader(
                    title: rateContractorBoxTitle(widget.contractorName),
                    purpose: kRateContractorPurpose,
                    projectSummary: widget.projectSummary,
                  ),
                  SizedBox(height: 16.h),
                  Center(
                    child: StarInput(
                      value: _overall,
                      onChanged: (double value) => setState(() {
                        _overall = value;
                        _hint = null;
                      }),
                    ),
                  ),
                  SizedBox(height: 6.h),
                  Center(
                    child: Text(
                      labelForScore(_overall),
                      style: TextStyle(
                        fontSize: 13.r,
                        fontWeight: FontWeight.bold,
                        color: AppTheme.accent,
                      ),
                    ),
                  ),
                  SizedBox(height: 16.h),
                  reviewSectionLabel(kReviewCriteriaLabel),
                  ReviewCriteriaInput(
                    criteria: ReviewCriterion.ofContractor,
                    scores: _criteria,
                    onChanged: (ReviewCriterion criterion, double? score) => setState(() {
                      if (score == null) {
                        _criteria.remove(criterion);
                      } else {
                        _criteria[criterion] = score;
                      }
                    }),
                  ),
                  reviewStarsFarWarning(stars: _overall, details: _criteria),
                  SizedBox(height: 12.h),
                  reviewSectionLabel(kReviewWordsLabel),
                  TextField(
                    controller: _body,
                    maxLines: 5,
                    maxLength: kMaxReviewBodyChars,
                    inputFormatters: kReviewWordsFormatters,
                    textAlign: TextAlign.right,
                    textDirection: TextDirection.rtl,
                    style: TextStyle(fontSize: 13.r, height: 1.6),
                    decoration: InputDecoration(
                      hintText:
                          'ما الذي نفّذه لك؟ كيف كان الالتزام بالوقت والسعر؟',
                      hintStyle: TextStyle(
                        fontSize: 12.r,
                        color: AppTheme.textFaint,
                      ),
                      border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(12.r),
                      ),
                    ),
                  ),
                  // The note «يُنشر تقييمك ولا يمكن تعديله بعد الإرسال.» is the contractor's box's too ([CustomerReviewSheet]): the two project
                  // boxes are one shape, and a rating of a contractor is as published and final (the owner, 23 Nov 2026).
                  Text(
                    kRateCustomerNote,
                    textAlign: TextAlign.right,
                    style: TextStyle(fontSize: 11.r, height: 1.6, color: AppTheme.textSecondary),
                  ),
                  // [kReviewPledge]: a review is published under somebody else's name on a page they sell work from.
                  reviewPledgeTile(
                    value: _sworn,
                    onChanged: (bool value) => setState(() {
                      _sworn = value;
                      _hint = null;
                    }),
                  ),
                  SizedBox(height: 6.h),
                  reviewHintLine(_hint),
                  sendFailureLine(),
                  SizedBox(
                    height: 46.h,
                    child: ElevatedButton.icon(
                      onPressed: sending ? null : _submit,
                      style: ElevatedButton.styleFrom(
                        elevation: 0,
                        backgroundColor: AppTheme.accent,
                        disabledBackgroundColor: AppTheme.accent,
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12.r),
                        ),
                      ),
                      icon: sending ? const SizedBox.shrink() : Icon(Icons.send, size: 17.r, color: Colors.white),
                      label: sendingFace(Text(
                        'أرسل التقييم',
                        style: TextStyle(
                          fontSize: 14.r,
                          color: Colors.white,
                          fontWeight: FontWeight.bold,
                        ),
                      )),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// "رد على التقييم" — the one public answer of the person rated. It scrolls: on a small phone with large text and the keyboard
/// up, «نشر الرد» was below the screen's edge (the ratings audit, 16 Nov 2026). [onSend] sends it from the box ([BoxSend]).
class ReviewReplySheet extends StatefulWidget {
  const ReviewReplySheet({super.key, required this.review, this.maxChars = kMaxReviewReplyChars, this.onSend});

  final RateModel review;

  /// The most code points the answer may hold: 300 for a project's rating, 400 for a property's. The server counts code points,
  /// so the field stops there, whatever its own counter shows.
  final int maxChars;

  final BoxSend<String>? onSend;

  @override
  State<ReviewReplySheet> createState() => _ReviewReplySheetState();
}

class _ReviewReplySheetState extends State<ReviewReplySheet> with SendsFromBox<ReviewReplySheet> {
  final TextEditingController _reply = TextEditingController();

  @override
  void dispose() {
    _reply.dispose();
    super.dispose();
  }

  void _send() {
    final String text = _reply.text.trim();
    if (text.isEmpty) return;
    sendFromBox(text, widget.onSend);
  }

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Padding(
        padding: EdgeInsets.only(
          bottom: MediaQuery.of(context).viewInsets.bottom,
        ),
        child: Container(
          padding: EdgeInsets.all(16.r),
          decoration: BoxDecoration(
            color: AppTheme.card,
            borderRadius: BorderRadius.vertical(top: Radius.circular(20.r)),
          ),
          child: SafeArea(
            top: false,
            child: SingleChildScrollView(
              key: const ValueKey<String>('reply-sheet-scroll'),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: <Widget>[
                  Text(
                    ratingReplyTitle(widget.review),
                    textAlign: TextAlign.center,
                    style: AppTheme.title,
                  ),
                  // The stars it gave: a notice of a rating opens this box straight away (0458), often over a rating with no words.
                  SizedBox(height: 6.h),
                  Row(
                    key: const ValueKey<String>('reply-sheet-stars'),
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: <Widget>[
                      ReviewStars(rating: widget.review.rate, size: 16.r),
                      SizedBox(width: 6.w),
                      Text(
                        widget.review.rate.toStringAsFixed(1),
                        textDirection: TextDirection.ltr,
                        style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.bold, color: AppTheme.textSecondary),
                      ),
                    ],
                  ),
                  SizedBox(height: 6.h),
                  Text(
                    'يظهر ردك تحت التقييم لكل من يزور ملفك، ولا يمكن تعديله بعد '
                    'الإرسال.',
                    textAlign: TextAlign.center,
                    style: AppTheme.caption.copyWith(height: 1.6),
                  ),
                  SizedBox(height: 14.h),
                  if (widget.review.hasBody)
                    Container(
                      padding: EdgeInsets.all(10.r),
                      margin: EdgeInsets.only(bottom: 12.h),
                      decoration: BoxDecoration(
                        color: Colors.grey.shade100,
                        borderRadius: BorderRadius.circular(10.r),
                      ),
                      child: Text(
                        widget.review.body,
                        textAlign: TextAlign.right,
                        textDirection: TextDirection.rtl,
                        maxLines: 4,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          fontSize: 12.r,
                          height: 1.6,
                          color: AppTheme.textSecondary,
                        ),
                      ),
                    ),
                  TextField(
                    controller: _reply,
                    maxLines: 4,
                    maxLength: widget.maxChars,
                    inputFormatters: <TextInputFormatter>[CodePointLimit(widget.maxChars)],
                    autofocus: true,
                    readOnly: sending,
                    textAlign: TextAlign.right,
                    textDirection: TextDirection.rtl,
                    style: TextStyle(fontSize: 13.r, height: 1.6),
                    decoration: InputDecoration(
                      hintText: 'اشرح وجهة نظرك بهدوء — الردود الهادئة تُقنع.',
                      hintStyle:
                          TextStyle(fontSize: 12.r, color: AppTheme.textFaint),
                      border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(12.r),
                      ),
                    ),
                  ),
                  SizedBox(height: 6.h),
                  sendFailureLine(),
                  SizedBox(
                    height: 46.h,
                    child: ElevatedButton(
                      onPressed: sending ? null : _send,
                      style: ElevatedButton.styleFrom(
                        elevation: 0,
                        backgroundColor: AppTheme.accent,
                        disabledBackgroundColor: AppTheme.accent,
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12.r),
                        ),
                      ),
                      child: sendingFace(Text(
                        'نشر الرد',
                        style: TextStyle(
                          fontSize: 14.r,
                          color: Colors.white,
                          fontWeight: FontWeight.bold,
                        ),
                      )),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
