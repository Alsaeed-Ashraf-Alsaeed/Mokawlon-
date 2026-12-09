// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../data/api/api_messages.dart';
import '../../data/api/properties_owner.dart' show kMineDealClosed, kMineDealOpen;
import '../../data/models/company_model.dart';
import '../../data/models/property_model.dart';
import '../../data/properties/property_schema.dart';
import '../../data/rega/rega_checks.dart' show FalView;
import '../../logic/properties_cubit/properties_cubit.dart';
import '../../logic/properties_cubit/properties_states.dart';
import '../../logic/users_cubit/user_cubit.dart';
import '../../shared.dart';
import '../../styles/app_theme.dart';
import '../widgets/hides_while_scrolling_down.dart';
import '../widgets/home/home_dialogs.dart';
import '../widgets/list_footer.dart';
import '../widgets/properties/deal_hint.dart';
import '../widgets/properties/my_property_card.dart';
import '../widgets/properties/property_card.dart';
import '../widgets/properties/property_strip.dart';
import '../widgets/rega/fal_check_card.dart';
import '../widgets/taken_down.dart';
import 'property_form_page.dart';
import '../widgets/reads_again_when_shown.dart';
import '../widgets/nafath/nafath_guard.dart';

/// What «تعديل» says when the advert could not be read whole, and the form is not opened: goods' sentence for the same case
/// (`kListingEditUnreadable`, goods plan §6), word for word.
const String kPropertyEditUnreadable = 'تعذّر فتح الإعلان للتعديل، تحقق من الاتصال وحاول مرة أخرى';

/// «عقاراتي»: the signed-in user's listings in every status — including the
/// refused ones, because this is the only place the rejection reason is
/// shown, and a refusal the author cannot find reads as the app having eaten
/// their post.
class MyPropertiesPage extends StatefulWidget {
  const MyPropertiesPage({super.key, required this.user});

  final UserModel user;

  @override
  State<MyPropertiesPage> createState() => _MyPropertiesPageState();
}

class _MyPropertiesPageState extends State<MyPropertiesPage> with ReadsAgainWhenShown<MyPropertiesPage> {
  /// Shown again (a page above it popped, or its tab chosen again), or a push heard while it is on screen (a deal answered, a decision): the advertiser's
  /// adverts read again, quietly, under the chip chosen, the rows staying drawn until the server's land ([PropertiesCubit.readMineAgain]).
  @override
  Future<void> readAgain() => context.read<PropertiesCubit>().readMineAgain();

  final ScrollController _scroll = ScrollController();
  final Set<String> _busyIds = <String>{};

  /// Whether the first-deal tip was dismissed before (A-1); null until the device's store has answered.
  bool? _dealTipSeen;

  /// A chip was tapped and its first page has not come yet: the list shows the spinner, not the last chip's rows.
  bool _switching = false;

  /// How many chips were chosen: the floating button shows again at each, whether or not a spinner stood between the lists.
  int _filterChoices = 0;

  @override
  void initState() {
    super.initState();
    final PropertiesCubit cubit = context.read<PropertiesCubit>();
    // Every visit opens on «الكل»: a chip left from the last visit would hide ads with nothing on screen saying why.
    // Opened on «الكل»: what the cubit holds is drawn at once and the server is asked, every time ([PropertiesCubit.openMine]); `loadMine()` served the
    // cubit's own copy with no time limit, so a deal closed meanwhile (the goods review's M4) left the advert «مفتوحة» until a pull.
    if (cubit.mineDeal == null) {
      unawaited(cubit.openMine());
    } else {
      unawaited(cubit.filterMine(null));
    }
    unawaited(_readDealTip());
    _scroll.addListener(() {
      // A failed page waits for «إعادة المحاولة» or a refresh (PropertiesCubit.mineFailed).
      if (cubit.mineFailed) return;
      if (_scroll.position.pixels >
          _scroll.position.maxScrollExtent - 300.h) {
        cubit.loadMine(more: true);
      }
    });
  }

  @override
  void dispose() {
    _scroll.dispose();
    super.dispose();
  }

  Future<void> _readDealTip() async {
    bool seen;
    try {
      seen = (await SharedPreferences.getInstance()).getBool(kDealTipSeenKey) ?? false;
    } catch (_) {
      // A store that cannot be read shows no tip, rather than the same tip at every opening.
      seen = true;
    }
    if (mounted) setState(() => _dealTipSeen = seen);
  }

  Future<void> _dismissDealTip() async {
    setState(() => _dealTipSeen = true);
    try {
      await (await SharedPreferences.getInstance()).setBool(kDealTipSeenKey, true);
    } catch (_) {
      // Gone for this opening; it may come back at the next.
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.surface,
      appBar: AppTheme.appBar(context, 'عقاراتي'),
      // Out of the way while the list scrolls DOWN, back when it scrolls up or ends (pathwalk, walk item 27: it sat over a card's bottom
      // row and hid its «تعديل» and «…»). The room under the last card stays ([floatingButtonRoom]: this page's own constant until 27 Nov,
      // shared since). With no list under it (the spinner, no ad) it shows; a filter chosen shows it again through [_filterChoices].
      floatingActionButton: BlocBuilder<PropertiesCubit, PropertiesStates>(
        buildWhen: (PropertiesStates previous, PropertiesStates current) => current is PropertiesMineState,
        builder: (BuildContext context, PropertiesStates state) {
          final bool noList = state is! PropertiesMineState || state.isEmpty;
          return HidesWhileScrollingDown(
            key: const ValueKey<String>('myPropertiesAddButton'),
            controller: _scroll,
            forceShown: noList,
            resetToken: _filterChoices,
            child: FloatingActionButton.extended(
              heroTag: 'addMyProperty',
              backgroundColor: AppTheme.accent,
              onPressed: () => _openComposer(),
              icon: Icon(Icons.add_home_work_outlined, size: 20.r, color: Colors.white),
              label: Text(
                'إضافة عقار',
                style: TextStyle(
                  fontSize: 13.r,
                  color: Colors.white,
                  fontWeight: FontWeight.bold,
                ),
              ),
            ),
          );
        },
      ),
      body: BlocBuilder<PropertiesCubit, PropertiesStates>(
        buildWhen: (PropertiesStates previous, PropertiesStates current) =>
            current is PropertiesMineState,
        builder: (BuildContext context, PropertiesStates state) {
          final PropertiesCubit cubit = context.read<PropertiesCubit>();
          final PropertiesMineState? mine =
              state is PropertiesMineState ? state : null;
          final Widget list = RefreshIndicator(
            onRefresh: () => cubit.loadMine(reset: true),
            child: mine == null || _switching
                ? ListView(children: <Widget>[
                    Padding(
                      padding: EdgeInsets.symmetric(vertical: 80.h),
                      child: const Center(child: CircularProgressIndicator()),
                    ),
                  ])
                : mine.isEmpty
                    ? ListView(
                        physics: const AlwaysScrollableScrollPhysics(),
                        children: <Widget>[
                          PropertiesEmptyState(
                            message: mine.hasError
                                ? 'تعذر تحميل عقاراتك، تحقق من الاتصال'
                                : _emptyMessage(cubit.mineDeal),
                          ),
                        ],
                      )
                    // `.builder`, not `children:` — the latter constructs
                    // every loaded tile (each holding a `RemoteImage`) on
                    // every rebuild; the pattern is `my_sponsored_ads_page`.
                    : ListView.builder(
                        controller: _scroll,
                        physics: const AlwaysScrollableScrollPhysics(),
                        padding: EdgeInsets.only(top: 12.h, bottom: floatingButtonRoom(context)),
                        itemCount: mine.properties.length + 1,
                        itemBuilder: (BuildContext ctx, int index) {
                          if (index == mine.properties.length) {
                            return ListEndFooter(
                              loading: mine.loadingMore,
                              completed: mine.completed,
                              error: mine.error == null
                                  ? null
                                  : 'تعذر تحميل المزيد من الإعلانات',
                              endLabel: 'لا توجد إعلانات أخرى',
                              onLoadMore: () => cubit.loadMine(more: true),
                              onRetry: () => cubit.loadMine(more: true),
                            );
                          }
                          final Property property = mine.properties[index];
                          // TAKEDOWN READ-ONLY: drawn as usual; opens nothing, offers nothing.
                          if (property.takenDown) {
                            return ReadOnlyRow(
                              child: MyPropertyCard(property: property, onTap: () {}, takenDown: true),
                            );
                          }
                          return MyPropertyCard(
                            property: property,
                            onTap: () => openPropertyPage(context, property),
                            notices: _notices(property),
                            actions: _actions(property),
                          );
                        },
                      ),
          );
          // The first-deal tip (A-1): once, above the list, when there is an ad it is about. The list sits in the same place
          // with or without the tip, so the tip coming and going does not rebuild it (and throw the person back to the top).
          final bool tip = _dealTipSeen == false && mine != null && mine.properties.any(showsDealHint);
          // The chips, once the list has answered, and not over an owner with no ad at all (nothing to filter).
          final bool chips = mine != null && (cubit.mineDeal != null || !mine.isEmpty || mine.hasError || _switching);
          return Column(children: <Widget>[
            if (chips) _dealChips(cubit),
            if (tip) DealFirstTip(onDismiss: _dismissDealTip) else const SizedBox.shrink(),
            Expanded(child: list),
          ]);
        },
      ),
    );
  }

  /// «الكل» · «المفتوحة» · «المغلقة» (owner, 12 Nov 2026, first-hand: «add filters my properties page with closed and opened»).
  static const List<(String?, String)> _kDealChips = <(String?, String)>[
    (null, 'الكل'),
    (kMineDealOpen, 'المفتوحة'),
    (kMineDealClosed, 'المغلقة'),
  ];

  Widget _dealChips(PropertiesCubit cubit) {
    // A wrap, not a scrolling row: every chip stays in view on a narrow phone (as the moderators' queue tabs).
    return Padding(
      padding: EdgeInsets.fromLTRB(16.w, 10.h, 16.w, 0),
      child: Align(
        alignment: AlignmentDirectional.centerStart,
        child: Wrap(
          spacing: 8.w,
          runSpacing: 6.h,
          children: <Widget>[
            for (final (String? deal, String label) in _kDealChips)
              ChoiceChip(
                key: ValueKey<String>('mine-deal-${deal ?? 'all'}'),
                label: Text(label, style: TextStyle(fontSize: 12.5.r)),
                selected: cubit.mineDeal == deal,
                selectedColor: AppTheme.accent.withValues(alpha: 0.12),
                onSelected: (_) => _selectDeal(cubit, deal),
              ),
          ],
        ),
      ),
    );
  }

  Future<void> _selectDeal(PropertiesCubit cubit, String? deal) async {
    if (deal == cubit.mineDeal || _switching) return;
    setState(() {
      _switching = true;
      _filterChoices++;
    });
    try {
      await cubit.filterMine(deal);
    } finally {
      if (mounted) setState(() => _switching = false);
    }
  }

  static String _emptyMessage(String? deal) {
    switch (deal) {
      case kMineDealClosed:
        return 'لا توجد عقارات مغلقة.\nيُغلق العقار حين يتم بيعه أو تأجيره';
      case kMineDealOpen:
        return 'لا توجد عقارات مفتوحة';
      default:
        return 'لم تنشر أي إعلان عقاري بعد.\nأضف عقارك وسيظهر بعد مراجعته واعتماده';
    }
  }

  /// What the owner must read about this ad, drawn inside its card, under the photo row.
  List<Widget> _notices(Property property) {
    final bool needsFreshLicence = property.isLicenceExpired &&
        property.offerGroup != PropertyOfferGroup.wanted;
    return <Widget>[
        // The refusal, in red, above the actions — the reason is the only
        // thing that tells the author what to change before trying again.
        if (property.status == PropertyStatus.rejected &&
            property.reviewNote.trim().isNotEmpty)
          Container(
            margin: EdgeInsets.only(bottom: 8.h),
            padding: EdgeInsets.all(10.r),
            decoration: BoxDecoration(
              color: const Color(0xFFFDEDED),
              borderRadius: BorderRadius.circular(12.r),
              border: Border.all(color: const Color(0xFFF5C6C4)),
            ),
            child: Text(
              'سبب الرفض: ${property.reviewNote}',
              style: TextStyle(
                fontSize: 11.5.r,
                height: 1.6,
                color: const Color(0xFF7A1F1A),
              ),
            ),
          ),
        // Hidden by the FAL's end (0484): the renewal brings it back by itself, with no review (the owner, 18 Nov 2026).
        if (property.falHidden)
          Container(
            key: ValueKey<String>('myPropertyFalHidden-${property.id}'),
            margin: EdgeInsets.only(bottom: 8.h),
            padding: EdgeInsets.all(10.r),
            decoration: BoxDecoration(
              color: const Color(0xFFFDEDED),
              borderRadius: BorderRadius.circular(12.r),
              border: Border.all(color: const Color(0xFFF5C6C4)),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                Text(
                  MyPropertiesFalText.hidden,
                  style: TextStyle(fontSize: 11.5.r, height: 1.6, color: const Color(0xFF7A1F1A)),
                ),
                Align(
                  alignment: AlignmentDirectional.centerEnd,
                  child: TextButton(
                    key: ValueKey<String>('myPropertyFalRenew-${property.id}'),
                    onPressed: _renewFal,
                    child: Text('تحقق من رخصة فال', style: TextStyle(fontSize: 12.5.r, fontWeight: FontWeight.bold)),
                  ),
                ),
              ],
            ),
          ),
        if (needsFreshLicence && property.status == PropertyStatus.approved && !property.falHidden)
          Container(
            margin: EdgeInsets.only(bottom: 8.h),
            padding: EdgeInsets.all(10.r),
            decoration: BoxDecoration(
              color: const Color(0xFFFFF8E6),
              borderRadius: BorderRadius.circular(12.r),
              border: Border.all(color: const Color(0xFFE8C86A)),
            ),
            child: Text(
              PublishedAdEditText.licenceLapsed,
              style: TextStyle(
                fontSize: 11.5.r,
                height: 1.6,
                color: const Color(0xFF7A5A05),
              ),
            ),
          ),
        // Where a deal is closed (A-1): in the chat of the person who took it, which is what earns a rating.
        if (showsDealHint(property)) const DealHint(),
    ];
  }

  /// «تحقق من رخصة فال»: the FAL card in a sheet. A valid check is the renewal (rega_check_record): the hidden
  /// advertisements come back by themselves and the server tells the owner «عادت إعلاناتك»; the list reads again.
  Future<void> _renewFal() async {
    final bool? renewed = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      backgroundColor: AppTheme.surface,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20.r))),
      builder: (BuildContext ctx) => SafeArea(
        child: Padding(
          padding: EdgeInsets.fromLTRB(16.w, 16.h, 16.w, 16.h + MediaQuery.of(ctx).viewInsets.bottom),
          child: FalCheckCard(onChanged: (FalView? fal) {
            if (fal?.current == true) Navigator.of(ctx).pop(true);
          }),
        ),
      ),
    );
    if (!mounted || renewed != true) return;
    showDoneToast(MyPropertiesFalText.renewed, context);
    await readAgain();
  }

  /// The end of the card's bottom row (the owner, 16 Nov 2026: the edit button in the card it edits): «تعديل» in sight,
  /// the rest under «إجراءات». While one of them runs, the spinner stands where the menu was and «تعديل» waits.
  Widget _actions(Property property) {
    final bool busy = _busyIds.contains(property.id);
    final bool needsFreshLicence = property.isLicenceExpired &&
        property.offerGroup != PropertyOfferGroup.wanted;
    // Approved, and its licence lapsed or its run over, closed or not: no
    // switch is offered (rev22's F1). A lapsed licence: the sweep switches it
    // off again within the interval and never reads the deal, and the server
    // refuses the switch outright (422 licence_expired). An ended run: no
    // sweep touches it, but the board leaves an ended run out, so switching
    // it on would show it to nobody.
    final bool runOver = property.status == PropertyStatus.approved &&
        (property.isLicenceExpired || property.isExpired);
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        // The form says the rest: its button reads «إعادة الإرسال للمراجعة» on an edit. Flexible: past the share the
        // card gives the actions, the label takes an ellipsis. NOT on a closed ad (pathwalk F39, the owner on 25 Nov 2026: «fix it»):
        // a sold or rented advert is history, and an edit of it would send it back to the moderators; the menu keeps the
        // deal's reopening, which is what puts it back on the board.
        if (property.dealStatus != PropertyDealStatus.closed)
          Flexible(
            child: TextButton.icon(
              key: ValueKey<String>('myPropertyEdit-${property.id}'),
              onPressed: busy ? null : () => _handle(property, 'edit'),
              style: TextButton.styleFrom(
                foregroundColor: AppTheme.accent,
                padding: EdgeInsets.symmetric(horizontal: 10.w),
              ),
              icon: Icon(Icons.edit_outlined, size: 15.r),
              // A published advertisement is not edited (legal issue 6): its «تعديل» says why in a dialog, so it never reads
              // «وإعادة الإرسال», which only an unpublished one can do.
              label: Text(
                property.status == PropertyStatus.rejected ||
                        (needsFreshLicence && property.status != PropertyStatus.approved)
                    ? 'تعديل وإعادة الإرسال'
                    : 'تعديل',
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(fontSize: 12.5.r, fontWeight: FontWeight.bold),
              ),
            ),
          ),
        if (busy)
          Padding(
            padding: EdgeInsets.symmetric(horizontal: 14.w),
            child: SizedBox(
              width: 16.r,
              height: 16.r,
              child: const CircularProgressIndicator(strokeWidth: 2),
            ),
          )
        else
          PopupMenuButton<String>(
            tooltip: 'إجراءات',
            icon: Icon(Icons.more_horiz,
                size: 20.r, color: AppTheme.textSecondary),
            onSelected: (String action) => _handle(property, action),
            itemBuilder: (BuildContext ctx) => <PopupMenuEntry<String>>[
              // No switch on a FAL-hidden advertisement either: the server refuses it (fal_hidden) until the renewal. A met
              // «مطلوب» post (0570) offers «حذف» only: it is closed for good (Property.wishMet).
              if (property.status == PropertyStatus.approved && !runOver && !property.falHidden && !property.wishMet)
                PopupMenuItem<String>(
                  value: 'toggleActive',
                  child: Text(
                    property.isActive ? 'إيقاف مؤقت' : 'إعادة التشغيل',
                    style: TextStyle(fontSize: 12.5.r),
                  ),
                ),
              if (property.status == PropertyStatus.approved && !property.wishMet)
                PopupMenuItem<String>(
                  value: 'deal',
                  child: Text('تحديث حالة الصفقة',
                      style: TextStyle(fontSize: 12.5.r)),
                ),
              PopupMenuItem<String>(
                value: 'delete',
                child: Text(
                  'حذف',
                  style: TextStyle(
                      fontSize: 12.5.r, color: const Color(0xFFB3261E)),
                ),
              ),
            ],
          ),
      ],
    );
  }

  Future<void> _handle(Property property, String action) async {
    final PropertiesCubit cubit = context.read<PropertiesCubit>();
    switch (action) {
      case 'edit':
        // A PUBLISHED advertisement is not edited (legal issue 6; the owner, 7 Dec 2026, first-hand: «tell the user that the add
        // can't be edited after publsihg as an alert dialog and editing is not allowed due to regulations», «but they can delete
        // and make a new one»). The dialog, and no form: the server refuses the save too (409 `property_published`).
        if (property.status == PropertyStatus.approved) {
          await showPublishedAdEditDialog(context);
          return;
        }
        // Whole, not the card: on the API the card has no description, no specs and no
        // uploads, and the form puts the advertisement back exactly as it is (H4e-3).
        setState(() => _busyIds.add(property.id));
        final Property? whole = await cubit.mineDetail(property.id);
        if (!mounted) return;
        setState(() => _busyIds.remove(property.id));
        // Never from the card (goods' F18, found here by goods): it has no description, no specs and no uploads, and the save
        // REPLACES the advert, so a form opened from it wiped them. An advert deleted meanwhile leaves the list when it is read again.
        if (whole == null) {
          showAlertToast(kPropertyEditUnreadable, context);
          unawaited(cubit.readMineAgain());
          return;
        }
        // Approved since the list was read: the detail is the fresher word, and it says the same dialog.
        if (whole.status == PropertyStatus.approved) {
          await showPublishedAdEditDialog(context);
          return;
        }
        _openComposer(existing: whole);
        return;
      case 'toggleActive':
        // Switched back on, it is shown again: Nafath first (0498). Switching off is never asked.
        if (!property.isActive && (!await requireNafath(context) || !mounted)) return;
        setState(() => _busyIds.add(property.id));
        final bool ok = await cubit.setOwnerFlags(
          property: property,
          isActive: !property.isActive,
        );
        if (!mounted) return;
        setState(() => _busyIds.remove(property.id));
        if (!ok) showAlertToast(PublishedAdEditText.failure(_failure(cubit), otherwise: 'تعذر تحديث الإعلان'), context);
        return;
      case 'deal':
        final PropertyDealStatus? next =
            await showModalBottomSheet<PropertyDealStatus>(
          context: context,
          backgroundColor: AppTheme.surface,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.vertical(top: Radius.circular(20.r)),
          ),
          builder: (BuildContext ctx) => SafeArea(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                SizedBox(height: 12.h),
                Text('حالة الصفقة',
                    style: TextStyle(
                        fontSize: 14.r, fontWeight: FontWeight.bold)),
                SizedBox(height: 6.h),
                // No «تم البيع / تم التأجير» on a sale or a rental: the chat closes those (dealChoicesFor says which).
                for (final PropertyDealStatus status in dealChoicesFor(property))
                  ListTile(
                    // The closed choice says the offer's own verb, as the pill it leads to will («تم التأجير» on a rental).
                    title: Text(status == PropertyDealStatus.closed ? closedAdWord(property.offerGroup) : status.label,
                        textAlign: TextAlign.center,
                        style: TextStyle(
                          fontSize: 13.r,
                          fontWeight: property.dealStatus == status
                              ? FontWeight.bold
                              : FontWeight.normal,
                          color: property.dealStatus == status
                              ? AppTheme.accent
                              : AppTheme.textPrimary,
                        )),
                    onTap: () => Navigator.of(ctx).pop(status),
                  ),
                SizedBox(height: 8.h),
              ],
            ),
          ),
        );
        if (next == null || next == property.dealStatus || !mounted) return;
        // Taken back from closed, it is offered again: Nafath first (0498). Closing or reserving is never asked.
        if (property.dealStatus == PropertyDealStatus.closed && (!await requireNafath(context) || !mounted)) return;
        setState(() => _busyIds.add(property.id));
        final bool ok =
            await cubit.setOwnerFlags(property: property, dealStatus: next);
        if (!mounted) return;
        setState(() => _busyIds.remove(property.id));
        if (!ok) showAlertToast(PublishedAdEditText.failure(_failure(cubit), otherwise: 'تعذر تحديث حالة الصفقة'), context);
        return;
      case 'delete':
        final bool confirmed = await showConfirmDialog(
          context,
          title: 'حذف الإعلان العقاري',
          message: 'سيتم حذف الإعلان نهائيًا ولا يمكن التراجع.',
          confirmText: 'حذف نهائي',
        );
        if (!confirmed || !mounted) return;
        setState(() => _busyIds.add(property.id));
        final bool ok = await cubit.deleteProperty(property);
        if (!mounted) return;
        setState(() => _busyIds.remove(property.id));
        if (!ok) showAlertToast(writeFailureText(_failure(cubit), otherwise: 'تعذر حذف الإعلان'), context);
        return;
    }
  }

  /// Why the cubit's write just failed, as its failure state names it — the server's code on the API, which
  /// [PublishedAdEditText.failure] says: «انتهت مدة عرض هذا الإعلان…» for a run that ended while the page
  /// was open, where this page said «تعذر تحديث الإعلان». Read as the form reads it (H4e-2): the failure is the
  /// cubit's last emit before it answers false, after the list it reads again on a stale switch.
  static String? _failure(PropertiesCubit cubit) {
    final PropertiesStates state = cubit.state;
    return state is PropertiesActionFailureState ? state.error : null;
  }

  void _openComposer({Property? existing}) {
    final PropertiesCubit properties = context.read<PropertiesCubit>();
    final UsersCubit users = context.read<UsersCubit>();
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (BuildContext ctx) => MultiBlocProvider(
          providers: [
            BlocProvider<PropertiesCubit>.value(value: properties),
            BlocProvider<UsersCubit>.value(value: users),
          ],
          child: PropertyFormPage(
            user: widget.user,
            cubit: users,
            existing: existing,
          ),
        ),
      ),
    );
  }
}

/// «عقاراتي»'s words for a PUBLISHED advertisement, which is not edited (legal issue 6; the owner, 7 Dec 2026: «the add can't be
/// edited after publsihg … editing is not allowed due to regulations», «but they can delete and make a new one»; REGA's
/// advertising rules, Art. 8(9)).
abstract final class PublishedAdEditText {
  static const String title = 'لا يمكن تعديل الإعلان بعد نشره';
  // «النقاط الثلاث»: the card's menu is an icon (⋯) whose name, «إجراءات», is only its tooltip, so the sentence names what is seen.
  static const String body = 'تمنع أنظمة الهيئة العامة للعقار تعديل محتوى الإعلان العقاري بعد نشره. إن أردت تغيير شيء فيه، '
      'فاحذف الإعلان من زر النقاط الثلاث في بطاقته، ثم أضف إعلانًا جديدًا بالبيانات الصحيحة، وسيُراجَع قبل نشره.';
  static const String ok = 'حسنًا';

  /// The card's banner on a published advertisement whose ad licence has lapsed: it was «… ثم جدّد الإعلان», an edit.
  static const String licenceLapsed = 'انتهت صلاحية ترخيص الإعلان فتوقف عرضه — لا يمكن تعديل الإعلان بعد نشره، فأصدر ترخيصًا '
      'جديدًا من منصة الهيئة العامة للعقار ثم احذف هذا الإعلان وأضف إعلانًا جديدًا به.';

  /// A switch refused because the 60-day run ended while the page was open (422 `run_ended`). The code is the goods' too, and
  /// kApiMessages says theirs («عدّله وأعد إرساله»): a property advertisement is not edited, so this page says its own.
  static const String runEnded = 'انتهت مدة عرض هذا الإعلان، والإعلان العقاري لا يُعدَّل بعد نشره — احذفه وأضف إعلانًا جديدًا '
      'ليُعرض من جديد';

  /// What this page says for a refused write: [runEnded] for an ended run, else the code's sentence, else [otherwise].
  static String failure(String? code, {required String otherwise}) =>
      code == 'run_ended' ? runEnded : writeFailureText(code, otherwise: otherwise);
}

/// The alert «تعديل» opens on a published advertisement: why it cannot be edited, and what the owner can do instead.
Future<void> showPublishedAdEditDialog(BuildContext context) => showDialog<void>(
      context: context,
      builder: (BuildContext ctx) => AlertDialog(
        key: const ValueKey<String>('publishedAdEditDialog'),
        backgroundColor: Colors.white,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20.r)),
        title: Text(
          PublishedAdEditText.title,
          textAlign: TextAlign.right,
          textDirection: TextDirection.rtl,
          style: TextStyle(fontSize: 16.r, fontWeight: FontWeight.bold, color: AppTheme.accent),
        ),
        content: Text(
          PublishedAdEditText.body,
          textAlign: TextAlign.right,
          textDirection: TextDirection.rtl,
          style: TextStyle(fontSize: 13.r, height: 1.6, color: Colors.black87),
        ),
        actions: <Widget>[
          ElevatedButton(
            key: const ValueKey<String>('publishedAdEditOk'),
            style: ElevatedButton.styleFrom(
              backgroundColor: AppTheme.accent,
              foregroundColor: Colors.white,
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10.r)),
            ),
            onPressed: () => Navigator.of(ctx).pop(),
            child: Text(PublishedAdEditText.ok, style: TextStyle(fontSize: 13.r)),
          ),
        ],
      ),
    );

/// «إعلاناتي»'s words for an advertisement hidden by its broker's FAL ending (0484).
abstract final class MyPropertiesFalText {
  static const String hidden = 'انتهت رخصة فال فأُخفي هذا الإعلان — جدّد الرخصة لدى الهيئة العامة للعقار ثم تحقق منها هنا، '
      'ويعود الإعلان من تلقاء نفسه دون مراجعة جديدة.';
  static const String renewed = 'تم التحقق من رخصة فال — عادت إعلاناتك المخفية';
}
