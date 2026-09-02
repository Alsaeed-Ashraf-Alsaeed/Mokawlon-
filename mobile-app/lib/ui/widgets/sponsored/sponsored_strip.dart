import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/sponsored_ad_model.dart';
import '../../../logic/sponsored_cubit/sponsored_cubit.dart';
import '../../../logic/sponsored_cubit/sponsored_states.dart';
import '../../../logic/users_cubit/user_cubit.dart';
import '../../../styles/app_theme.dart';
import '../../pages/sponsored_ad_page.dart';
import '../home/animations.dart';
import 'sponsored_card.dart';

/// الإعلانات الممولة, across the top of the home screen.
///
/// ## Why it draws nothing when it is empty
///
/// This occupies the most valuable space in the app — above the greeting, above
/// every feed — and a young marketplace has no ads in it. An empty-state card
/// there ("لا توجد إعلانات") would push the real content down the screen in
/// order to say nothing, on every install, until somebody publishes. So the
/// strip collapses to a zero-height box instead, and the home screen is exactly
/// what it was before this feature existed until there is something to show.
///
/// The same applies to a failed fetch. The strip is decoration on somebody
/// else's screen; if the query fails it stays hidden rather than becoming the
/// broken-looking thing at the top of the home page.
class SponsoredStrip extends StatelessWidget {
  const SponsoredStrip({super.key});

  @override
  Widget build(BuildContext context) {
    return BlocBuilder<SponsoredCubit, SponsoredStates>(
      // Narrowed hard: this cubit also emits the author's list, the admin
      // queue and every action result, and none of those change the strip.
      // Without this the home screen rebuilds on an admin's every keystroke.
      buildWhen: (SponsoredStates previous, SponsoredStates current) =>
          current is SponsoredStripState,
      builder: (BuildContext context, SponsoredStates state) {
        if (state is! SponsoredStripState) return const SizedBox.shrink();
        // Loading and failure both render as nothing. See the class doc.
        if (state.isEmpty) return const SizedBox.shrink();
        return _Strip(ads: state.ads);
      },
    );
  }
}

/// Full-width cards, one per screen, paged horizontally.
///
/// A `PageView` rather than the horizontal `ListView` the other home rows use.
/// Those rows are for browsing many small things and free-scroll suits them;
/// this shows one advertisement at a time at full width, and snapping to whole
/// cards is what stops a reader ever seeing two half-ads at once.
///
/// The fixed height is affordable only because every card is the same height —
/// see `SponsoredAdCard._cover`, which always draws a cover so that an ad with
/// no photo does not make the pager shorter than the one beside it.
class _Strip extends StatefulWidget {
  const _Strip({required this.ads});

  final List<SponsoredAd> ads;

  @override
  State<_Strip> createState() => _StripState();
}

class _StripState extends State<_Strip> {
  late final PageController _controller = PageController();
  int _page = 0;

  /// Advances the pager on its own every few seconds.
  ///
  /// A paged strip that never moves shows most users exactly one ad: the dots
  /// say more exist, but a reader scanning down the home page has no reason to
  /// stop and swipe sideways. Rotation is what makes the second and third
  /// placement worth publishing at all.
  ///
  /// Restarted on *every* page change — including manual swipes, so a user
  /// reading an ad is not yanked off it mid-sentence four seconds after they
  /// arrived. Suspended entirely when the platform asks for reduced motion.
  Timer? _autoAdvance;

  static const Duration _dwell = Duration(seconds: 6);

  @override
  void initState() {
    super.initState();
    _scheduleAdvance();
  }

  /// The ads list changes underneath this state: a refresh grows it, blocking
  /// an advertiser shrinks it. Without this, a strip first built with one ad
  /// never started its timer (nothing re-runs [_scheduleAdvance] until a page
  /// change that a single card can never produce), and a shrink could leave
  /// the pager parked past the last remaining card — a blank strip with no
  /// dot lit until the user happened to swipe.
  @override
  void didUpdateWidget(_Strip oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.ads.length == widget.ads.length) return;
    if (_page >= widget.ads.length && widget.ads.isNotEmpty) {
      _page = widget.ads.length - 1;
      if (_controller.hasClients) _controller.jumpToPage(_page);
    }
    _scheduleAdvance();
  }

  @override
  void dispose() {
    _autoAdvance?.cancel();
    _controller.dispose();
    super.dispose();
  }

  void _scheduleAdvance() {
    _autoAdvance?.cancel();
    if (widget.ads.length < 2) return;
    _autoAdvance = Timer(_dwell, () {
      if (!mounted || !_controller.hasClients) return;
      if (reduceMotion(context)) {
        // Re-checked per tick rather than once: the setting can change while
        // the home page is alive.
        _scheduleAdvance();
        return;
      }
      final int next = (_page + 1) % widget.ads.length;
      // Wrapping back to the first card jumps rather than animating in
      // reverse past every card in between.
      if (next == 0) {
        _controller.jumpToPage(0);
      } else {
        _controller.animateToPage(
          next,
          duration: const Duration(milliseconds: 450),
          curve: Curves.easeOutCubic,
        );
      }
      // `onPageChanged` fires from either path and schedules the next dwell.
    });
  }

  void _open(BuildContext context, SponsoredAd ad) {
    // The pushed page reads both cubits — the sponsored one for the view
    // counter and the moderation actions, the users one to resolve the author's
    // live account when the avatar is tapped — and a `MaterialPageRoute` builds
    // outside this subtree, so both have to be carried across explicitly.
    final SponsoredCubit sponsored = context.read<SponsoredCubit>();
    final UsersCubit users = context.read<UsersCubit>();
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (BuildContext ctx) => MultiBlocProvider(
          providers: [
            BlocProvider<SponsoredCubit>.value(value: sponsored),
            BlocProvider<UsersCubit>.value(value: users),
          ],
          child: SponsoredAdPage(ad: ad),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        SizedBox(height: 12.h),
        _header(),
        SizedBox(height: 8.h),
        SizedBox(
          // Matches the card's own height exactly; see `SponsoredAdCard`,
          // which is built to a fixed compact height so this pager needs one
          // number rather than one per ad.
          height: 245.h,
          child: PageView.builder(
            controller: _controller,
            itemCount: widget.ads.length,
            onPageChanged: (int page) {
              setState(() => _page = page);
              _scheduleAdvance();
            },
            itemBuilder: (BuildContext context, int index) => Padding(
              // A slim gutter rather than the page margin the rows below use:
              // there is exactly one ad on screen at a time and it is the
              // widest thing on the home page by design.
              padding: EdgeInsets.symmetric(horizontal: 10.w),
              child: SponsoredAdCard(
                ad: widget.ads[index],
                onTap: () => _open(context, widget.ads[index]),
              ),
            ),
          ),
        ),
        if (widget.ads.length > 1) ...<Widget>[
          SizedBox(height: 10.h),
          _dots(),
        ],
      ],
    );
  }

  /// Says how many ads there are and which one is showing.
  ///
  /// Without it a paged view gives no sign that anything is beside the card on
  /// screen, and a reader has no reason to swipe. Only drawn for more than one,
  /// because a single dot is noise.
  Widget _dots() {
    return Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: <Widget>[
        for (int i = 0; i < widget.ads.length; i++)
          AnimatedContainer(
            duration: const Duration(milliseconds: 200),
            margin: EdgeInsets.symmetric(horizontal: 3.w),
            width: i == _page ? 18.w : 6.w,
            height: 6.h,
            decoration: BoxDecoration(
              color: i == _page
                  ? SponsoredPalette.ink
                  : SponsoredPalette.edge.withValues(alpha: 0.6),
              borderRadius: BorderRadius.circular(4.r),
            ),
          ),
      ],
    );
  }

  /// Names the row as advertising, once, above the cards.
  ///
  /// The per-card badge is the disclosure that has to survive being scrolled;
  /// this is the one that tells somebody what the whole row is before they
  /// start reading it. Both, deliberately — a reader who lands mid-strip sees
  /// the badge, a reader coming down the page sees the heading.
  Widget _header() {
    return Padding(
      padding: EdgeInsets.symmetric(horizontal: 16.w),
      child: Row(
        children: <Widget>[
          const Spacer(),
          Text(
            'إعلانات ممولة',
            style: TextStyle(
              fontSize: 15.r,
              fontWeight: FontWeight.bold,
              color: SponsoredPalette.deepInk,
            ),
          ),
          SizedBox(width: 6.w),
          Icon(Icons.campaign, size: 18.r, color: SponsoredPalette.ink),
        ],
      ),
    );
  }
}

/// The vertical equivalent, for a page that lists ads rather than carouselling
/// them — the author's "إعلاناتي" and the admin queue both use it.
class SponsoredAdListTile extends StatelessWidget {
  const SponsoredAdListTile({
    super.key,
    required this.ad,
    required this.onTap,
    this.trailing,
  });

  final SponsoredAd ad;
  final VoidCallback onTap;

  /// Status pills, review notes, admin buttons — whatever the hosting screen
  /// needs under the card. Kept out of [SponsoredAdCard] so the thing a
  /// customer sees on the home screen stays exactly the thing that was
  /// approved, with no extra controls grafted onto it.
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.fromLTRB(16.w, 0, 6.w, 12.h),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          SponsoredAdCard(ad: ad, onTap: onTap),
          if (trailing != null) ...<Widget>[
            SizedBox(height: 8.h),
            Padding(
              padding: EdgeInsets.only(left: 10.w),
              child: trailing,
            ),
          ],
        ],
      ),
    );
  }
}

/// Shared empty state for the two vertical lists.
class SponsoredEmptyState extends StatelessWidget {
  const SponsoredEmptyState({
    super.key,
    required this.message,
    this.icon = Icons.campaign_outlined,
  });

  final String message;
  final IconData icon;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.symmetric(horizontal: 32.w, vertical: 60.h),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Icon(icon, size: 44.r, color: AppTheme.textFaint),
          SizedBox(height: 12.h),
          Text(
            message,
            textAlign: TextAlign.center,
            style: TextStyle(
              fontSize: 13.r,
              height: 1.6,
              color: AppTheme.textSecondary,
            ),
          ),
        ],
      ),
    );
  }
}
