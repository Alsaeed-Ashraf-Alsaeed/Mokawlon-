// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/models/company_model.dart';
import '../../data/models/listing_model.dart';
import '../../logic/listings_cubit/listings_cubit.dart';
import '../../logic/listings_cubit/listings_states.dart';
import '../../logic/users_cubit/user_cubit.dart';
import '../../shared.dart';
import '../../styles/app_theme.dart';
import '../widgets/hides_while_scrolling_down.dart';
import '../widgets/home/home_dialogs.dart';
import '../widgets/list_footer.dart';
import '../widgets/marketplace/listing_card.dart';
import '../widgets/taken_down.dart';
import 'listing_form_page.dart';
import 'listing_page.dart';
import '../widgets/reads_again_when_shown.dart';
import '../widgets/nafath/nafath_guard.dart';

/// The menu's item on a good deals sold out (goods PT2c, partial plan §2.6): it opens «تعديل», whose quantity is empty for what it has now.
const String kListingRestate = 'اعرض كمية جديدة';

/// What «تعديل» says when the good could not be read whole, and the form is not opened (goods plan §6, word for word).
const String kListingEditUnreadable = 'تعذّر فتح الإعلان للتعديل، تحقق من الاتصال وحاول مرة أخرى';

/// «عروضي»: the signed-in seller's listings in every status — including the
/// refused ones, because this is the only place the refusal reason is shown,
/// and a refusal the seller cannot find reads as the app having eaten their
/// post.
class MyListingsPage extends StatefulWidget {
  const MyListingsPage({super.key, required this.user});

  final UserModel user;

  @override
  State<MyListingsPage> createState() => _MyListingsPageState();
}

class _MyListingsPageState extends State<MyListingsPage> with ReadsAgainWhenShown<MyListingsPage> {
  /// Shown again (a page above it popped, or its tab chosen again), or a push heard while it is on screen (a deal answered, a decision): the viewer's
  /// goods read again, quietly, the rows staying drawn until the server's land ([ListingsCubit.readMineAgain]).
  @override
  Future<void> readAgain() => context.read<ListingsCubit>().readMineAgain();

  /// The cubit's operations this screen starts itself (ListingsCubit.setAvailability and
  /// deleteListing), the only ones whose outcome it says.
  static const Set<String> _ownOperations = <String>{'availability', 'delete'};

  final ScrollController _scroll = ScrollController();

  /// Ids with a write in flight — one spinner per row, so a slow «إيقاف
  /// مؤقت» on one listing does not lock the whole page.
  final Set<String> _busyIds = <String>{};

  @override
  void initState() {
    super.initState();
    final ListingsCubit cubit = context.read<ListingsCubit>();
    // Opened: what the cubit holds is drawn at once and the server is asked, every time ([ListingsCubit.openMine]); `loadMine()` served the cubit's own
    // copy for five minutes, so a deal closed meanwhile (pathwalk 36) left the offer «منشور» until a pull.
    unawaited(cubit.openMine());
    _scroll.addListener(_onScroll);
  }

  @override
  void dispose() {
    _scroll.removeListener(_onScroll);
    _scroll.dispose();
    super.dispose();
  }

  /// Named, so `dispose` can remove it. An anonymous listener cannot be
  /// removed, and this one fires a billed page fetch.
  void _onScroll() {
    if (!_scroll.hasClients) return;
    final ListingsCubit cubit = context.read<ListingsCubit>();
    // A failed page waits for «إعادة المحاولة» or a refresh (ListingsCubit.mineFailed).
    if (cubit.mineFailed) return;
    if (_scroll.position.pixels >
        _scroll.position.maxScrollExtent - 300.h) {
      cubit.loadMine(more: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.surface,
      appBar: AppTheme.appBar(context, 'عروضي في السوق'),
      // Out of the way while the list scrolls DOWN, back when it scrolls up or ends (pathwalk item 51, the owner on 27 Nov 2026: «51-fix it»:
      // it sat over a card's bottom row mid-scroll, as «عقاراتي»'s did before 25 Nov). The room under the last row is its own
      // ([floatingButtonRoom]). With no list under it (the spinner, no offer) it shows.
      floatingActionButton: BlocBuilder<ListingsCubit, ListingsStates>(
        buildWhen: (ListingsStates previous, ListingsStates current) => current is MyListingsState,
        builder: (BuildContext context, ListingsStates state) {
          final bool noList = state is! MyListingsState || state.isEmpty;
          return HidesWhileScrollingDown(
            key: const ValueKey<String>('myListingsAddButton'),
            controller: _scroll,
            forceShown: noList,
            child: FloatingActionButton.extended(
              heroTag: 'addMyListing',
              backgroundColor: AppTheme.accent,
              onPressed: () => _openComposer(),
              icon: Icon(Icons.add_box_outlined, size: 20.r, color: Colors.white),
              label: Text(
                'إضافة عرض',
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
      body: BlocConsumer<ListingsCubit, ListingsStates>(
        // Only the two that concern this screen. `ListingsActionSuccessState`
        // is a transition, not a list, so it is listened to rather than built
        // from — building on it would clear the list under the reader.
        //
        // And only for what this screen starts: a pause, a deal's status, a
        // delete. The form opened over it shares the cubit and says its own
        // send's outcome, so hearing `publish` or `resubmit` here said it a
        // second time beneath the form — the cap twice (R22-P45-2).
        listenWhen: (ListingsStates p, ListingsStates c) => _ownOperations.contains(switch (c) {
              ListingsActionSuccessState(:final String operation) => operation,
              ListingsActionFailureState(:final String operation) => operation,
              _ => null,
            }),
        listener: (BuildContext context, ListingsStates state) {
          if (state is ListingsActionSuccessState) {
            showDoneToast(state.message, context);
          } else if (state is ListingsActionFailureState) {
            showAlertToast(
                ListingsCubit.failureText(state.error, otherwise: 'تعذر تنفيذ العملية، حاول مرة أخرى'), context);
          }
        },
        buildWhen: (ListingsStates previous, ListingsStates current) =>
            current is MyListingsState,
        builder: (BuildContext context, ListingsStates state) {
          final ListingsCubit cubit = context.read<ListingsCubit>();
          final MyListingsState? mine =
              state is MyListingsState ? state : null;
          return RefreshIndicator(
            onRefresh: () => cubit.loadMine(reset: true),
            child: mine == null || (mine.loading && mine.isEmpty)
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
                          ListingsEmptyState(
                            message: mine.error != null
                                ? 'تعذر تحميل عروضك، تحقق من الاتصال'
                                : 'لم تنشر أي عرض بعد.\n'
                                    'أضف عرضك وسيظهر في السوق بعد مراجعته '
                                    'واعتماده',
                          ),
                        ],
                      )
                    // `.builder`, not `children:` — the latter constructs every
                    // loaded tile, each holding a `RemoteImage`, on every
                    // rebuild.
                    : ListView.builder(
                        controller: _scroll,
                        physics: const AlwaysScrollableScrollPhysics(),
                        padding: EdgeInsets.only(top: 12.h, bottom: floatingButtonRoom(context)),
                        itemCount: mine.listings.length + 1,
                        itemBuilder: (BuildContext ctx, int index) {
                          if (index == mine.listings.length) {
                            return ListEndFooter(
                              loading: mine.loadingMore,
                              completed: mine.completed,
                              error: mine.error == null
                                  ? null
                                  : 'تعذر تحميل المزيد من العروض',
                              endLabel: 'لا توجد عروض أخرى',
                              onLoadMore: () => cubit.loadMine(more: true),
                              onRetry: () => cubit.loadMine(more: true),
                            );
                          }
                          final Listing listing = mine.listings[index];
                          // TAKEDOWN READ-ONLY: drawn as usual; opens nothing, offers nothing.
                          if (listing.takenDown) {
                            return ReadOnlyRow(
                              child: ListingListTile(listing: listing, onTap: () {}, trailing: const TakenDownFooter()),
                            );
                          }
                          return ListingListTile(
                            listing: listing,
                            onTap: () => openListingPage(context, listing),
                            trailing: _tileFooter(listing),
                          );
                        },
                      ),
          );
        },
      ),
    );
  }

  Widget _tileFooter(Listing listing) {
    final bool busy = _busyIds.contains(listing.id);
    // Approved and its run over, sold or not: retire_expired_listings never
    // reads the deal, so it switches a sold listing off too, and a switch
    // back on would loop (rev22's F1). That gates the switch.
    final bool runOver =
        listing.status == ListingStatus.approved && listing.isRunEnded;
    // The same, unsold — whether or not the worker's sweep has switched it off
    // yet (the site's sellerStatusOf, `runEnded`). That gates the notice: a
    // sold listing has nothing to resubmit for.
    final bool runEnded =
        runOver && listing.dealStatus != ListingDealStatus.sold;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        // The refusal, in red, above the actions — the reason is the only
        // thing that tells the seller what to change before trying again.
        if (listing.status == ListingStatus.rejected &&
            listing.reviewNote.trim().isNotEmpty)
          Container(
            margin: EdgeInsets.only(bottom: 8.h),
            padding: EdgeInsets.all(10.r),
            decoration: BoxDecoration(
              color: const Color(0xFFFDEDED),
              borderRadius: BorderRadius.circular(12.r),
              border: Border.all(color: const Color(0xFFF5C6C4)),
            ),
            child: Text(
              'سبب الرفض: ${listing.reviewNote}',
              style: TextStyle(
                fontSize: 11.5.r,
                height: 1.6,
                color: const Color(0xFF7A1F1A),
              ),
            ),
          ),
        // A listing whose run has ended is still approved and still in this
        // list, but is on no board, switched off or not: the sweep's switch is
        // exactly the case that needs this. No day count, by the owner's
        // answer (1 Nov 2026): the moderator picks the next run's length.
        if (runEnded)
          Container(
            margin: EdgeInsets.only(bottom: 8.h),
            padding: EdgeInsets.all(10.r),
            decoration: BoxDecoration(
              color: const Color(0xFFFFF8E6),
              borderRadius: BorderRadius.circular(12.r),
              border: Border.all(color: const Color(0xFFE8C86A)),
            ),
            child: Text(
              'انتهت مدة عرض هذا الإعلان فتوقف ظهوره في السوق — عدّله '
              'وأعد إرساله ليُعرض من جديد.',
              style: TextStyle(
                fontSize: 11.5.r,
                height: 1.6,
                color: const Color(0xFF7A5A05),
              ),
            ),
          ),
        // What deals have taken of a good still on offer (goods PT2c, partial plan §3.5).
        if (listing.partSoldLine != null)
          Padding(
            padding: EdgeInsets.only(bottom: 6.h),
            child: Text(
              listing.partSoldLine!,
              key: const ValueKey<String>('listingPartSold'),
              style: TextStyle(fontSize: 11.5.r, height: 1.5, color: AppTheme.textSecondary),
            ),
          ),
        Row(
          children: <Widget>[
            ListingStatusPill(listing: listing),
            // The API serves no listing view count (listingJsonFromApi reads it as 0), so the eye is
            // drawn only for a count there is, as «إعلاناتي» draws an advert's.
            if (listing.views > 0) ...<Widget>[
              SizedBox(width: 6.w),
              Icon(Icons.visibility_outlined,
                  size: 13.r, color: AppTheme.textFaint),
              SizedBox(width: 2.w),
              Text(
                '${listing.views}',
                style: TextStyle(fontSize: 11.r, color: AppTheme.textFaint),
              ),
            ],
            const Spacer(),
            if (busy)
              SizedBox(
                width: 16.r,
                height: 16.r,
                child: const CircularProgressIndicator(strokeWidth: 2),
              )
            else
              PopupMenuButton<String>(
                tooltip: 'إجراءات',
                icon: Icon(Icons.more_horiz,
                    size: 20.r, color: AppTheme.textSecondary),
                onSelected: (String action) => _handle(listing, action),
                itemBuilder: (BuildContext ctx) => <PopupMenuEntry<String>>[
                  // A met wanted post (0568) offers «حذف» only: it is closed for good (Listing.wishMet).
                  if (!listing.wishMet)
                  PopupMenuItem<String>(
                    value: 'edit',
                    child: Text(
                      listing.status == ListingStatus.rejected
                          ? 'تعديل وإعادة الإرسال'
                          : 'تعديل (يعيد المراجعة)',
                      style: TextStyle(fontSize: 12.5.r),
                    ),
                  ),
                  // Not over an ended run, sold or not: the sweep switches it
                  // off again within the interval, so «إعادة التشغيل» would
                  // loop.
                  if (listing.status == ListingStatus.approved && !runOver && !listing.wishMet)
                    PopupMenuItem<String>(
                      value: 'toggleActive',
                      child: Text(
                        listing.isActive ? 'إيقاف مؤقت' : 'إعادة التشغيل',
                        style: TextStyle(fontSize: 12.5.r),
                      ),
                    ),
                  // A good deals sold out goes back on sale only with what it has now (goods PT2c, partial plan §2.6): the door refuses
                  // «متاح» and «محجوز» (`restate_quantity`) until «تعديل» says it and it is approved, so the menu offers that instead.
                  if (listing.status == ListingStatus.approved && !listing.wishMet)
                    PopupMenuItem<String>(
                      value: listing.mustRestate ? 'restate' : 'deal',
                      child: Text(listing.mustRestate ? kListingRestate : 'تحديث حالة الصفقة',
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
        ),
      ],
    );
  }

  Future<void> _handle(Listing listing, String action) async {
    final ListingsCubit cubit = context.read<ListingsCubit>();
    switch (action) {
      case 'edit':
      case 'restate':
        // Whole, not the card: on the API the card has no description, no specs and no
        // uploads, and the form puts the listing back exactly as it is (H4d-2).
        setState(() => _busyIds.add(listing.id));
        final Listing? whole = await cubit.mineDetail(listing.id);
        if (!mounted) return;
        setState(() => _busyIds.remove(listing.id));
        // Never from the card (goods B3a, F18): it has no description, no answers and no uploads, and the save REPLACES the good, so a form
        // opened from it wiped them. A good deleted or hidden meanwhile leaves the list when it is read again.
        if (whole == null) {
          showAlertToast(kListingEditUnreadable, context);
          unawaited(cubit.readMineAgain());
          return;
        }
        _openComposer(existing: whole);
        return;
      case 'toggleActive':
        // Switched back on, it is shown again: Nafath first (0498). Switching off is never asked.
        if (!listing.isActive && (!await requireNafath(context) || !mounted)) return;
        setState(() => _busyIds.add(listing.id));
        await cubit.setAvailability(listing, isActive: !listing.isActive);
        if (!mounted) return;
        setState(() => _busyIds.remove(listing.id));
        return;
      case 'deal':
        final ListingDealStatus? next =
            await showModalBottomSheet<ListingDealStatus>(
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
                    style:
                        TextStyle(fontSize: 14.r, fontWeight: FontWeight.bold)),
                SizedBox(height: 6.h),
                // No «تم البيع / تم التأجير» on a sale or a rent: the chat closes those (D5; Listing.dealChoices says which).
                for (final ListingDealStatus status in listing.dealChoices)
                  ListTile(
                    title: Text(
                      // The words of what is offered: «تم البيع» on a sale, «تم التأجير» on a rent, «تمت تلبية الطلب» on a wish (goods plan §4.3);
                      // a rent rented out offers «متاح للتأجير مرة أخرى» (goods RT2, D3).
                      listing.dealChoiceWord(status),
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        fontSize: 13.r,
                        fontWeight: listing.dealStatus == status
                            ? FontWeight.bold
                            : FontWeight.normal,
                        color: listing.dealStatus == status
                            ? AppTheme.accent
                            : AppTheme.textPrimary,
                      ),
                    ),
                    onTap: () => Navigator.of(ctx).pop(status),
                  ),
                SizedBox(height: 8.h),
              ],
            ),
          ),
        );
        if (next == null || next == listing.dealStatus || !mounted) return;
        // Taken back from sold, it is on sale again: Nafath first (0498). Marking it sold or reserved is never asked.
        if (listing.dealStatus == ListingDealStatus.sold && (!await requireNafath(context) || !mounted)) return;
        setState(() => _busyIds.add(listing.id));
        await cubit.setAvailability(listing, dealStatus: next);
        if (!mounted) return;
        setState(() => _busyIds.remove(listing.id));
        return;
      case 'delete':
        final bool confirmed = await showConfirmDialog(
          context,
          title: 'حذف العرض',
          message: 'سيتم حذف العرض نهائيًا ولا يمكن التراجع.',
          confirmText: 'حذف نهائي',
        );
        if (!confirmed || !mounted) return;
        setState(() => _busyIds.add(listing.id));
        await cubit.deleteListing(listing);
        if (!mounted) return;
        setState(() => _busyIds.remove(listing.id));
        return;
    }
  }

  void _openComposer({Listing? existing}) {
    final ListingsCubit listings = context.read<ListingsCubit>();
    final UsersCubit users = context.read<UsersCubit>();
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (BuildContext ctx) => MultiBlocProvider(
          providers: <BlocProvider<dynamic>>[
            BlocProvider<ListingsCubit>.value(value: listings),
            BlocProvider<UsersCubit>.value(value: users),
          ],
          child: ListingFormPage(user: widget.user, existing: existing),
        ),
      ),
    );
  }
}
