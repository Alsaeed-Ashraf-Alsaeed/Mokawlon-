// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show TextInputFormatter;
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/api/public_profile_api.dart' show PublicProfileStore;
import '../../data.dart';
import '../../data/api/api_client.dart';
import '../../data/api/api_messages.dart';
import '../../data/api/listing_queue_api.dart';
import '../../data/marketplace/listing_schema.dart';
import '../../data/marketplace/listing_words.dart';
import '../../data/models/listing_model.dart';
import '../../shared.dart';
import '../../styles/app_theme.dart';
import '../widgets/marketplace/listing_card.dart';
import 'listing_page.dart';
import '../widgets/moderation/review_decision_bar.dart';
import '../../data/api/queue_tabs.dart';
import '../widgets/moderation/queue_history.dart';
import '../widgets/moderation/queue_person_line.dart';
import '../widgets/moderator_takedown.dart';
import '../widgets/reads_again_when_shown.dart';
import '../widgets/reviews/review_words_limit.dart' show CodePointCounter, CodePointLimit;
import '../widgets/project_card.dart' show offersCountLabel;
import '../widgets/quotes/quote_terms.dart' show quoteDaysLabel;
import '../widgets/quotes/step_comment.dart' show isolatedPersonName;

/// «مراجعة عروض السوق»: the listings waiting, oldest first (H10), each
/// approved for a run or refused with a reason the seller reads (H11), whose
/// door tells the seller in the same transaction (0243). It says what the
/// Firebase app's page (`ListingsAdminPage`, removed with that build) said
/// wherever the two could say the same; the sentences only this backend
/// needs are the site's (`LISTING_QUEUE_COPY`,
/// webapp/src/lib/models/listingQueueApi.ts).
///
/// What the API does not serve is not drawn: no filter (H10 serves the pending
/// only), no delete (no moderator's delete of a listing on this backend), no
/// paging (H10 is unpaged at fifty, and says so when full, as the site does),
/// and no seller's phone (H10 sends none).
///
/// A refusal of the step-up (403) means the elevation lapsed: it is cleared
/// and the page leaves, and the hub behind it is the gate again.
class ListingQueueApiPage extends StatefulWidget {
  const ListingQueueApiPage({super.key, this.queue, this.profiles});

  /// The API's queue; the build's own when none is given.
  final ListingQueueApi? queue;

  /// Where a row's publisher picture opens their profile (S-C3b); the API unless a test hands its own.
  final PublicProfileStore? profiles;

  @override
  State<ListingQueueApiPage> createState() => _ListingQueueApiPageState();
}

/// The sentences only the API's queue says (the site's, word for word).
const String kListingQueueGone = 'لم يعد هذا العرض بانتظار المراجعة';
const String kListingNeedsReason = 'اختر سبب الرفض — يصل صاحب العرض كما هو.';
/// Q3 (the owner, 28 Nov): a colleague decided it first. Passive: true whoever moved it, and no verdict is named.
const String kListingQueueChanged = 'بُتّ في هذا العرض قبل قرارك — لم يُحفظ قرارك وأُعيد تحميل القائمة';
String listingQueueTruncated(int shown) =>
    'يعرض هذا الجدول ${offersCountLabel(shown)} فقط، وقد يكون هناك المزيد. راجع المعروض لتظهر البقية.';

class _ListingQueueApiPageState extends State<ListingQueueApiPage> with ReadsAgainWhenShown<ListingQueueApiPage> {
  /// G5: the tab showing; the queue opens on «قيد المراجعة».
  QueueTab _tab = QueueTab.first;

  late final ListingQueueApi _queue = widget.queue ?? ListingQueueApi.fromEnvironment();

  List<Listing> _listings = <Listing>[];
  bool _loading = true;

  /// The last read came back full: there may be more behind it, which show as
  /// these are decided. Fixed when the read returns, never recomputed from the
  /// list the moderator has since shrunk (rev22, Q-2).
  bool _full = false;
  String? _error;

  /// Per-row busy, not a global flag — deciding on one listing must not lock
  /// the whole queue.
  final Set<String> _busy = <String>{};
  bool _left = false;

  /// Reads are numbered: an answer that comes back after a newer read began is dropped.
  int _reads = 0;

  /// The rows decided on this page, in order: a read asked before a decision landed must not put
  /// its row back ([_without] writes it).
  final List<String> _decided = <String>[];

  /// Shown again (a listing opened from here closed): «قيد المراجعة» read again, quietly. A
  /// history tab reads itself ([QueueHistoryList]).
  @override
  Future<void> readAgain() async {
    if (_tab == QueueTab.pending) await _load(quiet: true);
  }

  /// The runs a moderator can choose from — the site's (`RUN_OPTIONS`), the
  /// catalogue's default in the middle. The app's Firebase page also offered 7
  /// and 120; the site's two halves never did.
  static const List<int> _runOptions = <int>[14, 30, kListingDurationDays, 180];

  @override
  void initState() {
    super.initState();
    _load();
  }

  /// The elevation lapsed: forgotten, and the page leaves for the gate — once,
  /// however many of its reads are refused.
  void _stepUp() {
    if (_left) return;
    _left = true;
    ModeratorSession.instance.clear();
    if (!mounted) return;
    // An advert opened from here, its decision bar the one refused, is closed first: the queue
    // is what leaves for the gate, not the page above it.
    final NavigatorState navigator = Navigator.of(context);
    final ModalRoute<Object?>? queue = ModalRoute.of(context);
    if (queue != null && !queue.isCurrent) navigator.popUntil((Route<dynamic> r) => r == queue);
    navigator.maybePop();
  }

  bool _lapsed(Object e) => e is ApiException && e.code == 'forbidden';

  /// [quiet]: shown again. The rows stay drawn while the read runs (no spinner), a row decided
  /// meanwhile stays out, and a failure keeps them and says nothing; a lapsed elevation still leaves.
  /// The opening read, or a pull, still under way is let finish.
  Future<void> _load({bool quiet = false}) async {
    if (quiet && (_loading || _left)) return;
    final int read = ++_reads;
    final int decided = _decided.length;
    if (!quiet) {
      setState(() {
        _loading = true;
        _error = null;
      });
    }
    try {
      final List<Listing> listings = await _queue.pending();
      if (!mounted || read != _reads) return;
      final Set<String> since = _decided.skip(decided).toSet();
      setState(() {
        _listings = <Listing>[for (final Listing x in listings) if (!since.contains(x.id)) x];
        _full = listings.length >= ListingQueueApi.pageSize;
        _loading = false;
        _error = null;
      });
    } catch (e) {
      if (!mounted || read != _reads) return;
      if (_lapsed(e)) return _stepUp();
      if (quiet) return;
      setState(() {
        _loading = false;
        _error = e is ApiException && e.isNetwork ? apiMessage(e) : 'تعذر تحميل القائمة، تحقق من الاتصال';
      });
    }
  }

  Future<bool> _approve(Listing listing) async {
    final int? runDays = await _askForRun();
    // `null` is a dismissed sheet; nothing was decided.
    if (runDays == null || !mounted) return false;
    return _decide(listing, approve: true, runDays: runDays);
  }

  Future<bool> _reject(Listing listing) async {
    final String? note =
        await showDialog<String>(context: context, builder: (BuildContext ctx) => const _ReasonDialog());
    // `null` is a cancelled dialog; the dialog gives no empty reason.
    if (note == null || !mounted) return false;
    return _decide(listing, approve: false, note: note);
  }

  Future<bool> _decide(Listing listing, {required bool approve, int runDays = kListingDurationDays, String note = ''}) async {
    setState(() => _busy.add(listing.id));
    try {
      await _queue.decide(listing.id, approve: approve, seen: listing.status.name, runDays: runDays, note: note);
    } catch (e) {
      if (!mounted) return false;
      setState(() => _busy.remove(listing.id));
      if (_lapsed(e)) {
        _stepUp();
        return false;
      }
      if (e is ApiException && e.code == 'not_found') {
        setState(() => _listings = _without(listing));
        showAlertToast(kListingQueueGone, context);
        _readAgainIfEmptied();
        // The row is gone, so the page opened on it goes too: a decided or withdrawn listing keeps no live «اعتماد».
        return true;
      }
      if (e is ApiException && e.code == 'conflict' && e.reason == 'state_changed') {
        // Q3: the listing moved since this screen drew it. Nothing was written. The row leaves, is remembered as decided here (a read already
        // out cannot bring it back), the sentence says so, and the list is read again quietly for what is there now.
        setState(() => _listings = _without(listing));
        showAlertToast(kListingQueueChanged, context);
        _load(quiet: true);
        return true;
      }
      showAlertToast(approve ? 'تعذر اعتماد العرض' : 'تعذر رفض العرض', context);
      return false;
    }
    if (!mounted) return true;
    setState(() {
      _busy.remove(listing.id);
      _listings = _without(listing);
    });
    // The decision only: H11 answers its status, and whether the listing is
    // shown also turns on its owner's pause, which this page does not hold
    // (rev22, Q-1).
    showDoneToast(approve ? 'تم اعتماد العرض' : 'تم رفض العرض وإبلاغ صاحبه', context);
    _readAgainIfEmptied();
    return true;
  }


  /// A full read emptied by the moderator's own decisions may have more behind
  /// it: read again, rather than say that everything is reviewed (rev22, Q-2).
  void _readAgainIfEmptied() {
    if (_full && _listings.isEmpty) _load();
  }
  /// [listing] taken off the list, and remembered as decided here ([_decided]).
  List<Listing> _without(Listing listing) {
    _decided.add(listing.id);
    return <Listing>[for (final Listing l in _listings) if (l.id != listing.id) l];
  }

  /// "Approve for how long?" — the Firebase page's sheet, the default
  /// pre-selected.
  Future<int?> _askForRun() {
    return showModalBottomSheet<int>(
      context: context,
      backgroundColor: Colors.white,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20.r))),
      builder: (BuildContext ctx) => SafeArea(
        child: Padding(
          padding: EdgeInsets.fromLTRB(20.w, 16.h, 20.w, 12.h),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              Text('مدة النشر', textAlign: TextAlign.start, style: TextStyle(fontSize: 16.r, fontWeight: FontWeight.bold)),
              SizedBox(height: 4.h),
              Text(
                'تُحتسب المدة من لحظة الاعتماد لا من الإرسال، فلا يخسر العرض '
                'أيامًا قضاها في الانتظار.',
                textAlign: TextAlign.start,
                style: TextStyle(fontSize: 12.r, color: AppTheme.textSecondary),
              ),
              SizedBox(height: 12.h),
              Wrap(
                spacing: 8.w,
                runSpacing: 8.h,
                children: <Widget>[
                  for (final int days in _runOptions)
                    ChoiceChip(
                      label: Text(quoteDaysLabel(days)),
                      selected: days == kListingDurationDays,
                      selectedColor: AppTheme.accent.withValues(alpha: 0.12),
                      labelStyle: TextStyle(
                        fontSize: 13.r,
                        fontWeight: days == kListingDurationDays ? FontWeight.bold : FontWeight.normal,
                        color: days == kListingDurationDays ? AppTheme.accent : Colors.black87,
                      ),
                      onSelected: (_) => Navigator.of(ctx).pop(days),
                    ),
                ],
              ),
              SizedBox(height: 8.h),
            ],
          ),
        ),
      ),
    );
  }

  /// A tab chosen. Back on «قيد المراجعة» the queue is read again: a decision taken from the
  /// history, or by another moderator meanwhile, is not left standing on a list read earlier.
  void _selectTab(QueueTab t) {
    if (t == _tab) return;
    setState(() => _tab = t);
    if (t == QueueTab.pending) _load();
  }

  /// «قيد المراجعة»: the queue as it was.
  Widget _pendingBody() {
    return _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? _errorView()
              : RefreshIndicator(
                  onRefresh: _load,
                  child: _listings.isEmpty
                      ? ListView(
                          physics: const AlwaysScrollableScrollPhysics(),
                          children: const <Widget>[
                            ListingsEmptyState(icon: Icons.fact_check_outlined, message: 'لا توجد عروض بانتظار المراجعة'),
                          ],
                        )
                      : ListView.builder(
                          physics: const AlwaysScrollableScrollPhysics(),
                          padding: EdgeInsets.only(top: 4.h, bottom: 30.h),
                          itemCount: _listings.length + (_full ? 1 : 0),
                          itemBuilder: (BuildContext ctx, int index) {
                            if (_full && index == 0) return _truncated();
                            final Listing listing = _listings[index - (_full ? 1 : 0)];
                            return ListingListTile(
                              listing: listing,
                              onTap: () => openListingPage(context, listing,
                                  reviewBar: ReviewDecisionBar(
                                      onApprove: () => _approve(listing), onReject: () => _reject(listing))),
                              trailing: _reviewFooter(listing),
                            );
                          },
                        ),
                );
  }

  /// The seller, with their picture: a tap opens their profile (S-C3b). The same line on a waiting row and on a history
  /// row. The name is ONE isolate (goods E16, offrw N2's rule), so a Latin name keeps its own order inside the Arabic line.
  Widget _who(Listing listing, TextStyle style) =>
      QueuePersonLine(row: listing, profiles: widget.profiles, child: Text('المعلن: ${isolatedPersonName(listing.ownerName)}', style: style));

  Widget _history() => QueueHistoryList<Listing>(
        key: ValueKey<QueueTab>(_tab),
        tab: _tab,
        read: (QueueTab tab, String? cursor) => _queue.byTab(tab, cursor: cursor),
        tile: (BuildContext ctx, Listing l, Widget footer) =>
            ListingListTile(listing: l, onTap: () => openListingPage(context, l), trailing: footer),
        person: (Listing l) => _who(l, TextStyle(fontSize: 11.r, color: AppTheme.textSecondary)),
        // A sold good says so (0425), not «منشور»: it is under «المكتملة» and off the board. The takedown stays, as for a property.
        badgeOf: (Listing l) => l.status == ListingStatus.approved && l.dealStatus == ListingDealStatus.sold ? l.statusLabel : l.status.label,
        isPublished: listingIsLive,
        isRejected: (Listing l) => l.status == ListingStatus.rejected,
        noteOf: (Listing l) => l.reviewNote,
        open: (Listing l) => openListingPage(context, l),
        hide: (Listing l, String note) => _queue.decide(l.id, approve: false, seen: l.status.name, note: note),
        onLapsed: _stepUp,
      );

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.surface,
      appBar: AppTheme.appBar(context, 'مراجعة عروض السوق'),
      body: Column(
        children: <Widget>[
          QueueTabBar(selected: _tab, onSelected: _selectTab, tabs: QueueTab.withDeal),
          Expanded(child: _tab == QueueTab.pending ? _pendingBody() : _history()),
        ],
      ),
    );
  }

  Widget _truncated() {
    return Container(
      margin: EdgeInsets.fromLTRB(16.w, 8.h, 16.w, 8.h),
      padding: EdgeInsets.symmetric(horizontal: 14.w, vertical: 10.h),
      decoration: BoxDecoration(
        color: AppTheme.tint,
        borderRadius: BorderRadius.circular(14.r),
        border: Border.all(color: AppTheme.accent.withValues(alpha: 0.2)),
      ),
      child: Text(
        listingQueueTruncated(ListingQueueApi.pageSize),
        textAlign: TextAlign.right,
        style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.w600, color: AppTheme.accent),
      ),
    );
  }

  Widget _errorView() {
    return Center(
      child: Padding(
        padding: EdgeInsets.all(24.r),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Text(_error!, textAlign: TextAlign.center, style: TextStyle(fontSize: 13.r, color: AppTheme.textSecondary)),
            SizedBox(height: 10.h),
            TextButton(onPressed: _load, child: const Text('إعادة المحاولة')),
          ],
        ),
      ),
    );
  }

  /// The Firebase page's footer: what an approval vouches for, the three
  /// gaps that made the old marketplace unusable flagged, and the verdicts —
  /// without its delete, which this backend has no door for, and naming the
  /// seller without a phone, which H10 does not send.
  Widget _reviewFooter(Listing listing) {
    final bool busy = _busy.contains(listing.id);
    // A wanted post states a budget, which is optional (goods plan F28): no budget is not a thin ad. A sale and a rent with no price are.
    final bool unpriced = listing.priceOnRequest && !listing.mode.isWanted;
    final bool thin = listing.city.trim().isEmpty || unpriced || listing.description.trim().length < 10;
    final TextStyle style = TextStyle(fontSize: 11.r, height: 1.7, color: thin ? const Color(0xFF7A5A05) : AppTheme.textSecondary);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        Container(
          margin: EdgeInsets.only(bottom: 8.h),
          padding: EdgeInsets.all(10.r),
          decoration: BoxDecoration(
            color: thin ? const Color(0xFFFFF8E6) : AppTheme.tint.withValues(alpha: .4),
            borderRadius: BorderRadius.circular(12.r),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              _who(listing, style),
              Text(
                <String>[
                  'الصنف: ${listing.typeLabel} · ${listing.offerLabel}',
                  if (listing.city.trim().isEmpty)
                    '⚠ بدون مدينة — لن يظهر في أي فلتر موقع'
                  else
                    'الموقع: ${listing.city}',
                  if (unpriced)
                    '⚠ بدون سعر — سيظهر «السعر عند الطلب»'
                  else if (listing.mode.isWanted)
                    // «الميزانية 900 ريال / طن» or «الميزانية غير محددة», with no «السعر:» in front of a budget.
                    listing.priceLabel
                  else
                    'السعر: ${listing.priceLabel}',
                  // What the seller checks say, drawn as the property queue draws its publisher's: ✓ checked, ✗ not.
                  if (listingQueueChecks(listing) case final String checks) checks,
                  if (listing.description.trim().length < 10) '⚠ الوصف قصير جدًا أو فارغ',
                  if (listing.images.isEmpty && listing.offerGroup != ListingOfferGroup.wanted) '⚠ بدون صور',
                ].join('\n'),
                style: style,
              ),
            ],
          ),
        ),
        // A wrap, not the Firebase page's row: the pill and the verdicts share
        // a line while they fit and the verdicts drop below when they do not,
        // so a long pill or a large font never pushes a button off the card.
        Wrap(
          alignment: WrapAlignment.spaceBetween,
          crossAxisAlignment: WrapCrossAlignment.center,
          runSpacing: 6.h,
          children: <Widget>[
            ListingStatusPill(listing: listing),
            if (busy)
              SizedBox(width: 18.r, height: 18.r, child: const CircularProgressIndicator(strokeWidth: 2))
            else
              Row(
                mainAxisSize: MainAxisSize.min,
                children: <Widget>[
                  OutlinedButton(
                    onPressed: () => _reject(listing),
                    style: OutlinedButton.styleFrom(visualDensity: VisualDensity.compact),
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
                    child: Text('اعتماد ونشر', style: TextStyle(fontSize: 11.5.r, color: Colors.white)),
                  ),
                ],
              ),
          ],
        ),
      ],
    );
  }
}

/// The refusal dialog, the Firebase page's: [kListingRejectReasons] as
/// one-tap chips that fill the field, plus free text. Unlike that page it
/// gives no refusal without a reason, as the site's two halves refuse to send
/// one: the seller reads it to know what to fix. The dialog owns its
/// controller, disposed with it once its route has gone.
class _ReasonDialog extends StatefulWidget {
  const _ReasonDialog();

  @override
  State<_ReasonDialog> createState() => _ReasonDialogState();
}

class _ReasonDialogState extends State<_ReasonDialog> {
  final TextEditingController _reason = TextEditingController();
  bool _needsReason = false;

  void _send() {
    final String reason = _reason.text.trim();
    if (reason.isEmpty) return setState(() => _needsReason = true);
    Navigator.of(context).pop(reason);
  }

  @override
  void dispose() {
    _reason.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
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
                      onPressed: () => setState(() {
                        _reason.text = reason;
                        _needsReason = false;
                      }),
                    ),
                ],
              ),
              SizedBox(height: 10.h),
              // The note is bounded in CODE POINTS, which is what the route counts (`note` maxLength 300, Ajv): the shared stop and a counter in the same unit, in place of
              // the field's own `maxLength`, which counts what a reader sees as one letter (a letter typed with its fatha passed it at twice the server's count).
              TextField(
                controller: _reason,
                inputFormatters: const <TextInputFormatter>[CodePointLimit(ListingQueueApi.noteMax)],
                maxLines: 3,
                style: TextStyle(fontSize: 13.r),
                onChanged: (_) {
                  if (_needsReason) setState(() => _needsReason = false);
                },
                decoration: InputDecoration(
                  errorText: _needsReason ? kListingNeedsReason : null,
                  // Two lines: one clipped the sentence beside the counter (rev22, Q-N1).
                  errorMaxLines: 2,
                  counter: CodePointCounter(controller: _reason, max: ListingQueueApi.noteMax),
                  hintText: 'يصل هذا النص لصاحب العرض — اشرح ما يجب تعديله',
                  hintStyle: TextStyle(fontSize: 11.5.r, color: AppTheme.textFaint),
                  border: OutlineInputBorder(borderRadius: BorderRadius.circular(12.r)),
                ),
              ),
            ],
          ),
        ),
      ),
      actions: <Widget>[
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: Text('إلغاء', style: TextStyle(fontSize: 13.r)),
        ),
        ElevatedButton(
          onPressed: _send,
          style: ElevatedButton.styleFrom(elevation: 0, backgroundColor: const Color(0xFFB3261E)),
          child: Text('رفض العرض', style: TextStyle(fontSize: 13.r, color: Colors.white)),
        ),
      ],
    );
  }
}

/// The moderators' line of what the seller's checks say, as the property queue's propertyQueueChecks says the publisher's: ✓ checked, ✗ not.
/// A mark only: the seller's «نفاذ», never an identity number (the owner, 21 Nov 2026: every viewer sees every badge). NULL when the server sent no flag
/// (an older server): no line is drawn, for «✗ نفاذ» would say a thing nobody was told.
String? listingQueueChecks(Listing l) => switch (l.nafathVerified) {
      true => '✓ نفاذ',
      false => '✗ نفاذ',
      null => null,
    };
