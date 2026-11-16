// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart' show ScrollCacheExtent;
import 'package:real_state/data/api/public_profile_api.dart' show ProfileDoor;
import 'package:real_state/ui/pages/public_profile_page.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/api/my_ratings_api.dart';
import 'package:real_state/data/models/rate__model.dart' show RateModel;
import 'package:real_state/logic/ratings_cubit/ratings_cubit.dart';
import 'package:real_state/shared.dart';
import 'package:real_state/styles/app_theme.dart';
import 'package:real_state/styles/motion.dart';
import 'package:real_state/ui/widgets/profile/profile_rating_card.dart' show ratingsCounted;
import 'package:real_state/ui/widgets/reads_again_when_shown.dart';
import 'package:real_state/ui/widgets/reviews/review_widgets.dart';

/// The words this page says.
const String kRatingsTitle = 'تقييماتي';
const String kRatingsAll = 'الكل';
const String kRatingsNone = 'لا توجد تقييمات بعد';
const String kRatingsOverall = 'التقييم العام';
const String kRatingsMore = 'عرض المزيد';
const String kRatingsRetry = 'إعادة المحاولة';
const String kRatingReplyDone = 'تم نشر ردك';
const String kRatingYourReply = 'ردّك';
/// Over the projects tab's criteria summary (owner, 14 Nov 2026: the contractor page's «الالتزام بالمواعيد» and the rest move here).
const String kRatingsCriteriaTitle = 'تفاصيل تقييم المشاريع';

/// Every rating the account was given, of all three kinds (S-R; owner, 12 Nov 2026): the rating card on the profile and the notice of
/// a rating open it. The combined rating is on top, a tab for each kind with its own count and average (an empty one says so; it is
/// never hidden), and under them the ratings newest first, a page at a time. The account answers each rating once, under it.
class RatingsPage extends StatelessWidget {
  const RatingsPage({super.key, this.store, this.seed, this.title = kRatingsTitle, this.readOnly = false, this.replyLabel = kRatingYourReply,
      this.replierImageUrl = '', this.focusId});

  /// What the page reads and answers through; the API unless a test hands it another.
  final MyRatingsStore? store;

  /// The account's own counts, if the profile already holds them: drawn until the first page answers.
  final RatingsSummary? seed;

  /// The bar's title: «تقييماتي» on the account's own page, the person's name on a public one (S-C1).
  final String title;

  /// A public profile's ratings (S-C1): the same page with no button to answer, and the answers already given drawn under
  /// [replyLabel] (the person's own words, which the public contractor page showed before this page existed).
  final bool readOnly;
  final String replyLabel;

  /// The photo of the person these ratings are of, drawn beside each of their answers at the end of the rating's thread (owner,
  /// 14 Nov 2026: a Facebook-style reply under the rating): the account's own on its own page, the person's on a public one.
  final String replierImageUrl;

  /// The rating a notice of one names (0458; the owner, 15 Nov 2026: «when a user get a rating show them a notifcation and a
  /// banner with reply to this notifcation»): the page looks for it in «الكل» ([RatingsCubit.seek]), draws it marked and in view,
  /// and opens the box to answer it while it may still be answered — a tap on the notice, its push or its banner is how a rating
  /// is answered from its notice. One that is not there is said so ([kRatingGone]). Null: the page as the rating card opens it.
  final String? focusId;

  @override
  Widget build(BuildContext context) {
    return BlocProvider<RatingsCubit>(
      create: (_) => RatingsCubit(store ?? MyRatingsApi.fromEnvironment(), seed: seed)..open(),
      child: _RatingsView(title: title, readOnly: readOnly, replyLabel: replyLabel, replierImageUrl: replierImageUrl, focusId: focusId),
    );
  }
}

/// The box to answer [item], and the answer sent: from the rating's own button, and from a notice of it (0458). Nothing for a
/// rating that is answered already, whose answer is on its way, or whose kind has no way to answer.
Future<void> answerRating(BuildContext context, RatingItem item) async {
  final RatingsCubit cubit = context.read<RatingsCubit>();
  final int? max = item.kind.replyMax;
  if (max == null || !item.canReply || cubit.state.replying.contains('${item.kind.wire}/${item.id}')) return;
  // Sent from the box, which keeps the words until the reply is published (the ratings audit, 16 Nov 2026).
  bool published = false;
  Future<String?>? out;
  await showModalBottomSheet<String>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true, // a tall box at the largest text stops below the status bar (the rating walk, 16 Nov)
    backgroundColor: Colors.transparent,
    builder: (_) => ReviewReplySheet(
      review: item.toRateModel(),
      maxChars: max,
      onSend: (String text) => out = () async {
        final ({bool done, String? retry}) sent = await cubit.replyFromBox(item, text);
        published = sent.done;
        return sent.retry;
      }(),
    ),
  );
  // What the send did, however the box closed: a box swiped away while its send was out still ends in its answer.
  if (out != null) await out;
  if (published && context.mounted) showDoneToast(kRatingReplyDone, context);
}

class _RatingsView extends StatefulWidget {
  const _RatingsView({required this.title, required this.readOnly, required this.replyLabel, required this.replierImageUrl, this.focusId});

  final String title;
  final bool readOnly;
  final String replyLabel;
  final String replierImageUrl;
  final String? focusId;

  @override
  State<_RatingsView> createState() => _RatingsViewState();
}

class _RatingsViewState extends State<_RatingsView> with ReadsAgainWhenShown<_RatingsView> {
  /// Shown again (a rater's page opened from here closed): the shown tab's first page read again, quietly.
  @override
  Future<void> readAgain() => context.read<RatingsCubit>().refresh(quiet: true);

  /// The rating a notice named, once found ([RatingsPage.focusId]).
  String? _focused;
  final GlobalKey _focusKey = GlobalKey(debugLabel: 'rating-focused');

  /// While the named rating is looked for and brought into view, every tile read so far is built (a list builds only what is near
  /// the screen, and a tile not built cannot be scrolled to): at most [RatingsCubit.seek]'s five pages, and only until then.
  bool _seeking = false;

  @override
  void initState() {
    super.initState();
    final String? id = widget.focusId;
    if (id != null && id.isNotEmpty) {
      _seeking = true;
      WidgetsBinding.instance.addPostFrameCallback((_) => _seek(id));
    }
  }

  Future<void> _seek(String id) async {
    if (!mounted) return;
    final ({RatingItem? item, bool ended}) found = await context.read<RatingsCubit>().seek(id);
    if (!mounted) return;
    final RatingItem? item = found.item;
    if (item == null) {
      setState(() => _seeking = false);
      if (found.ended) showAlertToast(kRatingGone, context);
      return;
    }
    setState(() => _focused = item.id);
    await WidgetsBinding.instance.endOfFrame;
    if (!mounted) return;
    final BuildContext? tile = _focusKey.currentContext;
    if (tile != null && tile.mounted) await Scrollable.ensureVisible(tile, duration: AppMotion.medium, alignment: 0.05);
    if (!mounted) return;
    setState(() => _seeking = false);
    if (widget.readOnly) return;
    // The item as the page holds it now: an answer that landed meanwhile (another device) is drawn, and no box opens on it.
    final RatingItem now = context.read<RatingsCubit>().state.current.items.firstWhere((RatingItem i) => i.id == item.id, orElse: () => item);
    if (now.canReply) await answerRating(context, now);
  }

  @override
  Widget build(BuildContext context) {
    return BlocConsumer<RatingsCubit, RatingsState>(
      listenWhen: (RatingsState a, RatingsState b) => a.errors != b.errors,
      listener: (BuildContext context, RatingsState state) {
        final String? say = state.error;
        if (say != null) showAlertToast(say, context);
      },
      builder: (BuildContext context, RatingsState state) {
        final RatingsCubit cubit = context.read<RatingsCubit>();
        final RatingsSummary summary = state.summary ?? RatingsSummary.empty;
        final RatingsTab tab = state.current;
        return Scaffold(
          backgroundColor: AppTheme.surface,
          appBar: AppTheme.appBar(context, widget.title),
          body: RefreshIndicator(
            onRefresh: cubit.refresh,
            child: ListView(
              physics: const AlwaysScrollableScrollPhysics(),
              scrollCacheExtent: _seeking ? const ScrollCacheExtent.pixels(100000) : null,
              padding: EdgeInsets.fromLTRB(14.w, 12.h, 14.w, 24.h),
              children: <Widget>[
                RatingsOverallCard(rating: summary.overall),
                SizedBox(height: 12.h),
                _Tabs(summary: summary, selected: state.tab, onSelect: cubit.select),
                if (state.tab != null) ...<Widget>[
                  SizedBox(height: 10.h),
                  _KindLine(kind: state.tab!, rating: summary.of(state.tab)),
                ],
                SizedBox(height: 12.h),
                if (tab.failed)
                  _Retry(onTap: cubit.refresh)
                else if (!tab.loaded)
                  Padding(
                    padding: EdgeInsets.symmetric(vertical: 24.h),
                    child: const Center(child: CircularProgressIndicator(strokeWidth: 2)),
                  )
                else if (tab.items.isEmpty)
                  // The combined tab with nothing in it is already said by the card on top; a kind with nothing in it says so itself.
                  (state.tab == null ? const SizedBox.shrink() : _EmptyLine(text: state.tab!.emptyLine))
                else ...<Widget>[
                  // The projects tab: each criterion averaged over the project ratings in hand, as the contractor page drew it.
                  if (state.tab == RatingKind.project && tab.items.any((RatingItem i) => i.criteria.isNotEmpty))
                    _CriteriaSummary(items: tab.items),
                  for (final RatingItem item in tab.items) _RatingTile(
                        key: item.id == _focused ? _focusKey : null,
                        item: item,
                        focused: item.id == _focused,
                        replying: state.replying.contains('${item.kind.wire}/${item.id}'),
                        readOnly: widget.readOnly,
                        replyLabel: widget.replyLabel,
                        replierImageUrl: widget.replierImageUrl,
                      ),
                  if (tab.next != null)
                    Padding(
                      padding: EdgeInsets.only(top: 4.h),
                      child: Center(
                        child: tab.loadingMore
                            ? SizedBox(width: 24.r, height: 24.r, child: const CircularProgressIndicator(strokeWidth: 2))
                            : OutlinedButton(onPressed: cubit.more, child: const Text(kRatingsMore)),
                      ),
                    ),
                ],
              ],
            ),
          ),
        );
      },
    );
  }
}

/// The number: the combined average with its stars and how many ratings it is made of, or the line that there are none.
/// The combined rating, as the account's own page and every public profile draw it (S-C1: the same card for everybody).
class RatingsOverallCard extends StatelessWidget {
  const RatingsOverallCard({super.key, required this.rating});

  final KindRating rating;

  @override
  Widget build(BuildContext context) {
    final double? avg = rating.avg;
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 16.w, vertical: 16.h),
      decoration: BoxDecoration(
        color: AppTheme.card,
        borderRadius: BorderRadius.circular(14.r),
        border: Border.all(color: AppTheme.border),
      ),
      child: rating.count == 0 || avg == null
          ? Center(
              child: Text(kRatingsNone, style: TextStyle(fontSize: 14.r, color: AppTheme.textSecondary, fontWeight: FontWeight.w600)),
            )
          : Row(
              children: <Widget>[
                Text(
                  avg.toStringAsFixed(1),
                  textDirection: TextDirection.ltr,
                  style: TextStyle(fontSize: 34.r, fontWeight: FontWeight.bold, color: AppTheme.textPrimary),
                ),
                SizedBox(width: 12.w),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: <Widget>[
                      Text(kRatingsOverall, style: TextStyle(fontSize: 13.r, fontWeight: FontWeight.bold, color: AppTheme.textPrimary)),
                      SizedBox(height: 4.h),
                      ReviewStars(rating: avg, size: 16.r),
                      SizedBox(height: 4.h),
                      Text('من ${ratingsCounted(rating.count, afterPreposition: true)}', style: TextStyle(fontSize: 12.r, color: AppTheme.textSecondary)),
                    ],
                  ),
                ),
              ],
            ),
    );
  }
}

/// «الكل» and one tab for each kind, each with its count.
class _Tabs extends StatelessWidget {
  const _Tabs({required this.summary, required this.selected, required this.onSelect});

  final RatingsSummary summary;
  final RatingKind? selected;
  final void Function(RatingKind? kind) onSelect;

  @override
  Widget build(BuildContext context) {
    return Wrap(
      spacing: 8.w,
      runSpacing: 6.h,
      children: <Widget>[
        for (final RatingKind? kind in <RatingKind?>[null, ...RatingKind.values])
          ChoiceChip(
            key: ValueKey<String>('ratings-tab-${kind?.wire ?? 'all'}'),
            label: Text('${kind?.plural ?? kRatingsAll} (${summary.of(kind).count})', style: TextStyle(fontSize: 12.r)),
            selected: selected == kind,
            onSelected: (_) => onSelect(kind),
          ),
      ],
    );
  }
}

/// Under a kind's tab: that kind's own average and count.
class _KindLine extends StatelessWidget {
  const _KindLine({required this.kind, required this.rating});

  final RatingKind kind;
  final KindRating rating;

  @override
  Widget build(BuildContext context) {
    final double? avg = rating.avg;
    if (rating.count == 0 || avg == null) return const SizedBox.shrink();
    return Row(
      children: <Widget>[
        ReviewStars(rating: avg, size: 14.r),
        SizedBox(width: 6.w),
        Text(avg.toStringAsFixed(1), textDirection: TextDirection.ltr, style: TextStyle(fontSize: 13.r, fontWeight: FontWeight.bold, color: AppTheme.textPrimary)),
        SizedBox(width: 6.w),
        // Shortened, never past the edge: on a small phone with large text it ran 47 to 177 px over (the ratings audit, 16 Nov 2026).
        Flexible(
          child: Text(
            '${kind.ratingOf} · ${rating.count}',
            key: const ValueKey<String>('rating-kind-line-label'),
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(fontSize: 12.r, color: AppTheme.textSecondary),
          ),
        ),
      ],
    );
  }
}

/// «تفاصيل تقييم المشاريع»: the shared per-criterion bars, over the project ratings this tab holds.
class _CriteriaSummary extends StatelessWidget {
  const _CriteriaSummary({required this.items});

  final List<RatingItem> items;

  @override
  Widget build(BuildContext context) {
    return Column(
      key: const ValueKey<String>('ratings-criteria-summary'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        Padding(
          padding: EdgeInsets.only(bottom: 6.h),
          child: Text(kRatingsCriteriaTitle, style: TextStyle(fontSize: 13.r, fontWeight: FontWeight.bold, color: AppTheme.textPrimary)),
        ),
        ReviewCriteriaSummary(reviews: <RateModel>[for (final RatingItem i in items) i.toRateModel()]),
      ],
    );
  }
}

class _EmptyLine extends StatelessWidget {
  const _EmptyLine({required this.text});

  final String text;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.symmetric(vertical: 24.h),
      child: Center(child: Text(text, style: TextStyle(fontSize: 13.r, color: AppTheme.textSecondary))),
    );
  }
}

class _Retry extends StatelessWidget {
  const _Retry({required this.onTap});

  final Future<void> Function() onTap;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.symmetric(vertical: 24.h),
      child: Column(
        children: <Widget>[
          Text(kRatingsLoadFailed, style: TextStyle(fontSize: 13.r, color: AppTheme.textSecondary)),
          SizedBox(height: 8.h),
          OutlinedButton(onPressed: onTap, child: const Text(kRatingsRetry)),
        ],
      ),
    );
  }
}

/// One rating: the shared review tile, which says what it is of (the kind and the title) beside the stars, and, under it, the account's
/// answer or the button to write it. [focused]: the one a notice named (0458), marked so the eye finds it.
class _RatingTile extends StatelessWidget {
  const _RatingTile({super.key, required this.item, required this.replying, required this.readOnly, required this.replyLabel, this.replierImageUrl = '',
      this.focused = false});

  final RatingItem item;
  final bool replying;
  final bool readOnly;
  final String replyLabel;
  final String replierImageUrl;
  final bool focused;

  @override
  Widget build(BuildContext context) {
    // What was rated is the tile's own top line, beside the stars (the owner's «B», 15 Nov 2026).
    final Widget tile = ReviewTile(
      review: item.toRateModel(),
      kindLabel: item.kind.single,
      title: item.title,
      reportable: false,
      replyLabel: replyLabel,
      replierImageUrl: replierImageUrl,
      onReply: !readOnly && item.canReply && !replying ? () => answerRating(context, item) : null,
      // The rater's avatar opens the rater's public profile, reached through this rating (S-C1, the door `by-review`).
      onRaterTap: () => Navigator.of(context).push(MaterialPageRoute<void>(
        builder: (_) => PublicProfilePage(door: ProfileDoor.review, thing: item.id),
      )),
    );
    if (!focused) return tile;
    return Container(
      key: const ValueKey<String>('rating-focused'),
      margin: EdgeInsets.only(bottom: 6.h),
      padding: EdgeInsets.fromLTRB(8.w, 8.h, 8.w, 0),
      decoration: BoxDecoration(
        color: AppTheme.tint.withValues(alpha: 0.35),
        borderRadius: BorderRadius.circular(14.r),
        border: Border.all(color: AppTheme.accent.withValues(alpha: 0.6), width: 1.2),
      ),
      child: tile,
    );
  }
}
