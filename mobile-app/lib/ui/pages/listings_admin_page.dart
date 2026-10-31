// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/marketplace/listing_schema.dart';
import '../../data/models/listing_model.dart';
import '../../logic/listings_cubit/listings_cubit.dart';
import '../../logic/listings_cubit/listings_states.dart';
import '../../shared.dart';
import '../../styles/app_theme.dart';
import '../widgets/home/home_dialogs.dart';
import '../widgets/list_footer.dart';
import '../widgets/marketplace/listing_card.dart';
import 'listing_page.dart';

/// The review queue for سوق المواد والمعدات.
///
/// ## Why this screen exists at all
///
/// The marketplace had no review of any kind. 60% of the 624 listings in
/// production are contractor service adverts rather than goods — one account
/// posted the same fence advert 43 times — 21% name no city and 29% no price.
/// Nothing could have stopped any of it, because nothing looked.
///
/// Same three verbs as the property queue: approve for a run, refuse with a
/// reason, delete. The refusal dialog offers [kListingRejectReasons] as
/// one-tap chips, because typed reasons are reasons nobody types.
///
/// A moderator may never edit the listing itself — `firestore.rules` refuses
/// it, and the update branch that carries a decision is restricted to
/// `status`, `reviewNote`, `reviewedAt`, `reviewedBy` and `expiresAt`. The fix
/// for bad copy is a refusal that says what to change.
class ListingsAdminPage extends StatefulWidget {
  const ListingsAdminPage({super.key});

  @override
  State<ListingsAdminPage> createState() => _ListingsAdminPageState();
}

class _ListingsAdminPageState extends State<ListingsAdminPage> {
  final ScrollController _scroll = ScrollController();

  /// Per-row busy, not a global flag — deciding on one listing must not lock
  /// the whole queue.
  final Set<String> _busyIds = <String>{};

  @override
  void initState() {
    super.initState();
    context.read<ListingsCubit>().loadAdmin();
    _scroll.addListener(_onScroll);
  }

  @override
  void dispose() {
    _scroll.removeListener(_onScroll);
    _scroll.dispose();
    super.dispose();
  }

  void _onScroll() {
    if (!_scroll.hasClients) return;
    if (_scroll.position.pixels >
        _scroll.position.maxScrollExtent - 300.h) {
      context.read<ListingsCubit>().loadAdmin(more: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.surface,
      appBar: AppTheme.appBar(context, 'مراجعة عروض السوق'),
      body: BlocBuilder<ListingsCubit, ListingsStates>(
        buildWhen: (ListingsStates previous, ListingsStates current) =>
            current is ListingsAdminState,
        builder: (BuildContext context, ListingsStates state) {
          final ListingsCubit cubit = context.read<ListingsCubit>();
          final ListingsAdminState? admin =
              state is ListingsAdminState ? state : null;
          return Column(
            children: <Widget>[
              _filterBar(cubit),
              Expanded(
                child: RefreshIndicator(
                  onRefresh: () => cubit.loadAdmin(reset: true),
                  child: admin == null || (admin.loading && admin.isEmpty)
                      ? ListView(children: <Widget>[
                          Padding(
                            padding: EdgeInsets.symmetric(vertical: 80.h),
                            child:
                                const Center(child: CircularProgressIndicator()),
                          ),
                        ])
                      : admin.isEmpty
                          ? ListView(
                              physics: const AlwaysScrollableScrollPhysics(),
                              children: <Widget>[
                                ListingsEmptyState(
                                  icon: Icons.fact_check_outlined,
                                  message: admin.error != null
                                      ? 'تعذر تحميل القائمة، تحقق من الاتصال'
                                      : admin.filter == ListingStatus.pending
                                          ? 'لا توجد عروض بانتظار المراجعة'
                                          : 'لا توجد عروض في هذا التصنيف',
                                ),
                              ],
                            )
                          : ListView.builder(
                              controller: _scroll,
                              physics: const AlwaysScrollableScrollPhysics(),
                              padding: EdgeInsets.only(top: 4.h, bottom: 30.h),
                              itemCount: admin.listings.length + 1,
                              itemBuilder: (BuildContext ctx, int index) {
                                if (index == admin.listings.length) {
                                  return ListEndFooter(
                                    loading: admin.loadingMore,
                                    completed: admin.completed,
                                    error: admin.error == null
                                        ? null
                                        : 'تعذر تحميل المزيد من العروض',
                                    endLabel: 'نهاية القائمة',
                                    onLoadMore: () => cubit.loadAdmin(more: true),
                                    onRetry: () => cubit.loadAdmin(more: true),
                                  );
                                }
                                final Listing listing = admin.listings[index];
                                return ListingListTile(
                                  listing: listing,
                                  onTap: () => openListingPage(context, listing),
                                  trailing: _reviewFooter(listing),
                                );
                              },
                            ),
                ),
              ),
            ],
          );
        },
      ),
    );
  }

  Widget _filterBar(ListingsCubit cubit) {
    return SizedBox(
      height: 48.h,
      child: ListView(
        scrollDirection: Axis.horizontal,
        // RTL: the first chip belongs at the right edge.
        reverse: true,
        padding: EdgeInsets.symmetric(horizontal: 16.w, vertical: 8.h),
        children: <Widget>[
          for (final ListingStatus filter in ListingStatus.values.reversed)
            Padding(
              padding: EdgeInsets.only(right: 8.w),
              child: ChoiceChip(
                label: Text(filter.label, style: TextStyle(fontSize: 12.r)),
                selected: cubit.adminFilter == filter,
                selectedColor: AppTheme.tint,
                labelStyle: TextStyle(
                  fontSize: 12.r,
                  fontWeight: cubit.adminFilter == filter
                      ? FontWeight.bold
                      : FontWeight.normal,
                  color: cubit.adminFilter == filter
                      ? AppTheme.accent
                      : AppTheme.textSecondary,
                ),
                onSelected: (_) => cubit.loadAdmin(filter: filter),
              ),
            ),
        ],
      ),
    );
  }

  Widget _reviewFooter(Listing listing) {
    final bool busy = _busyIds.contains(listing.id);
    // The three things that made the old marketplace unusable, surfaced
    // instead of remembered: is this actually goods, does it say where, does
    // it say how much.
    final bool thin = listing.city.trim().isEmpty ||
        listing.price <= 0 && listing.priceText.trim().isEmpty ||
        listing.description.trim().length < 10;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        Container(
          margin: EdgeInsets.only(bottom: 8.h),
          padding: EdgeInsets.all(10.r),
          decoration: BoxDecoration(
            color: thin
                ? const Color(0xFFFFF8E6)
                : AppTheme.tint.withValues(alpha: .4),
            borderRadius: BorderRadius.circular(12.r),
          ),
          child: Text(
            <String>[
              'المعلن: ${listing.ownerName} — ${listing.ownerPhone}',
              'الصنف: ${listing.typeLabel} · ${listing.offerType.label}',
              if (listing.city.trim().isEmpty)
                '⚠ بدون مدينة — لن يظهر في أي فلتر موقع'
              else
                'الموقع: ${listing.city}'
                    '${listing.district.trim().isEmpty ? '' : ' — ${listing.district}'}',
              if (listing.price <= 0 && listing.priceText.trim().isEmpty)
                '⚠ بدون سعر — سيظهر «السعر عند الطلب»'
              else
                'السعر: ${listing.priceLabel}',
              if (listing.description.trim().length < 10)
                '⚠ الوصف قصير جداً أو فارغ',
              if (listing.images.isEmpty &&
                  listing.offerGroup != ListingOfferGroup.wanted)
                '⚠ بدون صور',
            ].join('\n'),
            style: TextStyle(
              fontSize: 11.r,
              height: 1.7,
              color:
                  thin ? const Color(0xFF7A5A05) : AppTheme.textSecondary,
            ),
          ),
        ),
        Row(
          children: <Widget>[
            ListingStatusPill(listing: listing),
            const Spacer(),
            if (busy)
              SizedBox(
                width: 18.r,
                height: 18.r,
                child: const CircularProgressIndicator(strokeWidth: 2),
              )
            else ...<Widget>[
              OutlinedButton(
                onPressed: () => _delete(listing),
                style: OutlinedButton.styleFrom(
                  side: const BorderSide(color: Color(0xFFB3261E)),
                  visualDensity: VisualDensity.compact,
                ),
                child: Text(
                  'حذف',
                  style: TextStyle(
                      fontSize: 11.5.r, color: const Color(0xFFB3261E)),
                ),
              ),
              SizedBox(width: 8.w),
              OutlinedButton(
                onPressed: () => _reject(listing),
                style: OutlinedButton.styleFrom(
                    visualDensity: VisualDensity.compact),
                child: Text('رفض', style: TextStyle(fontSize: 11.5.r)),
              ),
              SizedBox(width: 8.w),
              ElevatedButton(
                onPressed: () => _approve(listing),
                style: ElevatedButton.styleFrom(
                  elevation: 0,
                  backgroundColor: AppTheme.accent,
                  visualDensity: VisualDensity.compact,
                ),
                child: Text(
                  'اعتماد ونشر',
                  style: TextStyle(fontSize: 11.5.r, color: Colors.white),
                ),
              ),
            ],
          ],
        ),
      ],
    );
  }

  /// The runs a moderator can choose from. The catalogue's default sits in the
  /// middle; a fortnight suits a clearance the seller will exhaust, half a
  /// year a supplier's standing stock.
  static const List<int> _runOptions = <int>[
    7,
    14,
    30,
    kListingDurationDays,
    120,
    180,
  ];

  Future<void> _approve(Listing listing) async {
    final int? runDays = await _askForRun(context);
    // `null` is a dismissed sheet; nothing was decided.
    if (runDays == null || !mounted) return;

    setState(() => _busyIds.add(listing.id));
    final bool ok = await context.read<ListingsCubit>().decide(
          listing: listing,
          status: ListingStatus.approved,
          runDays: runDays,
        );
    if (!mounted) return;
    setState(() => _busyIds.remove(listing.id));
    if (ok) {
      showDoneToast('تم اعتماد العرض ونشره لمدة $runDays يوماً', context);
    } else {
      showAlertToast('تعذر اعتماد العرض', context);
    }
  }

  /// "Approve for how long?" — a sheet of runs, the default pre-selected. The
  /// same choice the website's queue offers, so a listing approved from either
  /// side lives exactly as long.
  Future<int?> _askForRun(BuildContext context) {
    return showModalBottomSheet<int>(
      context: context,
      backgroundColor: Colors.white,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20.r)),
      ),
      builder: (BuildContext ctx) => SafeArea(
        child: Padding(
          padding: EdgeInsets.fromLTRB(20.w, 16.h, 20.w, 12.h),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              Text(
                'مدة النشر',
                textAlign: TextAlign.start,
                style: TextStyle(fontSize: 16.r, fontWeight: FontWeight.bold),
              ),
              SizedBox(height: 4.h),
              Text(
                'تُحتسب المدة من لحظة الاعتماد لا من الإرسال، فلا يخسر العرض '
                'أياماً قضاها في الانتظار.',
                textAlign: TextAlign.start,
                style:
                    TextStyle(fontSize: 12.r, color: AppTheme.textSecondary),
              ),
              SizedBox(height: 12.h),
              Wrap(
                spacing: 8.w,
                runSpacing: 8.h,
                children: _runOptions.map((int days) {
                  final bool isDefault = days == kListingDurationDays;
                  return ChoiceChip(
                    label: Text('$days يوماً'),
                    selected: isDefault,
                    selectedColor: AppTheme.accent.withValues(alpha: 0.12),
                    labelStyle: TextStyle(
                      fontSize: 13.r,
                      fontWeight:
                          isDefault ? FontWeight.bold : FontWeight.normal,
                      color: isDefault ? AppTheme.accent : Colors.black87,
                    ),
                    onSelected: (_) => Navigator.of(ctx).pop(days),
                  );
                }).toList(),
              ),
              SizedBox(height: 8.h),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _reject(Listing listing) async {
    final String? note = await _askForReason(context);
    // `null` is a cancelled dialog; an empty string is a deliberate refusal
    // with no reason given. Only the first must abort.
    if (note == null || !mounted) return;

    setState(() => _busyIds.add(listing.id));
    final bool ok = await context.read<ListingsCubit>().decide(
          listing: listing,
          status: ListingStatus.rejected,
          note: note,
        );
    if (!mounted) return;
    setState(() => _busyIds.remove(listing.id));
    if (ok) {
      showDoneToast('تم رفض العرض وإبلاغ صاحبه', context);
    } else {
      showAlertToast('تعذر رفض العرض', context);
    }
  }

  Future<void> _delete(Listing listing) async {
    final bool confirmed = await showConfirmDialog(
      context,
      title: 'حذف العرض',
      message: 'سيتم حذف العرض نهائياً من قاعدة البيانات. '
          'استخدم «رفض» بدلاً من ذلك إذا أردت إبلاغ صاحبه بالسبب.',
      confirmText: 'حذف نهائي',
    );
    if (!confirmed || !mounted) return;

    setState(() => _busyIds.add(listing.id));
    final bool ok = await context.read<ListingsCubit>().deleteListing(listing, asModerator: true);
    if (!mounted) return;
    setState(() => _busyIds.remove(listing.id));
    if (ok) {
      showDoneToast('تم حذف العرض', context);
    } else {
      showAlertToast('تعذر حذف العرض', context);
    }
  }

  /// The refusal dialog: [kListingRejectReasons] as one-tap chips, plus free
  /// text. Tapping a chip fills the field rather than sending, so the
  /// moderator can append specifics before it goes.
  Future<String?> _askForReason(BuildContext context) {
    final TextEditingController controller = TextEditingController();
    return showDialog<String>(
      context: context,
      builder: (BuildContext ctx) => AlertDialog(
        backgroundColor: AppTheme.surface,
        title: Text('سبب الرفض', style: TextStyle(fontSize: 15.r)),
        content: SizedBox(
          width: double.maxFinite,
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                Wrap(
                  spacing: 6.w,
                  runSpacing: 6.h,
                  children: <Widget>[
                    for (final String reason in kListingRejectReasons)
                      ActionChip(
                        label: Text(reason, style: TextStyle(fontSize: 10.5.r)),
                        onPressed: () => controller.text = reason,
                      ),
                  ],
                ),
                SizedBox(height: 10.h),
                TextField(
                  controller: controller,
                  maxLength: 300,
                  maxLines: 3,
                  style: TextStyle(fontSize: 13.r),
                  decoration: InputDecoration(
                    hintText: 'يصل هذا النص لصاحب العرض — اشرح ما يجب تعديله',
                    hintStyle:
                        TextStyle(fontSize: 11.5.r, color: AppTheme.textFaint),
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(12.r),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
        actions: <Widget>[
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(),
            child: Text('إلغاء', style: TextStyle(fontSize: 13.r)),
          ),
          ElevatedButton(
            onPressed: () => Navigator.of(ctx).pop(controller.text.trim()),
            style: ElevatedButton.styleFrom(
              elevation: 0,
              backgroundColor: const Color(0xFFB3261E),
            ),
            child: Text(
              'رفض العرض',
              style: TextStyle(fontSize: 13.r, color: Colors.white),
            ),
          ),
        ],
      ),
    );
  }
}
