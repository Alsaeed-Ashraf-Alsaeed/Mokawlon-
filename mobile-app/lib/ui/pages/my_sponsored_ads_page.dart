// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/models/company_model.dart';
import '../../data/models/sponsored_ad_model.dart';
import '../../data/api/api_messages.dart';
import '../../logic/sponsored_cubit/sponsored_cubit.dart';
import '../../logic/sponsored_cubit/sponsored_states.dart';
import '../../logic/users_cubit/user_cubit.dart';
import '../../shared.dart';
import '../../styles/app_theme.dart';
import '../widgets/home/home_dialogs.dart';
import '../widgets/list_footer.dart';
import '../widgets/quotes/quote_terms.dart' show quoteDaysLabel;
import '../widgets/sponsored/sponsored_card.dart';
import '../widgets/sponsored/sponsored_strip.dart';
import '../widgets/taken_down.dart';
import 'sponsored_ad_form_page.dart';
import 'sponsored_ad_page.dart';
import '../widgets/reads_again_when_shown.dart';
import '../widgets/nafath/nafath_guard.dart';

/// إعلاناتي — the author's own announcements, in every status.
///
/// This is the only screen that shows a refused ad and the reason it was
/// refused, which is what makes the refusal actionable rather than a post that
/// silently never appeared. It is also where an ad is paused, resumed, edited
/// and deleted.
///
/// Deliberately shows expired and rejected ads rather than tidying them away.
/// An author whose ad stopped running wants to know *why* it stopped — the
/// three reasons (an admin refused it, they paused it, its thirty days ran out)
/// look identical on the boards (the advert is simply not there), and only this list can tell them apart.
/// What «تعديل» says when the announcement could not be read whole, and the form is not opened: goods' sentence for the same
/// case (`kListingEditUnreadable`, goods plan §6), word for word.
const String kSponsoredEditUnreadable = 'تعذّر فتح الإعلان للتعديل، تحقق من الاتصال وحاول مرة أخرى';

class MySponsoredAdsPage extends StatefulWidget {
  const MySponsoredAdsPage({super.key, required this.user});

  final UserModel user;

  @override
  State<MySponsoredAdsPage> createState() => _MySponsoredAdsPageState();
}

class _MySponsoredAdsPageState extends State<MySponsoredAdsPage> with ReadsAgainWhenShown<MySponsoredAdsPage> {
  /// Shown again (a page above it popped, or its tab chosen again), or a push heard while it is on screen (a moderator's decision): the viewer's adverts
  /// read again, quietly, the rows staying drawn until the server's land ([SponsoredCubit.readMineAgain]).
  @override
  Future<void> readAgain() => context.read<SponsoredCubit>().readMineAgain();

  final ScrollController _scroll = ScrollController();
  final Set<String> _busyIds = <String>{};

  @override
  void initState() {
    super.initState();
    _scroll.addListener(_onScroll);
    // Opened: what the cubit holds is drawn at once and the server is asked, every time ([SponsoredCubit.openMine]); `loadMine()` served the cubit's own
    // copy with no time limit, so an ad a moderator decided meanwhile (the goods review's M4) kept its old state until a pull.
    unawaited(context.read<SponsoredCubit>().openMine());
  }

  @override
  void dispose() {
    _scroll
      ..removeListener(_onScroll)
      ..dispose();
    super.dispose();
  }

  void _onScroll() {
    if (!_scroll.hasClients) return;
    final SponsoredCubit cubit = context.read<SponsoredCubit>();
    // A failed page waits for «إعادة المحاولة» or a refresh (SponsoredCubit.mineFailed).
    if (cubit.mineFailed) return;
    final double remaining =
        _scroll.position.maxScrollExtent - _scroll.position.pixels;
    if (remaining < 400.h) {
      cubit.loadMine(more: true);
    }
  }

  Future<void> _compose({SponsoredAd? existing}) async {
    final SponsoredCubit sponsored = context.read<SponsoredCubit>();
    // Whole, not the card: on the API the card carries no uploads, and the form puts the
    // announcement back exactly as it is (H4f-2).
    SponsoredAd? whole = existing;
    if (existing != null) {
      setState(() => _busyIds.add(existing.id));
      whole = await sponsored.mineDetail(existing.id);
      if (!mounted) return;
      setState(() => _busyIds.remove(existing.id));
      // Never from the card (goods' F18, the same shape): it carries no uploads, and the save puts the announcement back as the
      // form holds it, so a form opened from it dropped the pictures. One deleted meanwhile leaves the list when it is read again.
      if (whole == null) {
        showAlertToast(kSponsoredEditUnreadable, context);
        unawaited(sponsored.readMineAgain());
        return;
      }
    }
    final UsersCubit users = context.read<UsersCubit>();
    await Navigator.of(context).push(
      MaterialPageRoute<bool>(
        builder: (BuildContext ctx) => BlocProvider<SponsoredCubit>.value(
          value: sponsored,
          child: SponsoredAdFormPage(
            user: widget.user,
            cubit: users,
            existing: whole,
          ),
        ),
      ),
    );
  }

  Future<void> _togglePause(SponsoredAd ad) async {
    // Switched back on, it is shown again: Nafath first (0498). A pause is never asked.
    if (!ad.isActive && (!await requireNafath(context) || !mounted)) return;
    setState(() => _busyIds.add(ad.id));
    final SponsoredCubit cubit = context.read<SponsoredCubit>();
    final bool ok = await cubit.setActive(ad: ad, isActive: !ad.isActive);
    if (!mounted) return;
    setState(() => _busyIds.remove(ad.id));
    if (!ok) showAlertToast(writeFailureText(_failure(cubit), otherwise: 'تعذر تنفيذ الإجراء'), context);
  }

  /// Why the cubit's write just failed, as its failure state names it — the server's code on the API, which
  /// [writeFailureText] says in the site's words: «انتهت مدة عرض هذا الإعلان، أعد نشره…» for a run that ended while
  /// the page was open, where this page said «تعذر تنفيذ الإجراء». Read as the form reads it (H4f-2): the failure is
  /// the cubit's last emit before it answers false, after the list it reads again on `ad_run_ended`.
  static String? _failure(SponsoredCubit cubit) {
    final SponsoredStates state = cubit.state;
    return state is SponsoredActionFailureState ? state.error : null;
  }

  /// Runs an expired ad again, unchanged, for another review cycle.
  ///
  /// The only path back used to be تعديل → change nothing → resubmit, which
  /// nobody discovers: an expired ad read as a dead end, and the advertiser
  /// who liked their thirty days simply disappeared. [SponsoredCubit.renew]
  /// sends it: the API's own renewal (I12). A refusal is said by its cause, and where the ad
  /// moved under the page the cubit has read the list again.
  Future<void> _renew(SponsoredAd ad) async {
    final bool confirmed = await showConfirmDialog(
      context,
      title: 'إعادة نشر الإعلان',
      // The run is the moderator's to choose when he approves (the owner, 25 Nov 2026, pathwalk item 39), so this promises no number of days.
      message: 'سيُرسل إعلانك للمراجعة من جديد، وبعد اعتماده يُعرض '
          'للمدة التي يحددها المشرف.',
      confirmText: 'إعادة النشر',
    );
    if (!confirmed || !mounted) return;
    // A renewal publishes it again: Nafath first (0498).
    if (!await requireNafath(context) || !mounted) return;

    setState(() => _busyIds.add(ad.id));
    final String? refused = await context.read<SponsoredCubit>().renew(ad);
    if (!mounted) return;
    setState(() => _busyIds.remove(ad.id));
    if (refused == null) {
      showDoneToast('أُرسل إعلانك للمراجعة، وسيُعرض بعد اعتماده', context);
    } else {
      showAlertToast(refused, context);
    }
  }

  Future<void> _delete(SponsoredAd ad) async {
    final bool confirmed = await showConfirmDialog(
      context,
      title: 'حذف الإعلان',
      message: 'سيتم حذف هذا الإعلان نهائيًا.',
      confirmText: 'حذف',
    );
    if (!confirmed || !mounted) return;

    setState(() => _busyIds.add(ad.id));
    final SponsoredCubit cubit = context.read<SponsoredCubit>();
    final bool ok = await cubit.deleteAd(ad);
    if (!mounted) return;
    setState(() => _busyIds.remove(ad.id));
    if (ok) {
      showDoneToast('تم حذف الإعلان', context);
    } else {
      showAlertToast(writeFailureText(_failure(cubit), otherwise: 'تعذر حذف الإعلان'), context);
    }
  }

  void _open(SponsoredAd ad) {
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
    return Scaffold(
      backgroundColor: AppTheme.surface,
      appBar: AppTheme.appBar(
        context,
        'إعلاناتي',
        actions: <Widget>[
          IconButton(
            tooltip: 'إعلان جديد',
            onPressed: () => _compose(),
            icon: Icon(Icons.add, size: 24.r, color: AppTheme.accent),
          ),
        ],
      ),
      body: SafeArea(
        child: BlocBuilder<SponsoredCubit, SponsoredStates>(
          buildWhen: (SponsoredStates previous, SponsoredStates current) =>
              current is SponsoredMineState,
          builder: (BuildContext context, SponsoredStates state) {
            final SponsoredMineState? mine =
                state is SponsoredMineState ? state : null;
            final List<SponsoredAd> ads = mine?.ads ?? const <SponsoredAd>[];

            // The list has not been read yet (the cubit's last state is not «إعلاناتي»'s): a loading state, as «عقاراتي» shows, and not «لم تنشر أي إعلان بعد»
            // over a publisher whose ads the first read is about to bring.
            if (mine == null) {
              return ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                children: <Widget>[
                  Padding(
                    padding: EdgeInsets.symmetric(vertical: 80.h),
                    child: const Center(child: CircularProgressIndicator()),
                  ),
                ],
              );
            }

            // The first read FAILED and no ad has been read: the person is told so, as «عقاراتي» tells him («تعذر تحميل عقاراتك، تحقق من الاتصال»),
            // and not «لم تنشر أي إعلان بعد» with «أنشئ إعلانك الأول» under it (pathwalk, 28 Nov 2026, Q2 item 1; the Q1 review's R1): he may have ads
            // the server did not answer for. No create button: «إعلان جديد» in the bar is the door he always has. A pull reads again; so does a return
            // to the page, and a failed read made LATER, with ads drawn, never reaches this branch (those rows are kept).
            if (ads.isEmpty && mine.hasError) {
              return RefreshIndicator(
                color: AppTheme.accent,
                onRefresh: () => context.read<SponsoredCubit>().loadMine(reset: true),
                child: ListView(
                  physics: const AlwaysScrollableScrollPhysics(),
                  children: const <Widget>[
                    SponsoredEmptyState(message: 'تعذر تحميل إعلاناتك، تحقق من الاتصال'),
                  ],
                ),
              );
            }

            if (ads.isEmpty) {
              return ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                children: <Widget>[
                  const SponsoredEmptyState(
                    message: 'لم تنشر أي إعلان بعد.\n'
                        'الإعلان الممول يظهر لكل المستخدمين '
                        'بين العقارات والمشاريع والمنتجات.',
                  ),
                  Padding(
                    padding: EdgeInsets.symmetric(horizontal: 40.w),
                    child: SizedBox(
                      height: 44.h,
                      child: ElevatedButton.icon(
                        onPressed: () => _compose(),
                        icon: Icon(Icons.campaign_outlined,
                            size: 18.r, color: Colors.white),
                        label: Text(
                          'أنشئ إعلانك الأول',
                          style: TextStyle(
                            fontSize: 14.r,
                            fontWeight: FontWeight.bold,
                            color: Colors.white,
                          ),
                        ),
                        style: ElevatedButton.styleFrom(
                          backgroundColor: AppTheme.accent,
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(12.r),
                          ),
                        ),
                      ),
                    ),
                  ),
                ],
              );
            }

            return RefreshIndicator(
              color: AppTheme.accent,
              onRefresh: () =>
                  context.read<SponsoredCubit>().loadMine(reset: true),
              child: ListView.builder(
                controller: _scroll,
                physics: const AlwaysScrollableScrollPhysics(),
                padding: EdgeInsets.only(top: 12.h, bottom: 24.h),
                itemCount: ads.length + 1,
                itemBuilder: (BuildContext ctx, int index) {
                  if (index == ads.length) {
                    return ListEndFooter(
                      loading: mine.loadingMore,
                      completed: mine.completed,
                      error: mine.error == null
                          ? null
                          : 'تعذر تحميل المزيد من الإعلانات',
                      onRetry: () =>
                          context.read<SponsoredCubit>().loadMine(more: true),
                      onLoadMore: () =>
                          context.read<SponsoredCubit>().loadMine(more: true),
                      endLabel: 'لا توجد إعلانات أخرى',
                    );
                  }
                  final SponsoredAd ad = ads[index];
                  // TAKEDOWN READ-ONLY: drawn as usual; opens nothing, offers nothing.
                  if (ad.takenDown) {
                    return ReadOnlyRow(
                      child: SponsoredAdListTile(ad: ad, onTap: () {}, trailing: const TakenDownFooter()),
                    );
                  }
                  return SponsoredAdListTile(
                    ad: ad,
                    onTap: () => _open(ad),
                    trailing: _ownerControls(ad),
                  );
                },
              ),
            );
          },
        ),
      ),
    );
  }

  Widget _ownerControls(SponsoredAd ad) {
    final bool busy = _busyIds.contains(ad.id);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        _statusLine(ad),
        SizedBox(height: 8.h),
        Row(
          children: <Widget>[
            _small(
              label: 'حذف',
              icon: Icons.delete_outline,
              color: Colors.redAccent,
              onTap: busy ? null : () => _delete(ad),
            ),
            SizedBox(width: 8.w),
            _small(
              label: 'تعديل',
              icon: Icons.edit_outlined,
              color: AppTheme.textSecondary,
              onTap: busy ? null : () => _compose(existing: ad),
            ),
            const Spacer(),
            // An expired ad gets its way back; pausing only means anything for
            // an ad that is otherwise running. Offering pause on one that is
            // refused, in review, or out of time would be a switch with
            // nothing behind it.
            if (ad.status == SponsoredAdStatus.approved && ad.isExpired)
              _small(
                label: 'إعادة النشر',
                icon: Icons.replay_circle_filled_outlined,
                color: AppTheme.accent,
                onTap: busy ? null : () => _renew(ad),
              )
            else if (ad.status == SponsoredAdStatus.approved)
              _small(
                label: ad.isActive ? 'إيقاف مؤقت' : 'تشغيل',
                icon: ad.isActive
                    ? Icons.pause_circle_outline
                    : Icons.play_circle_outline,
                color: AppTheme.accent,
                onTap: busy ? null : () => _togglePause(ad),
              ),
          ],
        ),
      ],
    );
  }

  /// The one line that tells the author why their ad is or is not running.
  Widget _statusLine(SponsoredAd ad) {
    final Color tone = _tone(ad);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.end,
      children: <Widget>[
        Row(
          children: <Widget>[
            const Spacer(),
            if (ad.views > 0) ...<Widget>[
              Text(
                '${ad.views} مشاهدة',
                style:
                    TextStyle(fontSize: 11.r, color: AppTheme.textSecondary),
              ),
              SizedBox(width: 6.w),
            ],
            AppChip(
              label: _statusLabel(ad),
              color: tone,
              background: tone.withValues(alpha: 0.12),
            ),
          ],
        ),
        if (ad.status == SponsoredAdStatus.rejected &&
            ad.reviewNote.trim().isNotEmpty) ...<Widget>[
          SizedBox(height: 4.h),
          Text(
            'سبب الرفض: ${ad.reviewNote}',
            textAlign: TextAlign.right,
            style: TextStyle(
              fontSize: 11.r,
              height: 1.5,
              color: const Color(0xFFB4442F),
            ),
          ),
        ],
      ],
    );
  }

  /// Distinguishes the three ways an approved ad can still not be showing.
  ///
  /// [SponsoredAdStatus.label] alone would say "منشور" for an ad that is
  /// paused or expired, which is exactly the confusion this screen exists to
  /// clear up.
  static String _statusLabel(SponsoredAd ad) {
    if (ad.status != SponsoredAdStatus.approved) return ad.status.label;
    // The run's end before the pause: the new backend's sweep
    // (retire_expired_ads, 0100) switches every ended run off, so read the
    // other way round every ended ad said «متوقف مؤقتًا» beside «إعادة النشر».
    if (ad.isExpired) return 'انتهت المدة';
    if (!ad.isActive) return 'متوقف مؤقتًا';
    final int? days = ad.daysRemaining;
    // «30 يومًا», «5 أيام», «يوم واحد»: the day count's own Arabic (the owner's list read «30 يوم», pathwalk item 39).
    return days == null ? 'معروض الآن' : 'معروض · متبقٍ ${quoteDaysLabel(days)}';
  }

  static Color _tone(SponsoredAd ad) {
    switch (ad.status) {
      case SponsoredAdStatus.pending:
        return SponsoredPalette.ink;
      case SponsoredAdStatus.rejected:
        return const Color(0xFFB4442F);
      case SponsoredAdStatus.approved:
        return ad.isLive ? const Color(0xFF2F8F5B) : AppTheme.textSecondary;
    }
  }

  Widget _small({
    required String label,
    required IconData icon,
    required Color color,
    required VoidCallback? onTap,
  }) {
    return SizedBox(
      height: 32.h,
      child: OutlinedButton.icon(
        onPressed: onTap,
        icon: Icon(icon, size: 14.r, color: color),
        label: Text(label, style: TextStyle(fontSize: 11.r, color: color)),
        style: OutlinedButton.styleFrom(
          padding: EdgeInsets.symmetric(horizontal: 8.w),
          side: BorderSide(color: color.withValues(alpha: 0.5)),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(10.r),
          ),
        ),
      ),
    );
  }
}
