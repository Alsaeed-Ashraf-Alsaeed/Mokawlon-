// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/models/sponsored_ad_model.dart';
import '../../logic/sponsored_cubit/sponsored_cubit.dart';
import '../../logic/sponsored_cubit/sponsored_states.dart';
import '../../logic/users_cubit/user_cubit.dart';
import '../../shared.dart';
import '../../styles/app_theme.dart';
import '../widgets/home/home_dialogs.dart';
import '../widgets/list_footer.dart';
import '../widgets/sponsored/sponsored_card.dart';
import '../widgets/sponsored/sponsored_strip.dart';
import 'sponsored_ad_page.dart';

/// The admin's review queue for الإعلانات الممولة.
///
/// ## Why this screen exists at all
///
/// An announcement is the only thing in this app placed in front of every user
/// without their having gone looking for it — it sits above the greeting, above
/// every feed, on the first screen a new install opens. Every other surface here
/// is opt-in by scrolling and is moderated *after the fact*, by report. This one
/// cannot be: by the time a report arrives, the content has already been shown
/// to everybody. So nothing reaches the strip until somebody named in
/// `Moderators.phones` says it may.
///
/// ## What an admin can do, and what they cannot
///
/// Approve, refuse with a reason, and delete. They cannot **edit** somebody
/// else's ad — a moderator who can rewrite an advertisement and then approve
/// their own rewrite is not a moderator, and the author would have no way to
/// know their words had changed. Refusal carries a note precisely so the fix
/// stays with the person who wrote it.
///
/// The panel is drawn only for an admin, and that check is a convenience. What
/// actually refuses a decision from anybody else is `isModerator()` in
/// `firestore.rules.next`.
class SponsoredAdminPage extends StatefulWidget {
  const SponsoredAdminPage({super.key});

  @override
  State<SponsoredAdminPage> createState() => _SponsoredAdminPageState();
}

class _SponsoredAdminPageState extends State<SponsoredAdminPage> {
  final ScrollController _scroll = ScrollController();

  /// Ids currently being written, so a row's buttons disable themselves without
  /// freezing the rest of the queue.
  ///
  /// A set rather than a single flag: an admin working through a backlog taps
  /// the next row while the previous write is still in flight, and one flag
  /// would grey out every button on the screen each time.
  final Set<String> _busyIds = <String>{};

  @override
  void initState() {
    super.initState();
    _scroll.addListener(_onScroll);
    // Opens on the queue, which is the only tab with work in it.
    context.read<SponsoredCubit>().loadAdmin(filter: SponsoredAdFilter.pending);
  }

  @override
  void dispose() {
    _scroll
      ..removeListener(_onScroll)
      ..dispose();
    super.dispose();
  }

  /// Asks for the next page a viewport early, which is what stops the list
  /// stalling at the bottom while a fetch runs.
  void _onScroll() {
    if (!_scroll.hasClients) return;
    final double remaining =
        _scroll.position.maxScrollExtent - _scroll.position.pixels;
    if (remaining < 400.h) {
      context.read<SponsoredCubit>().loadAdmin(more: true);
    }
  }

  // ------------------------------------------------------------------ actions

  Future<void> _approve(SponsoredAd ad) async {
    setState(() => _busyIds.add(ad.id));
    final bool ok = await context.read<SponsoredCubit>().decide(
          ad: ad,
          status: SponsoredAdStatus.approved,
        );
    if (!mounted) return;
    setState(() => _busyIds.remove(ad.id));
    if (ok) {
      showDoneToast('تم اعتماد الإعلان', context);
    } else {
      showAlertToast('تعذر اعتماد الإعلان', context);
    }
  }

  /// Refuses [ad], asking for a reason first.
  ///
  /// The reason is optional but prompted for, deliberately. Making it mandatory
  /// would have an admin clearing a backlog type a full stop into the box; not
  /// asking at all would leave every refusal unexplained, and the note is the
  /// only thing the author is ever told about what to change.
  Future<void> _reject(SponsoredAd ad) async {
    final String? note = await _askForReason(context);
    // `null` is a cancelled dialog; an empty string is a deliberate refusal
    // with no reason given. Only the first must abort.
    if (note == null || !mounted) return;

    setState(() => _busyIds.add(ad.id));
    final bool ok = await context.read<SponsoredCubit>().decide(
          ad: ad,
          status: SponsoredAdStatus.rejected,
          note: note,
        );
    if (!mounted) return;
    setState(() => _busyIds.remove(ad.id));
    if (ok) {
      showDoneToast('تم رفض الإعلان وإبلاغ صاحبه', context);
    } else {
      showAlertToast('تعذر رفض الإعلان', context);
    }
  }

  Future<void> _delete(SponsoredAd ad) async {
    final bool confirmed = await showConfirmDialog(
      context,
      title: 'حذف الإعلان',
      message: 'سيتم حذف الإعلان نهائيًا من قاعدة البيانات. '
          'استخدم «رفض» بدلًا من ذلك إذا أردت إبلاغ صاحبه بالسبب.',
      confirmText: 'حذف نهائي',
    );
    if (!confirmed || !mounted) return;

    setState(() => _busyIds.add(ad.id));
    final bool ok = await context.read<SponsoredCubit>().deleteAd(ad, asModerator: true);
    if (!mounted) return;
    setState(() => _busyIds.remove(ad.id));
    if (ok) {
      showDoneToast('تم حذف الإعلان', context);
    } else {
      showAlertToast('تعذر حذف الإعلان', context);
    }
  }

  Future<String?> _askForReason(BuildContext context) {
    final TextEditingController controller = TextEditingController();
    return showDialog<String>(
      context: context,
      builder: (BuildContext ctx) => AlertDialog(
        backgroundColor: Colors.white,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(20.r),
        ),
        title: Text(
          'سبب الرفض',
          textAlign: TextAlign.end,
          style: TextStyle(
            fontSize: 16.r,
            fontWeight: FontWeight.bold,
            color: AppTheme.accent,
          ),
        ),
        content: Directionality(
          textDirection: TextDirection.rtl,
          child: TextField(
            controller: controller,
            autofocus: true,
            maxLines: 3,
            maxLength: 300,
            textAlign: TextAlign.right,
            style: TextStyle(fontSize: 14.r),
            decoration: InputDecoration(
              hintText: 'يصل هذا النص لصاحب الإعلان — اشرح ما يجب تعديله',
              hintStyle:
                  TextStyle(fontSize: 12.r, color: AppTheme.textFaint),
              border: const OutlineInputBorder(),
            ),
          ),
        ),
        actionsAlignment: MainAxisAlignment.spaceBetween,
        actions: <Widget>[
          ElevatedButton(
            style: ElevatedButton.styleFrom(
              backgroundColor: Colors.redAccent,
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(10.r),
              ),
            ),
            onPressed: () => Navigator.of(ctx).pop(controller.text.trim()),
            child: Text('رفض الإعلان',
                style: TextStyle(fontSize: 13.r, color: Colors.white)),
          ),
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(),
            child: Text('إلغاء',
                style: TextStyle(fontSize: 13.r, color: Colors.black54)),
          ),
        ],
      ),
    );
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

  // -------------------------------------------------------------------- build

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.surface,
      // Pushed from the admin hub now, not mounted as a tab root — so the
      // default back button is the way home.
      appBar: AppTheme.appBar(context, 'إدارة الإعلانات'),
      body: SafeArea(
        child: BlocBuilder<SponsoredCubit, SponsoredStates>(
          buildWhen: (SponsoredStates previous, SponsoredStates current) =>
              current is SponsoredAdminState,
          builder: (BuildContext context, SponsoredStates state) {
            final SponsoredAdminState? admin =
                state is SponsoredAdminState ? state : null;
            final SponsoredAdFilter filter =
                admin?.filter ?? context.read<SponsoredCubit>().adminFilter;
            final List<SponsoredAd> ads = admin?.ads ?? const <SponsoredAd>[];

            return Column(
              children: <Widget>[
                _filterBar(filter),
                Expanded(
                  child: RefreshIndicator(
                    color: AppTheme.accent,
                    onRefresh: () => context
                        .read<SponsoredCubit>()
                        .loadAdmin(reset: true),
                    child: ads.isEmpty
                        ? ListView(
                            physics: const AlwaysScrollableScrollPhysics(),
                            children: <Widget>[
                              SponsoredEmptyState(
                                message: _emptyMessage(filter),
                                icon: filter == SponsoredAdFilter.pending
                                    ? Icons.inbox_outlined
                                    : Icons.campaign_outlined,
                              ),
                            ],
                          )
                        : ListView.builder(
                            controller: _scroll,
                            physics: const AlwaysScrollableScrollPhysics(),
                            padding: EdgeInsets.only(top: 12.h, bottom: 24.h),
                            itemCount: ads.length + 1,
                            itemBuilder: (BuildContext ctx, int index) {
                              if (index == ads.length) {
                                return ListEndFooter(
                                  loading: admin?.loadingMore ?? false,
                                  completed: admin?.completed ?? false,
                                  error: admin?.error == null
                                      ? null
                                      : 'تعذر تحميل المزيد من الإعلانات',
                                  onRetry: () => context
                                      .read<SponsoredCubit>()
                                      .loadAdmin(more: true),
                                  onLoadMore: () => context
                                      .read<SponsoredCubit>()
                                      .loadAdmin(more: true),
                                  endLabel: 'لا توجد إعلانات أخرى',
                                );
                              }
                              final SponsoredAd ad = ads[index];
                              return SponsoredAdListTile(
                                ad: ad,
                                onTap: () => _open(ad),
                                trailing: _adminControls(ad),
                              );
                            },
                          ),
                  ),
                ),
              ],
            );
          },
        ),
      ),
    );
  }

  String _emptyMessage(SponsoredAdFilter filter) {
    switch (filter) {
      case SponsoredAdFilter.pending:
        return 'لا توجد إعلانات بانتظار المراجعة.\nكل شيء تمت مراجعته.';
      case SponsoredAdFilter.approved:
        return 'لا توجد إعلانات منشورة حاليًا.';
      case SponsoredAdFilter.rejected:
        return 'لم يتم رفض أي إعلان.';
      case SponsoredAdFilter.all:
        return 'لا توجد إعلانات بعد.';
    }
  }

  Widget _filterBar(SponsoredAdFilter selected) {
    return SizedBox(
      height: 52.h,
      child: ListView(
        scrollDirection: Axis.horizontal,
        reverse: true,
        padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 8.h),
        children: <Widget>[
          for (final SponsoredAdFilter filter in SponsoredAdFilter.values)
            Padding(
              padding: EdgeInsets.only(left: 8.w),
              child: ChoiceChip(
                label: Text(
                  filter.label,
                  style: TextStyle(
                    fontSize: 12.r,
                    fontWeight: FontWeight.bold,
                    color: filter == selected
                        ? Colors.white
                        : AppTheme.textSecondary,
                  ),
                ),
                selected: filter == selected,
                showCheckmark: false,
                backgroundColor: Colors.white,
                selectedColor: AppTheme.accent,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(20.r),
                  side: BorderSide(color: AppTheme.border),
                ),
                onSelected: (_) => context
                    .read<SponsoredCubit>()
                    .loadAdmin(filter: filter),
              ),
            ),
        ],
      ),
    );
  }

  /// The row of decisions under one ad, plus the state it is already in.
  Widget _adminControls(SponsoredAd ad) {
    final bool busy = _busyIds.contains(ad.id);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        _statusLine(ad),
        SizedBox(height: 8.h),
        Row(
          children: <Widget>[
            // Delete is last in reading order (leftmost in RTL) and carries no
            // fill, so the destructive action is the one furthest from where a
            // thumb clearing a queue lands.
            _button(
              label: 'حذف',
              icon: Icons.delete_outline,
              color: Colors.redAccent,
              filled: false,
              onTap: busy ? null : () => _delete(ad),
            ),
            SizedBox(width: 8.w),
            if (ad.status != SponsoredAdStatus.rejected)
              _button(
                label: 'رفض',
                icon: Icons.close,
                color: const Color(0xFFB4442F),
                filled: false,
                onTap: busy ? null : () => _reject(ad),
              ),
            const Spacer(),
            if (ad.status != SponsoredAdStatus.approved)
              _button(
                label: 'اعتماد ونشر',
                icon: Icons.check,
                color: AppTheme.accent,
                filled: true,
                onTap: busy ? null : () => _approve(ad),
              ),
          ],
        ),
      ],
    );
  }

  /// What the queue needs to know about a row before deciding on it: who wrote
  /// it, what state it is in, and — for an ad already dealt with — what was
  /// said about it.
  Widget _statusLine(SponsoredAd ad) {
    final Color tone = _statusColour(ad.status);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.end,
      children: <Widget>[
        Row(
          children: <Widget>[
            const Spacer(),
            Flexible(
              child: Text(
                ad.publisherName.trim().isEmpty
                    ? ad.publisherPhone
                    : ad.publisherName,
                textAlign: TextAlign.right,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: 11.r,
                  color: AppTheme.textSecondary,
                ),
              ),
            ),
            SizedBox(width: 6.w),
            AppChip(
              label: ad.status.label,
              color: tone,
              background: tone.withValues(alpha: 0.12),
            ),
          ],
        ),
        if (ad.status == SponsoredAdStatus.rejected &&
            ad.reviewNote.trim().isNotEmpty) ...<Widget>[
          SizedBox(height: 4.h),
          Text(
            'السبب: ${ad.reviewNote}',
            textAlign: TextAlign.right,
            style: TextStyle(fontSize: 11.r, color: AppTheme.textFaint),
          ),
        ],
      ],
    );
  }

  static Color _statusColour(SponsoredAdStatus status) {
    switch (status) {
      case SponsoredAdStatus.pending:
        return SponsoredPalette.ink;
      case SponsoredAdStatus.approved:
        return const Color(0xFF2F8F5B);
      case SponsoredAdStatus.rejected:
        return const Color(0xFFB4442F);
    }
  }

  Widget _button({
    required String label,
    required IconData icon,
    required Color color,
    required bool filled,
    required VoidCallback? onTap,
  }) {
    return SizedBox(
      height: 34.h,
      child: filled
          ? ElevatedButton.icon(
              onPressed: onTap,
              icon: Icon(icon, size: 15.r, color: Colors.white),
              label: Text(
                label,
                style: TextStyle(
                  fontSize: 12.r,
                  fontWeight: FontWeight.bold,
                  color: Colors.white,
                ),
              ),
              style: ElevatedButton.styleFrom(
                backgroundColor: color,
                disabledBackgroundColor: color.withValues(alpha: 0.5),
                padding: EdgeInsets.symmetric(horizontal: 12.w),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(10.r),
                ),
              ),
            )
          : OutlinedButton.icon(
              onPressed: onTap,
              icon: Icon(icon, size: 15.r, color: color),
              label: Text(
                label,
                style: TextStyle(fontSize: 12.r, color: color),
              ),
              style: OutlinedButton.styleFrom(
                padding: EdgeInsets.symmetric(horizontal: 10.w),
                side: BorderSide(color: color.withValues(alpha: 0.6)),
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(10.r),
                ),
              ),
            ),
    );
  }
}
