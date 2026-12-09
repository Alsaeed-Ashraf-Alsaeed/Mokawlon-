// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/api/chat_store.dart' show ChatOpened, ChatParty;
import '../../data/mod_cancel_words.dart' show kModCancelCardLine;
import '../../data/models/asked_service_model.dart';
import '../../data/models/chat_thread_model.dart';
import '../../data/models/my_offer.dart';
import '../../data/models/service_application_model.dart';
import '../../logic/chat_cubit/chat_cubit.dart';
import '../../logic/users_cubit/user_cubit.dart';
import '../../main.dart' show userPhone;
import '../../logic/users_cubit/users_states.dart';
import '../../shared.dart';
import '../../styles/app_theme.dart';
import '../widgets/applications_section.dart' show kBlockClosedLockLine, kWithdrawConfirmLine;
import '../widgets/home/animations.dart';
import '../widgets/list_footer.dart';
import '../widgets/quotes/offer_door_run.dart';
import '../widgets/quotes/offer_updates.dart';
import '../widgets/quotes/quote_widgets.dart';
import 'chat_room_page.dart';
import 'my_quote_page.dart';
import '../widgets/reads_again_when_shown.dart';
import '../widgets/nafath/nafath_guard.dart';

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
  OfferSort _sort = OfferSort.latest;
  OfferCounts? _counts;

  /// Set while a tapped row is fetching its project, so exactly that row shows
  /// a spinner instead of the whole list going blank.
  String? _openingKey;

  /// Set while «مراسلة العميل» is opening a won offer's conversation, so that one button shows a spinner.
  String? _messagingKey;

  @override
  void initState() {
    super.initState();
    _usersCubit = BlocProvider.of<UsersCubit>(context);
    _filter = _usersCubit.myOffersFilter;
    _sort = _usersCubit.myOffersSort;
    _counts = _usersCubit.myOffersCounts;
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
      await _usersCubit.paginateMyOffers(filter: _filter, sort: _sort, reset: reset);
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
    await _reloadFromTop();
  }

  Future<void> _changeSort(OfferSort sort) async {
    if (sort == _sort || _paginating) return;
    setState(() {
      _sort = sort;
      _completed = false;
      _error = null;
    });
    await _reloadFromTop();
  }

  /// The chip or the order changed: the first page again, and the list back at its top.
  Future<void> _reloadFromTop() async {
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
          // Withdrawn, the offer is closed for good on its project (the owner, 23 Nov 2026; 0510): said before, not after.
          content: Text(
            kWithdrawConfirmLine,
            key: const ValueKey<String>('withdrawConfirmLine'),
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

    _usersCubit.lastQuoteFailureDetail = null;
    final OfferDoorResult r = await runOfferDoor(
      door: () async {
        try {
          await _usersCubit.withdrawOfferFromCubit(offer);
          return true;
        } catch (_) {
          // The cubit's refusals are user-facing Arabic already — on the API a named one: a quote the customer has decided on, or
          // withdrawn too often inside the hour (0307); its status and reason are in `lastQuoteFailureDetail`.
          return false;
        }
      },
      failure: () => _usersCubit.lastQuoteFailureDetail,
      // No answer: the OFFER ITSELF is read (one D12 read) BEFORE the failed line, and the list is then reset. The list is never the
      // evidence: it is filtered («نشط» does not hold a withdrawn offer) and paged (an offer past the first page is not in a reset's
      // first page), so a withdrawal that landed read as «not sent» there (A-F1).
      readFresh: () async {
        ServiceApplication? fresh;
        try {
          fresh = await _usersCubit.loadMyApplicationOn(offer.projectApiId);
        } catch (_) {
          fresh = null;
        }
        await _loadMore(reset: true);
        return fresh;
      },
      sentEvidence: (ServiceApplication fresh) => fresh.isWithdrawn,
      otherwise: 'تعذر سحب العرض، حاول مرة أخرى',
    );
    if (!mounted) return;
    if (r.outcome == OfferDoorOutcome.sent) {
      showDoneToast('تم سحب عرضك', context);
      // The list read again, as the project page's own door does: an offer is drawn under the chip the SERVER put it in
      // (MyOffer.standing), so the status changed here left a withdrawn offer under «نشط», and only a page reports the chips'
      // numbers (pathwalk seedT P13, 9 Dec 2026). Not again when the helper already read it (it resets the list itself).
      if (!r.readDone) await _loadMore(reset: true);
      return;
    }
    // Said first; the list is read again only when the offer moved under it (a 409, a 404), once, and never after a meter.
    sayOfferLine(context, r.sentence ?? kOfferSendFailedLine);
    if (r.outcome == OfferDoorOutcome.refusedReadAgain) await _loadMore(reset: true);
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

  /// «مراسلة العميل» on an offer the customer accepted (the owner, 17 Nov 2026, first-hand: «the user offer moves to accepted -
  /// going with a button on the card that has message the normal user about the project»): the project's own conversation, the
  /// one the hire opened, found by the hire (J2 by hire: the server finds the customer, and refuses anyone it does not hold hired
  /// on the project, in its own sentence); then its room, which names the customer as the thread does (J3, the read a chat notice
  /// opens a room with) and draws the project on top at once. A thread read that fails still opens the room, as «العميل».
  Future<void> _messageCustomer(MyOffer offer) async {
    final ChatCubit? chat = _chat();
    if (_messagingKey != null || chat == null) return;
    // Contact: Nafath first (0498; the owner, 20 Nov 2026: «to message anyone you have to verify through nafath first»).
    if (!await requireNafath(context) || !mounted) return;
    final NavigatorState navigator = Navigator.of(context);
    final String phone = userPhone ?? '';
    setState(() => _messagingKey = offer.key);
    ChatOpened opened;
    ChatThreadModel? thread;
    try {
      opened = await chat.open(
        myPhone: phone,
        myName: _usersCubit.currentUserModel?.name ?? 'مقاول',
        other: ChatParty(name: '', hiredOnRequestId: offer.projectApiId),
        projectSummary: offer.application.projectSummary,
      );
      try {
        thread = await chat.thread(opened.chatId, myPhone: phone);
      } catch (_) {
        thread = null;
      }
    } catch (error) {
      if (!mounted) return;
      setState(() => _messagingKey = null);
      showAlertToast(ChatCubit.openFailure(error), context);
      return;
    }
    if (!mounted) return;
    setState(() => _messagingKey = null);
    // The name the thread holds for the customer; `otherName` would fall back to their account's key, never a name to draw.
    final String name = thread == null ? '' : (thread.participantNames[thread.otherParticipant(phone)] ?? '').trim();
    await navigator.push(
      MaterialPageRoute<void>(
        builder: (_) => BlocProvider<ChatCubit>.value(
          value: chat,
          child: ChatRoomPage(
            chatId: opened.chatId,
            myPhone: phone,
            otherPhone: opened.otherKey,
            otherName: name.isEmpty ? 'العميل' : name,
            thread: thread,
          ),
        ),
      ),
    );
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
                _sort = state.sort;
                _counts = state.counts;
              }

              return Column(
                children: <Widget>[
                  _filterChips(),
                  _hintAndSort(),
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
                              onMessage: _messagesCustomer(offer) ? () => _messageCustomer(offer) : null,
                              messaging: _messagingKey == offer.key,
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

  /// Whether a won offer's card draws «مراسلة العميل»: «مقبول - جارٍ» and «مقبول - مكتمل», on a project the API names (the
  /// hire's conversation is found by it).
  bool _messagesCustomer(MyOffer offer) {
    if (offer.standing != OfferFilter.accepted && offer.standing != OfferFilter.done) return false;
    return _chat()?.canOpen(ChatParty(name: '', hiredOnRequestId: offer.projectApiId)) ?? false;
  }

  /// The app's conversations, or null where none is above this page (a test builds one without): no button then.
  ChatCubit? _chat() {
    try {
      return BlocProvider.of<ChatCubit>(context, listen: false);
    } catch (_) {
      return null;
    }
  }

  /// «عروضي»'s chips (the owner, 16 Nov 2026; their names, 17 Nov), each with how many offers it holds, in a row that
  /// scrolls sideways: nine do not fit across a phone. «مقبول - جارٍ», «the most important ones» in the owner's words,
  /// carries a star.
  Widget _filterChips() {
    // Nine small chips, all built: a lazy list would leave the far ones unbuilt for a screen reader too.
    return SingleChildScrollView(
      key: const ValueKey<String>('offerChips'),
      scrollDirection: Axis.horizontal,
      // The first thing under the title since «ملخص عروضك» went (the owner, 17 Nov 2026), so a little more room above.
      padding: EdgeInsets.fromLTRB(16.w, 10.h, 16.w, 4.h),
      child: Row(
        children: <Widget>[
          for (final OfferFilter option in OfferFilter.values) ...<Widget>[
            if (option != OfferFilter.values.first) SizedBox(width: 8.w),
            _chip(option),
          ],
        ],
      ),
    );
  }

  Widget _chip(OfferFilter option) {
    final bool selected = option == _filter;
    final int? count = _counts?.of(option);
    final Color ink = selected ? Colors.white : AppTheme.accent;
    return Semantics(
      selected: selected,
      button: true,
      child: InkWell(
        key: ValueKey<String>('offerChip:${option.wire}'),
        borderRadius: BorderRadius.circular(20.r),
        onTap: _paginating ? null : () => _changeFilter(option),
        child: Container(
          padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 6.h),
          decoration: BoxDecoration(
            color: selected ? AppTheme.accent : Colors.transparent,
            borderRadius: BorderRadius.circular(20.r),
            border: Border.all(color: AppTheme.accent),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              if (option == OfferFilter.accepted) ...<Widget>[
                Icon(Icons.star_rounded, size: 14.r, color: selected ? Colors.white : const Color(0xFFE0A100)),
                SizedBox(width: 3.w),
              ],
              Text(
                option.label,
                style: TextStyle(fontSize: 12.r, color: ink, fontWeight: selected ? FontWeight.bold : FontWeight.w600),
              ),
              if (count != null) ...<Widget>[
                SizedBox(width: 6.w),
                Container(
                  key: ValueKey<String>('offerChipCount:${option.wire}'),
                  padding: EdgeInsets.symmetric(horizontal: 6.w, vertical: 1.h),
                  decoration: BoxDecoration(
                    color: selected ? Colors.white : AppTheme.accent.withValues(alpha: 0.12),
                    borderRadius: BorderRadius.circular(10.r),
                  ),
                  child: Text(
                    '$count',
                    style: TextStyle(fontSize: 11.r, fontWeight: FontWeight.bold, color: AppTheme.accent),
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }

  /// What the chosen chip holds, in the owner's own definitions, and the order the list is in, which opens the four.
  Widget _hintAndSort() {
    return Padding(
      padding: EdgeInsets.fromLTRB(16.w, 6.h, 8.w, 4.h),
      child: Row(
        children: <Widget>[
          Expanded(
            // No line cap and no ellipsis: the line is the owner's words and wraps (the BL3 review, L-1). With a cap of two lines, «ملغي»'s
            // S19 (63 characters) was cut before «حظرك» at the largest text size, which left the contractor the old meaning and lost the block.
            // The row is above an Expanded list, so a taller line only gives the list less room.
            child: Text(
              _filter.hint,
              key: const ValueKey<String>('offerChipHint'),
              style: TextStyle(fontSize: 11.r, color: AppTheme.textSecondary),
            ),
          ),
          PopupMenuButton<OfferSort>(
            key: const ValueKey<String>('offersSort'),
            tooltip: 'ترتيب العروض',
            initialValue: _sort,
            enabled: !_paginating,
            onSelected: _changeSort,
            itemBuilder: (BuildContext context) => <PopupMenuEntry<OfferSort>>[
              for (final OfferSort option in OfferSort.values)
                PopupMenuItem<OfferSort>(
                  key: ValueKey<String>('offersSort:${option.wire}'),
                  value: option,
                  child: Row(
                    children: <Widget>[
                      Icon(option == _sort ? Icons.check : Icons.sort, size: 16.r, color: AppTheme.accent),
                      SizedBox(width: 8.w),
                      Text(option.label, style: TextStyle(fontSize: 13.r)),
                    ],
                  ),
                ),
            ],
            child: Padding(
              padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 6.h),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: <Widget>[
                  Icon(Icons.swap_vert, size: 16.r, color: AppTheme.accent),
                  SizedBox(width: 4.w),
                  Text(
                    _sort.label,
                    style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.bold, color: AppTheme.accent),
                  ),
                ],
              ),
            ),
          ),
        ],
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
              _filter.emptyLine,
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

class _OfferCard extends StatelessWidget {
  const _OfferCard({
    required this.offer,
    required this.onTap,
    required this.busy,
    this.onWithdraw,
    this.onMessage,
    this.messaging = false,
  });

  final MyOffer offer;
  final VoidCallback onTap;
  final bool busy;

  /// `null` once the offer can no longer be taken back — see
  /// [ServiceApplication.canWithdraw].
  final VoidCallback? onWithdraw;

  /// «مراسلة العميل»: on a won offer whose conversation can be found, null otherwise ([_MyOffersPageState._messagesCustomer]).
  final VoidCallback? onMessage;

  /// Whether [onMessage] is opening the conversation now.
  final bool messaging;

  @override
  Widget build(BuildContext context) {
    final application = offer.application;
    // Work won and standing: «مقبول - جارٍ» and «مقبول - مكتمل». An accepted offer whose project was cancelled, or is
    // out of sight now, is not drawn as won (17 Nov 2026).
    final bool won = offer.standing == OfferFilter.accepted || offer.standing == OfferFilter.done;
    // What the customer did — a new price, a visit — and whose move it is (the owner, 18 Nov 2026). A move owed by the
    // contractor draws the card's border amber, over the won one: it is the thing to do next.
    // «حدد السعر بعد المعاينة» (or «حدد مواعيد التنفيذ بعد المعاينة», where only the period is owed) first, on a waiting offer of an open project.
    // «نشط» is a pending offer on a project still open: any other chip over a pending offer is a project whose doors are shut, where no
    // answer can be given, so the lines that ask for one (the price, the schedule) do not say «بانتظار ردك».
    final bool projectOpen = offer.standing == OfferFilter.open;
    final OfferUpdate? due = offerOwedUpdate(application, projectOpen: projectOpen);
    // The visit's own lock (B7 review B, MEDIUM-3): a visit is taken on a pending offer of an open project («نشط») and on the hired offer of a project under way («مقبول - جارٍ»).
    final bool visitOpen = projectOpen || offer.standing == OfferFilter.accepted;
    final List<OfferUpdate> updates = <OfferUpdate>[if (due != null) due, ...offerUpdatesFor(application, locked: !projectOpen, visitLocked: !visitOpen)];
    final bool owed = updates.any((OfferUpdate u) => u.tone == OfferUpdateTone.owed);

    return InkWell(
      onTap: busy ? null : onTap,
      borderRadius: AppTheme.radius,
      child: Container(
        padding: EdgeInsets.all(13.r),
        decoration: BoxDecoration(
          color: AppTheme.card,
          borderRadius: AppTheme.radius,
          border: Border.all(
            color: owed ? offerUpdateInk(OfferUpdateTone.owed) : won ? AppTheme.accent : AppTheme.border,
            width: owed || won ? 1.4 : 1,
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
            // An offer the customer's block ended says why under its pill (S21), where a refused or passed-over one says nothing more: it is
            // closed for good, and the contractor reads that it was a block that closed it.
            if (application.blockClosed) ...<Widget>[
              SizedBox(height: 8.h),
              Text(
                kBlockClosedLockLine,
                key: ValueKey<String>('offerBlockClosed:${offer.key}'),
                textAlign: TextAlign.right,
                textDirection: TextDirection.rtl,
                style: TextStyle(fontSize: 11.5.r, color: AppTheme.textSecondary, height: 1.5),
              ),
            ],
            // An offer a moderator's cancel of the project closed (pending, or the hired one) says why under its pill (W5, the owner's words of 30 Nov 2026), where a
            // refused or passed-over one says nothing more: it is closed for good, and the contractor reads that the moderator's cancel of the project closed it.
            if (application.modCancelled) ...<Widget>[
              SizedBox(height: 8.h),
              Text(
                kModCancelCardLine,
                key: ValueKey<String>('offerModCancelled:${offer.key}'),
                textAlign: TextAlign.right,
                textDirection: TextDirection.rtl,
                style: TextStyle(fontSize: 11.5.r, color: AppTheme.textSecondary, height: 1.5),
              ),
            ],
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
            // What happened on the offer since it was sent: the customer's new price or duration, the site visit and
            // whose answer each waits on — on the card, not only on the offer's own page (the owner, 18 Nov 2026). A visit
            // is a commitment in this contractor's diary, so the list of their offers is where it has to be visible.
            if (updates.isNotEmpty) ...<Widget>[
              SizedBox(height: 9.h),
              OfferUpdatesBox(offerKey: offer.key, updates: updates),
            ],
            // The customer accepted: the work is talked through in the project's chat, so the card that says so opens it.
            if (onMessage != null) ...<Widget>[
              SizedBox(height: 11.h),
              SizedBox(
                height: 42.h,
                child: ElevatedButton.icon(
                  key: ValueKey<String>('offerMessageCustomer:${offer.key}'),
                  style: ElevatedButton.styleFrom(
                    backgroundColor: AppTheme.accent,
                    foregroundColor: Colors.white,
                    // Opening: the same button, with its spinner, rather than a grey one.
                    disabledBackgroundColor: AppTheme.accent,
                    disabledForegroundColor: Colors.white,
                    elevation: 0,
                    padding: EdgeInsets.symmetric(horizontal: 12.w),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12.r)),
                  ),
                  onPressed: messaging ? null : onMessage,
                  icon: messaging
                      ? SizedBox(
                          width: 15.r,
                          height: 15.r,
                          child: const CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                        )
                      : Icon(Icons.chat_bubble_outline, size: 17.r),
                  label: Text(
                    'مراسلة العميل',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(fontSize: 13.r, fontWeight: FontWeight.bold, color: Colors.white),
                  ),
                ),
              ),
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

  /// The offer's word under its chip (the server's, from the project's state too): a waiting offer on a project that
  /// closed is «مغلق», never «نشط»; an accepted one on a project its customer cancelled is «ملغي».
  Widget _statusPill() {
    final OfferFilter at = offer.standing;
    final String label = at.cardLabel;
    final Color color = switch (at) {
      OfferFilter.accepted || OfferFilter.done => AppTheme.accent,
      OfferFilter.open || OfferFilter.all => const Color(0xFFB07A05),
      OfferFilter.notPicked || OfferFilter.notAccepted || OfferFilter.withdrawn || OfferFilter.cancelled || OfferFilter.closed =>
        AppTheme.textSecondary,
    };

    return Container(
      key: ValueKey<String>('offerStatus:${offer.key}'),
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
