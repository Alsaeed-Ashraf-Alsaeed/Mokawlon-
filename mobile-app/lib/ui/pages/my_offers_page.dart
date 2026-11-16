// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/models/asked_service_model.dart';
import '../../data/models/my_offer.dart';
import '../../logic/users_cubit/user_cubit.dart';
import '../../logic/users_cubit/users_states.dart';
import '../../shared.dart';
import '../../styles/app_theme.dart';
import '../widgets/home/animations.dart';
import '../widgets/list_footer.dart';
import '../widgets/project_plan/plan_widgets.dart';
import '../widgets/quotes/quote_widgets.dart';
import '../../data/models/service_application_model.dart';
import '../widgets/quotes/site_visit_card.dart';
import 'my_quote_page.dart';
import '../widgets/reads_again_when_shown.dart';
import '../widgets/project_card.dart' show offersCountLabel;

/// "عروضي" — every offer the signed-in contractor has filed, in one place.
///
/// The mirror of "طلباتي", which customers have always had. A contractor
/// bidding across a dozen projects previously had no list of their own bids at
/// all: they had to remember which projects they had quoted, then find each one
/// again by scrolling the feed. Now that every offer carries a price, that is
/// money they could not track.
///
/// Costs the pages it reads and nothing else. Each row is drawn entirely from
/// the offer document — the project excerpt is denormalised onto it — so the
/// only additional read in the whole screen is the single one made when the
/// contractor taps through to a project.
class MyOffersPage extends StatefulWidget {
  const MyOffersPage({Key? key}) : super(key: key);

  @override
  State<MyOffersPage> createState() => _MyOffersPageState();
}

class _MyOffersPageState extends State<MyOffersPage> with ReadsAgainWhenShown<MyOffersPage> {
  /// Shown again (a page above it popped, or its tab chosen again): the first page of the offers, under the filter chosen, read again.
  @override
  Future<void> readAgain() => _loadMore(reset: true);

  final ScrollController _scrollController = ScrollController();

  late final UsersCubit _usersCubit;

  bool _paginating = false;
  bool _completed = false;
  String? _error;
  OfferFilter _filter = OfferFilter.all;

  /// Set while a tapped row is fetching its project, so exactly that row shows
  /// a spinner instead of the whole list going blank.
  String? _openingKey;

  @override
  void initState() {
    super.initState();
    _usersCubit = BlocProvider.of<UsersCubit>(context);
    _filter = _usersCubit.myOffersFilter;
    _scrollController.addListener(_onScroll);
    _loadMore(reset: true);
  }

  @override
  void dispose() {
    _scrollController.removeListener(_onScroll);
    _scrollController.dispose();
    super.dispose();
  }

  /// Stays synchronous: an `async` body can resume after the controller is
  /// disposed and then touch `.position`, which throws.
  void _onScroll() {
    if (_paginating || _completed || _error != null) return;
    if (!_scrollController.hasClients) return;

    final ScrollPosition position = _scrollController.position;
    final double threshold =
        position.maxScrollExtent - position.viewportDimension;
    if (position.pixels < threshold) return;

    _loadMore();
  }

  Future<void> _loadMore({bool reset = false}) async {
    if (_paginating) return;
    _paginating = true;
    if (mounted) setState(() {});
    try {
      await _usersCubit.paginateMyOffers(filter: _filter, reset: reset);
    } finally {
      _paginating = false;
      if (mounted) setState(() {});
    }
  }

  Future<void> _changeFilter(OfferFilter filter) async {
    if (filter == _filter || _paginating) return;
    setState(() {
      _filter = filter;
      _completed = false;
      _error = null;
    });
    await _loadMore(reset: true);
    if (!mounted) return;
    if (_scrollController.hasClients) {
      _scrollController.jumpTo(_scrollController.position.minScrollExtent);
    }
  }

  /// Takes a pending offer off the table, after confirming.
  Future<void> _withdraw(MyOffer offer) async {
    final bool? confirmed = await showDialog<bool>(
      context: context,
      builder: (BuildContext ctx) => Directionality(
        textDirection: TextDirection.rtl,
        child: AlertDialog(
          title: Text('سحب العرض', style: AppTheme.title),
          content: Text(
            'سيظهر للعميل أنك سحبت عرضك، ولن يعود ضمن العروض المتاحة له. '
            'يمكنك تقديم عرض جديد لاحقًا ما دام الطلب مفتوحًا.',
            textAlign: TextAlign.right,
            style: AppTheme.body,
          ),
          actions: <Widget>[
            TextButton(
              onPressed: () => Navigator.of(ctx).pop(false),
              child: const Text('إلغاء',
                  style: TextStyle(color: AppTheme.textSecondary)),
            ),
            TextButton(
              onPressed: () => Navigator.of(ctx).pop(true),
              child: Text('سحب العرض',
                  style: TextStyle(color: Colors.red.shade700)),
            ),
          ],
        ),
      ),
    );
    if (confirmed != true || !mounted) return;

    try {
      await _usersCubit.withdrawOfferFromCubit(offer);
    } on StateError catch (e) {
      // The cubit's refusals are user-facing Arabic already — on the API a named one: a quote the
      // customer has decided on, or withdrawn too often inside the hour (0307).
      if (!mounted) return;
      showAlertToast(e.message, context);
      return;
    } catch (_) {
      if (!mounted) return;
      showAlertToast('تعذر سحب العرض، حاول مرة أخرى', context);
      return;
    }
    if (!mounted) return;
    setState(() {});
    showDoneToast('تم سحب عرضك', context);
  }

  /// Opens the project an offer was filed on. The one read this screen makes.
  Future<void> _open(MyOffer offer) async {
    final String key = offer.key;
    if (_openingKey != null) return;
    setState(() => _openingKey = key);

    AskedService? project;
    try {
      project = await _usersCubit.loadOfferProject(offer);
    } catch (_) {
      project = null;
    }

    if (!mounted) return;
    setState(() => _openingKey = null);

    if (project == null) {
      // A customer may withdraw a request that still has offers against it.
      // That is an ordinary outcome, and saying so plainly beats a failure
      // toast that implies the app is broken.
      showAlertToast('لم يعد هذا المشروع متاحا', context);
      return;
    }

    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => BlocProvider<UsersCubit>.value(
          value: _usersCubit,
          // The quote's own page (the owner, 16 Nov 2026: the contractor's quote lives on «عرضي على هذا المشروع»), whose
          // strip opens the project.
          child: MyQuotePage(askedService: project!),
        ),
      ),
    );
    if (!mounted) return;
    // The status may have changed while the project was open — the customer
    // could have accepted this very offer.
    await _loadMore(reset: true);
  }

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Scaffold(
        backgroundColor: AppTheme.surface,
        appBar: AppTheme.appBar(context, 'عروضي'),
        body: SafeArea(
          top: false,
          child: BlocBuilder<UsersCubit, UserStates>(
            buildWhen: (previous, current) => current is MyOffers,
            builder: (BuildContext ctx, UserStates state) {
              List<MyOffer> offers = _usersCubit.myOffers;
              if (state is MyOffers) {
                offers = state.offers;
                _completed = state.completed;
                _error = state.error;
                _filter = state.filter;
              }

              return Column(
                children: <Widget>[
                  _OffersSummaryBar(summary: OffersSummary.of(offers)),
                  _filterChips(),
                  SizedBox(height: 6.h),
                  if (offers.isEmpty &&
                      !_paginating &&
                      _completed &&
                      _error == null)
                    Expanded(child: _emptyState())
                  else
                    Expanded(
                      child: ListView.separated(
                        controller: _scrollController,
                        padding: EdgeInsets.fromLTRB(16.w, 0, 16.w, 24.h),
                        itemCount: offers.length + 1,
                        separatorBuilder: (_, __) => SizedBox(height: 10.h),
                        itemBuilder: (BuildContext ctx, int index) {
                          if (index == offers.length) {
                            return ListEndFooter(
                              loading: _paginating,
                              completed: _completed,
                              error: _error == null
                                  ? null
                                  : 'تعذر تحميل المزيد من العروض',
                              onRetry: () => _loadMore(),
                              onLoadMore: () => _loadMore(),
                              endLabel: 'لا توجد عروض أخرى',
                            );
                          }
                          final MyOffer offer = offers[index];
                          return EntranceAnimation(
                            index: index,
                            horizontal: false,
                            child: _OfferCard(
                              offer: offer,
                              busy: _openingKey == offer.key,
                              onTap: () => _open(offer),
                              onWithdraw: offer.application.canWithdraw
                                  ? () => _withdraw(offer)
                                  : null,
                            ),
                          );
                        },
                      ),
                    ),
                ],
              );
            },
          ),
        ),
      ),
    );
  }

  Widget _filterChips() {
    return SizedBox(
      height: 36.h,
      child: Row(
        mainAxisAlignment: MainAxisAlignment.center,
        children: OfferFilter.values.map((OfferFilter option) {
          final bool selected = option == _filter;
          return Padding(
            padding: EdgeInsets.symmetric(horizontal: 4.w),
            child: InkWell(
              borderRadius: BorderRadius.circular(20.r),
              onTap: _paginating ? null : () => _changeFilter(option),
              child: Container(
                alignment: Alignment.center,
                padding: EdgeInsets.symmetric(horizontal: 16.w),
                decoration: BoxDecoration(
                  color: selected ? AppTheme.accent : Colors.transparent,
                  borderRadius: BorderRadius.circular(20.r),
                  border: Border.all(color: AppTheme.accent),
                ),
                child: Text(
                  option.label,
                  style: TextStyle(
                    fontSize: 12.r,
                    color: selected ? Colors.white : AppTheme.accent,
                    fontWeight: selected ? FontWeight.bold : FontWeight.normal,
                  ),
                ),
              ),
            ),
          );
        }).toList(),
      ),
    );
  }

  Widget _emptyState() {
    return Center(
      child: Padding(
        padding: EdgeInsets.all(24.r),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Icon(Icons.local_offer_outlined,
                size: 46.r, color: AppTheme.textFaint),
            SizedBox(height: 12.h),
            Text(
              // Names the filter that emptied the list. "لم تقدم أي عرض" under
              // an active filter would be a false statement about a contractor
              // who has bid plenty and simply won none yet.
              _filter == OfferFilter.approved
                  ? 'لا توجد عروض مقبولة بعد'
                  : _filter == OfferFilter.pending
                      ? 'لا توجد عروض قيد المراجعة'
                      : 'لم تقدم أي عرض حتى الآن',
              textAlign: TextAlign.center,
              style: AppTheme.title,
            ),
            SizedBox(height: 8.h),
            Text(
              'تصفح المشاريع المعروضة وقدّم عرض سعر، وستجد كل عروضك هنا.',
              textAlign: TextAlign.center,
              style: AppTheme.caption.copyWith(height: 1.7),
            ),
          ],
        ),
      ),
    );
  }
}

/// The pipeline in three numbers: won, waiting, and what each is worth.
class _OffersSummaryBar extends StatelessWidget {
  const _OffersSummaryBar({required this.summary});

  final OffersSummary summary;

  @override
  Widget build(BuildContext context) {
    if (summary.total == 0) return const SizedBox.shrink();

    return Container(
      margin: EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 10.h),
      padding: EdgeInsets.all(12.r),
      decoration: BoxDecoration(
        color: AppTheme.tint,
        borderRadius: BorderRadius.circular(12.r),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Row(
            children: <Widget>[
              Icon(Icons.insights_outlined, size: 15.r, color: AppTheme.accent),
              SizedBox(width: 6.w),
              Text(
                'ملخص عروضك',
                style: TextStyle(
                  fontSize: 12.r,
                  fontWeight: FontWeight.bold,
                  color: AppTheme.accent,
                ),
              ),
              const Spacer(),
              Text(
                offersCountLabel(summary.total),
                style: TextStyle(fontSize: 10.r, color: AppTheme.textSecondary),
              ),
            ],
          ),
          SizedBox(height: 10.h),
          Row(
            children: <Widget>[
              Expanded(
                child: _figure(
                  'أعمال مقبولة',
                  formatRiyals(summary.approvedValue),
                  offersCountLabel(summary.approved),
                ),
              ),
              Container(width: 1, height: 32.h, color: Colors.white),
              Expanded(
                child: _figure(
                  'قيد المراجعة',
                  formatRiyals(summary.pendingValue),
                  offersCountLabel(summary.pending),
                ),
              ),
            ],
          ),
          if (summary.approvedValue > 0) ...<Widget>[
            SizedBox(height: 10.h),
            Text(
              // The obligation the contractor has actually incurred, on the one
              // screen that knows the total. المادة الثانية puts it at 1% of
              // the project value, payable within ten days.
              'عمولة مقاولون ١٪ على الأعمال المقبولة: '
              '${formatRiyals(summary.commissionOnWon)}',
              textAlign: TextAlign.right,
              style: TextStyle(fontSize: 10.r, color: AppTheme.textSecondary),
            ),
          ],
          if (summary.unpricedCount > 0) ...<Widget>[
            SizedBox(height: 4.h),
            Text(
              // Says why the totals may look low, instead of letting the
              // contractor conclude the arithmetic is wrong.
              summary.unpricedCount == 1
                  ? 'عرض واحد بدون سعر غير محتسب في المبالغ'
                  // The verb first, so it agrees with any count (the ratings audit, 16 Nov 2026: «2 عروض», «11 عروض»).
                  : 'لم يُحتسب في المبالغ ${offersCountLabel(summary.unpricedCount)} بدون سعر',
              textAlign: TextAlign.right,
              style: TextStyle(fontSize: 10.r, color: AppTheme.textSecondary),
            ),
          ],
        ],
      ),
    );
  }

  Widget _figure(String label, String value, String count) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        Text(label,
            style: TextStyle(fontSize: 10.r, color: AppTheme.textSecondary)),
        SizedBox(height: 3.h),
        FittedBox(
          fit: BoxFit.scaleDown,
          child: Text(
            value,
            textDirection: TextDirection.rtl,
            style: TextStyle(
              fontSize: 14.r,
              fontWeight: FontWeight.bold,
              color: AppTheme.textPrimary,
            ),
          ),
        ),
        SizedBox(height: 2.h),
        Text(count, style: TextStyle(fontSize: 9.r, color: AppTheme.textFaint)),
      ],
    );
  }
}

class _OfferCard extends StatelessWidget {
  const _OfferCard({
    required this.offer,
    required this.onTap,
    required this.busy,
    this.onWithdraw,
  });

  final MyOffer offer;
  final VoidCallback onTap;
  final bool busy;

  /// `null` once the offer can no longer be taken back — see
  /// [ServiceApplication.canWithdraw].
  final VoidCallback? onWithdraw;

  @override
  Widget build(BuildContext context) {
    final application = offer.application;

    return InkWell(
      onTap: busy ? null : onTap,
      borderRadius: AppTheme.radius,
      child: Container(
        padding: EdgeInsets.all(13.r),
        decoration: BoxDecoration(
          color: AppTheme.card,
          borderRadius: AppTheme.radius,
          border: Border.all(
            color: application.isApproved ? AppTheme.accent : AppTheme.border,
            width: application.isApproved ? 1.4 : 1,
          ),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            Row(
              children: <Widget>[
                _statusPill(),
                const Spacer(),
                if (busy)
                  SizedBox(
                    width: 14.r,
                    height: 14.r,
                    child: CircularProgressIndicator(
                        strokeWidth: 2, color: AppTheme.accent),
                  )
                else
                  Icon(Icons.chevron_left,
                      size: 20.r, color: AppTheme.textFaint),
              ],
            ),
            SizedBox(height: 8.h),
            Text(
              offer.title,
              textAlign: TextAlign.right,
              textDirection: TextDirection.rtl,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: 13.r,
                color: AppTheme.textPrimary,
                height: 1.5,
              ),
            ),
            if (application.projectLocation.trim().isNotEmpty ||
                application.customerName.trim().isNotEmpty) ...<Widget>[
              SizedBox(height: 6.h),
              Row(
                mainAxisAlignment: MainAxisAlignment.end,
                children: <Widget>[
                  if (application.customerName.trim().isNotEmpty) ...<Widget>[
                    Text(
                      application.customerName,
                      style: TextStyle(
                          fontSize: 11.r, color: AppTheme.textSecondary),
                    ),
                    SizedBox(width: 4.w),
                    Icon(Icons.person_outline,
                        size: 12.r, color: AppTheme.textFaint),
                    SizedBox(width: 10.w),
                  ],
                  if (application.projectLocation
                      .trim()
                      .isNotEmpty) ...<Widget>[
                    Text(
                      application.projectLocation,
                      style: TextStyle(
                          fontSize: 11.r, color: AppTheme.textSecondary),
                    ),
                    SizedBox(width: 4.w),
                    Icon(Icons.place_outlined,
                        size: 12.r, color: AppTheme.textFaint),
                  ],
                ],
              ),
            ],
            SizedBox(height: 10.h),
            Divider(height: 1.h, color: AppTheme.divider),
            SizedBox(height: 10.h),
            // The offer itself, rendered by the same widget the customer sees
            // it through, so a contractor is never guessing at what was sent.
            QuoteLine(application: application),
            // A visit that has been agreed is a commitment in this
            // contractor's diary, so the list of their offers is where it has
            // to be visible — not only inside the project it was arranged on.
            if (application.hasVisit) ...<Widget>[
              SizedBox(height: 9.h),
              _visitLine(application),
            ],
            if (onWithdraw != null) ...<Widget>[
              SizedBox(height: 10.h),
              Align(
                alignment: Alignment.centerLeft,
                child: TextButton.icon(
                  onPressed: onWithdraw,
                  icon:
                      Icon(Icons.undo, size: 15.r, color: Colors.red.shade700),
                  label: Text(
                    'سحب العرض',
                    style:
                        TextStyle(fontSize: 12.r, color: Colors.red.shade700),
                  ),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }

  /// One line for the site visit, in the state it is actually in.
  Widget _visitLine(ServiceApplication application) {
    final bool confirmed =
        application.visitStatus == SiteVisitStatus.confirmed;
    final Color colour =
        confirmed ? AppTheme.accent : AppTheme.textSecondary;

    return Row(
      children: <Widget>[
        Icon(
          confirmed ? Icons.event_available_outlined : Icons.event_outlined,
          size: 14.r,
          color: colour,
        ),
        SizedBox(width: 5.w),
        Expanded(
          child: Text(
            '${confirmed ? 'معاينة' : application.visitStatus.label}: '
            '${formatVisitMoment(application.visitDateTime!)}',
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontSize: 11.r,
              fontWeight: confirmed ? FontWeight.bold : FontWeight.normal,
              color: colour,
            ),
          ),
        ),
      ],
    );
  }

  Widget _statusPill() {
    late final String label;
    late final Color color;

    if (offer.application.isApproved) {
      label = 'مقبول';
      color = AppTheme.accent;
    } else if (offer.application.isWithdrawn) {
      label = 'مسحوب';
      color = AppTheme.textSecondary;
    } else if (offer.application.isRejected) {
      label = 'غير مقبول';
      color = AppTheme.textSecondary;
    } else {
      label = 'قيد المراجعة';
      color = const Color(0xFFB07A05);
    }

    return Container(
      padding: EdgeInsets.symmetric(horizontal: 9.w, vertical: 4.h),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.10),
        borderRadius: BorderRadius.circular(20.r),
      ),
      child: Text(
        label,
        style: TextStyle(
            fontSize: 10.r, color: color, fontWeight: FontWeight.bold),
      ),
    );
  }
}
