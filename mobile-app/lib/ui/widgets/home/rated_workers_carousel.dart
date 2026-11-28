// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/idea_model.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:real_state/styles/app_theme.dart';
import 'package:real_state/ui/pages/each_worker_page.dart';
import 'package:real_state/ui/widgets/card_text_growth.dart';
import 'package:real_state/ui/widgets/home/animations.dart';
import 'package:real_state/ui/widgets/home/home_style.dart';
import 'package:real_state/ui/widgets/home/remote_image.dart';
import 'package:real_state/ui/widgets/home/section_header.dart';
import 'package:real_state/ui/widgets/request/reputation_badge.dart';
import 'package:real_state/ui/widgets/request/save_contractor_button.dart';
import 'package:real_state/ui/widgets/badges/official_badge.dart';


/// The whole "الأفضل تقييمًا" block — divider, heading and carousel.
///
/// Renders **nothing** until at least one contractor carries a rating.
///
/// The section used to be unconditional, so when the ranking was empty the
/// heading still promised "مقاولون حصلوا على أعلى التقييمات" above a
/// placeholder saying there were none. That is the worst of both: it takes up
/// the space, and it advertises that the app has no ratings.
///
/// Empty is now the expected state rather than a fault. Every review written
/// before [EachWorkerPage]'s `canReview` gate existed has been cleared, because
/// the build that produced them let any customer rate any contractor without
/// hiring them — so the scores ranked people on nothing. A rating means "a
/// customer who accepted this contractor's offer said this" or it means
/// nothing, and until one exists there is nothing honest to show.
///
/// Nothing here needs changing when that day comes: the section reappears on
/// its own the moment the query behind `workersByRating` returns a row.
class RatedWorkersSection extends StatelessWidget {
  const RatedWorkersSection({super.key, this.onSeeMore, this.onBrowse});

  final VoidCallback? onSeeMore;
  final VoidCallback? onBrowse;

  @override
  Widget build(BuildContext context) {
    return BlocBuilder<UsersCubit, UserStates>(
      buildWhen: (previous, current) => current is WorkersByRatingStates,
      builder: (context, current) {
        // Hidden while loading too, not just when empty. Showing a skeleton
        // first would make the heading appear and then vanish on every cold
        // start for as long as there are no ratings, which reads as a bug.
        // The list held, not the cubit's state ([UsersCubit.heldRated]).
        final WorkersByRatingStates? states = context.read<UsersCubit>().heldRated;
        if (states == null) return const SizedBox.shrink();
        if (states.workersByRating.isEmpty) return const SizedBox.shrink();

        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const SectionDivider(),
            SectionHeader(
              title: 'الأفضل تقييمًا',
              subtitle: 'مقاولون حصلوا على أعلى التقييمات',
              icon: Icons.workspace_premium_outlined,
              onSeeMore: onSeeMore,
            ),
            RatedWorkersCarousel(onBrowse: onBrowse),
          ],
        );
      },
    );
  }
}
/// "الأفضل تقييمًا" carousel.
///
/// This used to hand [ContractorCard] — a full-width *list row* — a 250dp box
/// and a tight 210dp height, which produced the two things that made the
/// section look broken:
///
///  * the row's content is ~110dp tall and sits at the top of a box forced to
///    210dp, so every card had a third of its face left blank;
///  * inside 250dp the row's `Expanded` name column, `Spacer`, rating pill and
///    heart competed for ~78dp, so the contractor's name was ellipsised to
///    three or four characters while the rating pill kept its full width.
///
/// The list row is right for a list and stays there. A carousel card is a
/// different object: a poster, read at a glance, two-and-a-bit to a screen. So
/// this is a purpose-built card that leads with the contractor's own work,
/// then says who they are, how they are rated, and where — and it prints
/// *where in the ranking* the card sits, which is the one thing this section is
/// about and the old card never showed.
/// How much the rated-contractor card grows for each whole step of text size above the default,
/// in design units: measured on the app's own font, at 360 and 411.
const double kRatedCardGrowth = 60;

class RatedWorkersCarousel extends StatelessWidget {
  const RatedWorkersCarousel({super.key, this.onBrowse});

  /// Optional call to action shown when no contractor is available yet.
  final VoidCallback? onBrowse;

  /// Narrow enough that the next card always peeks in, which is what tells
  /// someone the row scrolls. The old 250dp card showed one and a half.
  static double get cardWidth => 170.w;

  /// Grows with the phone's text size, by [kRatedCardGrowth] a step: fixed at 200, the card
  /// overflowed 16px at the largest size, and the name's second line was clipped from 1.5 (rev22's
  /// O-1 on HOME-LARGE-TEXT, on Mokawlon_Phone).
  static double cardHeight(BuildContext context) => 200.h + cardTextGrowth(context, kRatedCardGrowth.h);

  @override
  Widget build(BuildContext context) {
    return BlocBuilder<UsersCubit, UserStates>(
      buildWhen: (previous, current) => current is WorkersByRatingStates,
      builder: (context, current) {
        // The list held, not the cubit's state ([UsersCubit.heldRated]).
        final WorkersByRatingStates? states = context.read<UsersCubit>().heldRated;
        if (states == null) {
          return SkeletonCarousel(height: cardHeight(context), itemWidth: cardWidth);
        }

        final List<UserModel> workers = states.workersByRating;
        if (workers.isEmpty) {
          return SectionPlaceholder(
            height: cardHeight(context),
            message: 'لا يوجد مقاولون لعرضهم حاليًا',
            icon: Icons.engineering_outlined,
            actionText: onBrowse == null ? null : 'تصفح الخدمات',
            onAction: onBrowse,
          );
        }

        return SizedBox(
          height: cardHeight(context),
          child: ListView.separated(
            // Not reversed: RTL already lays this out from the right. See `locale:` in main.dart.
            scrollDirection: Axis.horizontal,
            padding: EdgeInsets.symmetric(horizontal: HomeStyle.pagePaddingH),
            itemCount: workers.length,
            separatorBuilder: (ctx, idx) => SizedBox(width: 12.w),
            itemBuilder: (ctx, idx) => EntranceAnimation(
              index: idx,
              // The query behind `workersByRating` is ordered by rating, so a
              // card's position in this row *is* its rank. Printing it is
              // honest, and it is what the heading promises.
              child: _RatedWorkerCard(worker: workers[idx], rank: idx + 1),
            ),
          ),
        );
      },
    );
  }
}

class _RatedWorkerCard extends StatelessWidget {
  const _RatedWorkerCard({required this.worker, required this.rank});

  final UserModel worker;

  /// 1-based position in the ranking.
  final int rank;

  /// The band of work photos across the top.
  static double get _stripHeight => 62.h;

  /// Card padding on the text side. The strip is deliberately full-bleed.
  static double get _padH => 10.w;

  static const Color _gold = Color(0xFFE8A33D);

  /// Open to guests, for the reasons set out on the same tap handler in
  /// `workers_page.dart`. This one mattered most of the four: it is the first
  /// row of contractors on the home screen, so it was the first thing a
  /// visitor tapped and the first wall they met.
  void _open(BuildContext context) {
    Navigator.of(context).push(
      MaterialPageRoute<void>(builder: (ctx) => EachWorkerPage(worker: worker)),
    );
  }

  @override
  Widget build(BuildContext context) {
    // The contractor's own published work, newest first — the same list the
    // idea gallery is built from, so these photos are usually already on disk
    // by the time this row is reached and cost nothing to draw again.
    final List<IdeaPhoto> portfolio = IdeaPhoto.fromContractor(worker);
    // The card's stars: the overall and every rating it is made of (owner, 15 Nov 2026; reputation_badge.dart's cardStarsOf). The
    // count read `assessments.length` before, which the API never fills, so it never showed.
    final CardStars stars = cardStarsOf(worker);

    return SizedBox(
      width: RatedWorkersCarousel.cardWidth,
      child: Stack(
        children: <Widget>[
          PressableCard(
            onTap: () => _open(context),
            child: Container(
              // Clipped, so the strip takes the card's top corners.
              clipBehavior: Clip.antiAlias,
              decoration: AppTheme.cardDecoration,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: <Widget>[
                  _strip(portfolio),
                  Padding(
                    padding: EdgeInsets.fromLTRB(_padH, 7.h, _padH, 0),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: <Widget>[
                        _identity(context),
                        SizedBox(height: 5.h),
                        _stars(stars.rating, stars.overall ? stars.count : 0),
                        if (worker.location.trim().isNotEmpty) ...<Widget>[
                          SizedBox(height: 4.h),
                          _place(),
                        ],
                      ],
                    ),
                  ),
                  // Whatever slack the card has left lands here, so the trade
                  // chips sit on the same line across every card in the row
                  // however long the name above them ran.
                  const Spacer(),
                  Padding(
                    padding: EdgeInsets.fromLTRB(_padH, 0, _padH, 10.h),
                    child: _footer(),
                  ),
                ],
              ),
            ),
          ),
          // Outside the card's own tap target, so saving does not also open
          // the profile.
          PositionedDirectional(
            top: 0,
            end: 0,
            child: SaveContractorButton(
              contractor: worker,
              size: 16.r,
              // White reads on a photo; on the tinted no-work band it would
              // disappear.
              onDark: portfolio.isNotEmpty,
            ),
          ),
        ],
      ),
    );
  }

  /// Up to three of the contractor's own photographs, edge to edge.
  ///
  /// This is the evidence behind the rating, and it is the reason to look at
  /// one card rather than another. A contractor with nothing published gets a
  /// tinted band instead — not a grey box, which reads as an image that failed
  /// to load rather than as a portfolio that is empty.
  Widget _strip(List<IdeaPhoto> portfolio) {
    if (portfolio.isEmpty) {
      return SizedBox(
        height: _stripHeight,
        child: Stack(
          children: <Widget>[
            Positioned.fill(
              child: DecoratedBox(
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    colors: <Color>[
                      AppTheme.tint.withValues(alpha: 0.85),
                      AppTheme.tint.withValues(alpha: 0.30),
                    ],
                  ),
                ),
                child: Center(
                  child: Icon(
                    Icons.engineering_outlined,
                    size: 24.r,
                    color: AppTheme.accent.withValues(alpha: 0.35),
                  ),
                ),
              ),
            ),
            PositionedDirectional(top: 6.h, start: 6.w, child: _rankBadge()),
          ],
        ),
      );
    }

    final List<IdeaPhoto> shown = portfolio.take(3).toList();
    final int extra = portfolio.length - shown.length;
    // Each tile asks the image ladder for its own share of the width, not the
    // card's — three tiles at 56dp pull the thumbnail rung instead of three
    // copies of a card-width image.
    final double tileWidth = RatedWorkersCarousel.cardWidth / shown.length;

    return SizedBox(
      height: _stripHeight,
      child: Stack(
        children: <Widget>[
          Row(
            children: <Widget>[
              for (int i = 0; i < shown.length; i++) ...<Widget>[
                // A hairline of card between tiles, so three photographs of
                // the same beige wall still read as three.
                if (i > 0) SizedBox(width: 1.5.w),
                Expanded(
                  child: _tile(
                    shown[i],
                    tileWidth,
                    // The overflow count goes on the last tile, where a
                    // gallery always puts it.
                    more: i == shown.length - 1 ? extra : 0,
                  ),
                ),
              ],
            ],
          ),
          PositionedDirectional(top: 6.h, start: 6.w, child: _rankBadge()),
        ],
      ),
    );
  }

  Widget _tile(IdeaPhoto photo, double width, {required int more}) {
    return Stack(
      fit: StackFit.expand,
      children: <Widget>[
        RemoteImage(
          url: photo.imageUrl,
          width: width,
          height: _stripHeight,
          backgroundColor: AppTheme.tint,
        ),
        // A photograph can be any colour, and the badges, the "+N" and the
        // avatar's white ring all sit on top of one. The scrim is what keeps
        // them legible over a bright sky or a pale wall.
        DecoratedBox(
          decoration: BoxDecoration(
            gradient: LinearGradient(
              begin: Alignment.topCenter,
              end: Alignment.bottomCenter,
              stops: const <double>[0, 0.5, 1],
              colors: <Color>[
                Colors.black.withValues(alpha: 0.26),
                Colors.black.withValues(alpha: 0.03),
                Colors.black.withValues(alpha: 0.24),
              ],
            ),
          ),
        ),
        if (more > 0)
          ColoredBox(
            color: Colors.black.withValues(alpha: 0.45),
            child: Center(
              child: Text(
                '+$more',
                textDirection: TextDirection.ltr,
                style: TextStyle(
                  fontSize: 13.r,
                  height: 1.1,
                  fontWeight: FontWeight.bold,
                  color: Colors.white,
                ),
              ),
            ),
          ),
      ],
    );
  }

  Widget _avatar() {
    final _RankPalette palette = _RankPalette.of(rank);
    return Container(
      padding: EdgeInsets.all(2.r),
      decoration: BoxDecoration(
        color: Colors.white,
        shape: BoxShape.circle,
        // The podium colour again, as a ring: the same information as the
        // badge, read without looking at a number.
        border: Border.all(color: palette.ring, width: 1.6),
        boxShadow: <BoxShadow>[
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.14),
            blurRadius: 6,
            offset: const Offset(0, 2),
          ),
        ],
      ),
      child: RemoteAvatar(
        url: worker.imageUrl,
        radius: 16.r,
        backgroundColor: AppTheme.tint,
        fallbackAsset: kContractorPictureAsset,
      ),
    );
  }

  Widget _rankBadge() {
    final _RankPalette palette = _RankPalette.of(rank);
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 7.w, vertical: 3.h),
      decoration: BoxDecoration(
        color: palette.background,
        borderRadius: BorderRadius.circular(20.r),
        border: Border.all(color: palette.border),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          if (rank <= 3) ...<Widget>[
            Icon(Icons.emoji_events, size: 10.r, color: palette.foreground),
            SizedBox(width: 3.w),
          ],
          Text(
            '$rank',
            textDirection: TextDirection.ltr,
            style: TextStyle(
              fontSize: 10.r,
              height: 1.1,
              fontWeight: FontWeight.bold,
              color: palette.foreground,
            ),
          ),
        ],
      ),
    );
  }

  /// Avatar and name, side by side under the strip.
  ///
  /// The avatar deliberately does *not* overlap the photos above it. It is
  /// wider than a tile, and hung over the strip's corner it hid one of the
  /// three photographs completely — the newest one, since RTL lays the row out
  /// from that edge. The work is the point of the strip; covering a third of it
  /// with a face is the wrong trade.
  Widget _identity(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.center,
      children: <Widget>[
        _avatar(),
        SizedBox(width: 7.w),
        Expanded(child: _name(context)),
      ],
    );
  }

  /// Two lines, always — a fixed block, so the rows under it line up from card
  /// to card whether the name ran to one line or two.
  ///
  /// The platform's seal stands BESIDE the name, not inside it: it was the last span of a two-line, ellipsized rich text, and a name that
  /// filled two lines never painted it (the widget stood in the tree and read 14 wide, while its painted rect was NaN; pathwalk R5 A4,
  /// REVIEW S1). Here the name takes the room the seal leaves, gives way with its ellipsis, and the seal is always placed, level with the
  /// name's first line.
  Widget _name(BuildContext context) {
    const double fontSize = 12.5, lineHeight = 1.25;
    final double side = 14.r;
    // The first line's height at the phone's text size, so the seal is centred on it whatever the size.
    final double firstLine = MediaQuery.textScalerOf(context).scale(fontSize.r) * lineHeight;
    return SizedBox(
      // Two lines at the phone's text size, not at the default's.
      height: 31.h + cardTextGrowth(context, 40.h),
      width: double.infinity,
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Flexible(
            child: Text(
              worker.name,
              textAlign: TextAlign.start,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: fontSize.r,
                height: lineHeight,
                fontWeight: FontWeight.bold,
                color: AppTheme.textPrimary,
              ),
            ),
          ),
          if (worker.isVerified)
            Padding(
              padding: EdgeInsetsDirectional.only(start: 3.w, top: firstLine > side ? (firstLine - side) / 2 : 0),
              // 14.r, not the tick's 12: the logo is 0.58 of the side, and below 14.r the handshake blurs.
              child: OfficialBadge(OfficialMark.mokawlon, key: const ValueKey<String>('ratedCardMokawlon'), size: side, labelled: false),
            ),
        ],
      ),
    );
  }

  /// The rating drawn as stars, not as a number in a pill.
  ///
  /// This is the section's whole subject, and "4.6" in a chip carries the same
  /// weight as every other chip on the feed. Five glyphs are read without being
  /// parsed, and the count beside them is what separates a real 5.0 from one
  /// person's opinion.
  Widget _stars(double? rating, int count) {
    if (rating == null) {
      return Text(
        'لا يوجد تقييم بعد',
        style: TextStyle(fontSize: 10.5.r, color: AppTheme.textFaint),
      );
    }

    return Row(
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        for (int i = 0; i < 5; i++)
          Icon(
            rating >= i + 0.75
                ? Icons.star
                : (rating >= i + 0.25 ? Icons.star_half : Icons.star_border),
            size: 11.r,
            color: rating >= i + 0.25 ? _gold : AppTheme.border,
          ),
        SizedBox(width: 4.w),
        Text(
          rating.toStringAsFixed(1),
          textDirection: TextDirection.ltr,
          style: TextStyle(
            fontSize: 11.r,
            fontWeight: FontWeight.bold,
            color: AppTheme.textPrimary,
          ),
        ),
        if (count > 0) ...<Widget>[
          SizedBox(width: 3.w),
          Text(
            '($count)',
            textDirection: TextDirection.ltr,
            style: TextStyle(fontSize: 9.5.r, color: AppTheme.textFaint),
          ),
        ],
      ],
    );
  }

  Widget _place() {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        Icon(Icons.place_outlined, size: 11.r, color: AppTheme.textFaint),
        SizedBox(width: 3.w),
        Flexible(
          child: Text(
            worker.location,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(fontSize: 10.5.r, color: AppTheme.textSecondary),
          ),
        ),
      ],
    );
  }

  /// One trade and a "+N", or the unavailable notice — which outranks it.
  ///
  /// Same rule as the list card: an "available" badge on every card is
  /// decoration, but a customer about to tap does need telling which
  /// contractors are not taking work.
  Widget _footer() {
    if (!worker.isAvailable) {
      const Color amber = Color(0xFFB07A05);
      return _chip(
        label: 'غير متاح حاليًا',
        icon: Icons.event_busy_outlined,
        foreground: amber,
        background: amber.withValues(alpha: 0.10),
      );
    }

    final List<String> trades = worker.services
        .map((dynamic e) => e.toString().trim())
        .where((String e) => e.isNotEmpty)
        .toList();

    if (trades.isEmpty) {
      // Nothing worth a chip. Left empty rather than padded with a placeholder
      // — the card's proportions already hold the line.
      return const SizedBox.shrink();
    }

    final int extra = trades.length - 1;
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        Flexible(child: _chip(label: trades.first)),
        if (extra > 0) ...<Widget>[
          SizedBox(width: 4.w),
          _chip(
            label: '+$extra',
            foreground: AppTheme.textSecondary,
            background: Colors.grey.shade100,
          ),
        ],
      ],
    );
  }

  /// [AppChip] with the one thing it lacks: a label that ellipsises. A trade
  /// like "أعمال الكهرباء والتمديدات" is wider than this card.
  Widget _chip({
    required String label,
    IconData? icon,
    Color? foreground,
    Color? background,
  }) {
    final Color fg = foreground ?? AppTheme.accent;
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 3.h),
      decoration: BoxDecoration(
        color: background ?? AppTheme.tint,
        borderRadius: BorderRadius.circular(20.r),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          if (icon != null) ...<Widget>[
            Icon(icon, size: 10.r, color: fg),
            SizedBox(width: 3.w),
          ],
          Flexible(
            child: Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: 10.r,
                color: fg,
                fontWeight: FontWeight.bold,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// Podium colours. Gold, silver and bronze are read as a ranking without a
/// legend; everything below third place is the app's own green, because a
/// fourth medal colour would just be noise.
class _RankPalette {
  const _RankPalette({
    required this.foreground,
    required this.background,
    required this.border,
    required this.ring,
  });

  final Color foreground;
  final Color background;
  final Color border;

  /// Colour of the ring drawn around the avatar.
  final Color ring;

  static _RankPalette of(int rank) {
    switch (rank) {
      case 1:
        return const _RankPalette(
          foreground: Color(0xFF7A5300),
          background: Color(0xFFFFE49B),
          border: Color(0xFFE9C05A),
          ring: Color(0xFFE9C05A),
        );
      case 2:
        return const _RankPalette(
          foreground: Color(0xFF525C67),
          background: Color(0xFFE6EBF1),
          border: Color(0xFFC3CCD6),
          ring: Color(0xFFC3CCD6),
        );
      case 3:
        return const _RankPalette(
          foreground: Color(0xFF7E4517),
          background: Color(0xFFF2D6BC),
          border: Color(0xFFD9AA80),
          ring: Color(0xFFD9AA80),
        );
      default:
        return _RankPalette(
          foreground: AppTheme.accent,
          background: AppTheme.tint.withValues(alpha: 0.65),
          border: AppTheme.accent.withValues(alpha: 0.22),
          ring: Colors.white,
        );
    }
  }
}
