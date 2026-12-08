// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show TextInputFormatter;
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data.dart';
import '../../data/api/api_client.dart';
import '../../data/api/api_messages.dart';
import '../../data/api/secure_token_store.dart';
import '../../data/api/signed_reads.dart';
import '../../data/api/verification_queue_api.dart';
import '../../data/images/private_image.dart';
import '../../data/text_cut.dart' show codePointCount;
import '../../shared.dart';
import '../../styles/app_theme.dart';
import '../widgets/home/home_dialogs.dart';
import '../widgets/moderator_takedown.dart' show kTakedownNoteMax, takedownNote;
import '../widgets/notifications/arabic_relative_time.dart' show arabicRelativeTime;
import '../widgets/quotes/minute_clock.dart' show MinuteClock;
import '../widgets/quotes/step_comment.dart' show isolatedPersonName;
import '../widgets/reads_again_when_shown.dart';
import '../widgets/reviews/review_words_limit.dart' show CodePointCounter, CodePointLimit;

/// «طلبات التوثيق» (V3): the requests waiting, oldest first (P4), each decided
/// on the submission the moderator read (P5), its document opened through the
/// moderator's own session (P6). It says what the Firebase app's page
/// (`VerificationAdminPage`, removed with that build) said wherever the two
/// could say the same; the sentences only this backend needs are the site's
/// (`VERIFICATION_QUEUE_COPY`, webapp/src/lib/models/verificationQueueApi.ts).
///
/// The document opens on a tap, never with the row: P6 records every look, so
/// a list that loaded each document would record looks nobody took.
///
/// A second tab, «الموثّقون» (0531, the owner's «yes» of 28 Nov to the A3 review's L-1): the badges that stand, the newest given first (P4
/// `status=verified`), each with «إزالة التوثيق», one dialog that is the confirmation and the reason the person reads. The removal is its own door,
/// so it means «the badge stands now»; it tells the person and nobody else (the server's), and the page reads itself again like the other tab.
///
/// A refusal of the step-up (403) means the elevation lapsed: it is cleared
/// and the page leaves, and the hub behind it is the gate again.
class VerificationQueueApiPage extends StatefulWidget {
  const VerificationQueueApiPage({super.key, this.queue, this.reads});

  /// The API's queue, and the reads that open a document; the build's own when
  /// none are given.
  final VerificationQueueApi? queue;
  final SignedReads? reads;

  @override
  State<VerificationQueueApiPage> createState() => _VerificationQueueApiPageState();
}

/// The sentences only the API's queue says (the site's, word for word).
const String kQueueMalformed = '⚠ رقم الوثيقة ليس بصيغة هذا النوع من الوثائق';
const String kQueueGone = 'لم يعد هذا الطلب بانتظار المراجعة';
/// Q3 (the owner, 28 Nov): a colleague decided it first. Passive: true whoever moved it, and no verdict is named.
const String kQueueChanged = 'بُتّ في هذا الطلب قبل قرارك — لم يُحفظ قرارك وأُعيد تحميل القائمة';
const String kQueueReplaced = 'أرسل المقاول طلبًا جديدًا منذ فتحت الصفحة — أُعيد تحميل القائمة، راجعه ثم قرّر';

/// The sentence on a request that is the moderator's OWN, a moderator who is also a contractor (owner, 27 Nov 2026, «1-a»: any moderator decides any
/// other user's badge, whatever ties they share; his own request goes to another moderator). The card draws it in place of the two verdicts. The promise
/// «يبت فيه مشرف آخر» is made only when the server says another live moderator exists (review L-2): alone, he reads [kQueueOwnAlone].
const String kQueueOwn = 'لا يمكنك البت في طلب توثيق حسابك — يبت فيه مشرف آخر';
const String kQueueOwnAlone = 'لا يمكنك البت في طلب توثيق حسابك';

/// The second tab's sentences (0531; COPY-FINAL «## A5»).
const String kQueueTabPending = 'بانتظار المراجعة';
const String kQueueTabVerified = 'الموثّقون';
const String kQueueVerifiedEmpty = 'لا توجد حسابات موثّقة حتى الآن';
const String kQueueVerifiedLoadFailed = 'تعذر تحميل الحسابات الموثّقة — تأكد أنك مسجل بحساب مشرف';
const String kQueueRemove = 'إزالة التوثيق';
const String kQueueRemoveReason = 'سبب الإزالة (يصل لصاحب الحساب)';
const String kQueueRemoved = 'تمت إزالة التوثيق وإبلاغ صاحب الحساب';
const String kQueueRemoveFailed = 'تعذرت إزالة التوثيق، حاول مرة أخرى';
/// The badge no longer stands (removed already by another moderator, or lost by a rename): 404 or 409 `not_verified`.
const String kQueueNotVerified = 'لم يعد هذا الحساب موثّقًا — أُعيد تحميل القائمة';
/// His own badge: another moderator removes it, said only when the server says one exists (as [kQueueOwn]); alone, and on a 409 `party`, the short form.
const String kQueueOwnRemove = 'لا يمكنك إزالة توثيق حسابك — يزيله مشرف آخر';
const String kQueueOwnRemoveAlone = 'لا يمكنك إزالة توثيق حسابك';
/// «تم التوثيق منذ 3 أيام»: the moment the badge was given, in the app's own «منذ» words.
String queueVerifiedAgo(DateTime decidedAt, {DateTime? now}) => 'تم التوثيق ${arabicRelativeTime(decidedAt, now: now)}';

/// pwR5-A5c (the owner, 1 Dec 2026: «Yes»): a request sent again by an account whose badge was taken away before (0531) says so on the waiting card,
/// with when and the reason the removing moderator wrote, so the moderator deciding it knows. Moderators only.
String queueEarlierRemoval(DateTime at, {DateTime? now}) => 'أُزيل توثيق هذا الحساب سابقًا (${arabicRelativeTime(at, now: now)})';
String queueEarlierRemovalReason(String reason) => 'سبب الإزالة: «$reason»';
const String kQueueEarlierRemovalHint = 'تأكد أن سبب الإزالة لم يعد قائمًا قبل توثيق الحساب من جديد';
/// The dialog's line, naming the account.
String queueRemoveMessage(String name) => 'سيختفي شعار «موثّق» من حساب ${isolatedPersonName(name)} لدى الجميع، وسيصله إشعار بالإزالة وسببها.';

class _VerificationQueueApiPageState extends State<VerificationQueueApiPage> with ReadsAgainWhenShown<VerificationQueueApiPage> {
  late final VerificationQueueApi _queue = widget.queue ?? VerificationQueueApi.fromEnvironment();

  /// P6 signs for sixty seconds, so an address is kept for none: each tap
  /// asks, and each look is the one recorded. The picture is a second cache:
  /// Flutter keeps it under the account and the API's address, which do not
  /// change, so a later look would be drawn from memory with no P6 and no row.
  /// So every document this page drew is let go of when the list is read
  /// again and when the page closes ([_letGo]) (rev22, R22-V-2).
  late final SignedReads _reads =
      widget.reads ?? SignedReads(ApiClient.fromEnvironment(tokens: SecureTokenStore()), keep: Duration.zero);

  /// The list on screen (0531): the requests waiting, or the badges that stand. Every read, next page and read-again asks for THIS one.
  VerificationTab _tab = VerificationTab.pending;
  List<VerificationRow> _rows = <VerificationRow>[];
  /// The queue's next page, and only its answer writes it: null is the end.
  String? _next;

  /// What a failed next page said, while it stands: the list stops asking on
  /// its own and offers «إعادة المحاولة» at its end (rev22, F-1's sibling).
  String? _moreFailed;
  bool _loading = true;
  bool _loadingMore = false;
  String? _error;
  final Set<String> _busy = <String>{};
  final Set<String> _opened = <String>{};

  /// The documents' addresses drawn since the list was last read.
  final Set<String> _drawn = <String>{};
  bool _left = false;

  /// The account this page draws under, taken once when it opens. Every
  /// document it draws is cached under it, so it is the one let go of: a
  /// session's end signs out BEFORE the restart closes the page, and an account
  /// read then is nobody's, which missed the moderator's copy (rev22, R22-V-2b).
  late final Future<String> _account;

  /// Reads of the list started: an answer overtaken by a later read, or a next page asked of a list read again since, is dropped.
  int _listReads = 0;

  /// The rows decided on this page, in order, each with the list it LEFT: a read of that list asked before the decision landed must not put its
  /// row back. A decision moves a row off one list only (an approval or a refusal off the waiting one, a removal off the verified one), so a read of
  /// the other list is never held to it: the badge just given is on the verified list, and the request sent again after a removal is on the waiting
  /// one (review MEDIUM-1).
  final List<({VerificationTab list, String id})> _decided = <({VerificationTab list, String id})>[];

  @override
  void initState() {
    super.initState();
    _account = _reads.accountId();
    _load();
  }

  /// Shown again: a push heard while the queue is on screen (owner, 12 Nov 2026: every push refreshes the page it is heard on;
  /// nothing opens above this page but a dialog, which leaves it shown). The first page read again, quietly.
  @override
  Future<void> readAgain() => _load(quiet: true);

  @override
  void dispose() {
    _letGo();
    super.dispose();
  }

  /// Takes every document this page drew out of the image cache, under the
  /// account that drew it, so the next look at it asks P6 again and is recorded.
  void _letGo() {
    if (_drawn.isEmpty) return;
    final List<String> drawn = _drawn.toList();
    _drawn.clear();
    _account.then((String account) {
      for (final String address in drawn) {
        imageCache.evict(PrivateImageKey(account, address));
      }
    }, onError: (Object _) {});
  }

  /// The elevation lapsed: forgotten, and the page leaves for the gate — once,
  /// however many of its reads are refused.
  void _stepUp() {
    if (_left) return;
    _left = true;
    ModeratorSession.instance.clear();
    if (mounted) Navigator.of(context).maybePop();
  }

  bool _lapsed(Object e) => e is ApiException && e.code == 'forbidden';

  /// [quiet]: shown again. The rows stay drawn while the read runs (no spinner), a row decided meanwhile stays out of ITS list, and a failure
  /// keeps them and says nothing; a lapsed elevation still leaves. A document stays open only where its row came back with the
  /// same document ([_keepOpenedIn]). The opening read, or a pull, still under way is let finish.
  Future<void> _load({bool quiet = false}) async {
    if (quiet && (_loading || _left)) return;
    final int read = ++_listReads;
    final int decided = _decided.length;
    final VerificationTab tab = _tab;
    if (!quiet) {
      _letGo();
      setState(() {
        _loading = true;
        _moreFailed = null;
        _error = null;
      });
    }
    try {
      final VerificationQueuePage page = await _queue.page(tab);
      if (!mounted || read != _listReads) return;
      // Only what left THIS list: a decision made on the other tab says nothing of what this read brings.
      final Set<String> since = <String>{for (final ({VerificationTab list, String id}) d in _decided.skip(decided)) if (d.list == tab) d.id};
      final List<VerificationRow> rows = <VerificationRow>[
        for (final VerificationRow r in page.rows)
          if (!since.contains(r.accountId)) r,
      ];
      setState(() {
        if (quiet) {
          _keepOpenedIn(rows);
        } else {
          _opened.clear();
        }
        _rows = rows;
        _next = page.nextCursor;
        _moreFailed = null;
        _error = null;
        _loading = false;
      });
    } catch (e) {
      if (!mounted || read != _listReads) return;
      if (_lapsed(e)) return _stepUp();
      if (quiet) return;
      setState(() {
        _loading = false;
        _error = moderatorFailureText(e,
            page: tab == VerificationTab.verified ? kQueueVerifiedLoadFailed : 'تعذر تحميل طلبات التوثيق — تأكد أنك مسجل بحساب مشرف');
      });
    }
  }

  /// A document opened before a quiet read stays open only where its row is still in the list with the same document; any other
  /// is closed and let go of, so no document is drawn that the moderator did not open (every look is recorded, R22-V-2).
  void _keepOpenedIn(List<VerificationRow> rows) {
    final Map<String, String?> before = <String, String?>{for (final VerificationRow r in _rows) r.accountId: r.documentAddress};
    final Map<String, String?> after = <String, String?>{for (final VerificationRow r in rows) r.accountId: r.documentAddress};
    _opened.removeWhere((String id) => after[id] == null || after[id] != before[id]);
    final Set<String> stillOpen = <String>{for (final String id in _opened) after[id]!};
    final List<String> closed = <String>[for (final String address in _drawn) if (!stillOpen.contains(address)) address];
    if (closed.isEmpty) return;
    _drawn.removeAll(closed);
    _account.then((String account) {
      for (final String address in closed) {
        imageCache.evict(PrivateImageKey(account, address));
      }
    }, onError: (Object _) {});
  }

  /// The next page, when the list's end is drawn — also when decisions emptied
  /// what was loaded. A failure is said once and stops the asking; the cursor
  /// stays, and the list's end offers the retry.
  Future<void> _more() async {
    final String? cursor = _next;
    if (cursor == null || _loadingMore) return;
    _loadingMore = true;
    final int read = _listReads;
    try {
      final VerificationQueuePage page = await _queue.page(_tab, cursor: cursor);
      if (!mounted || read != _listReads) return;
      setState(() {
        final Set<String> shown = <String>{for (final VerificationRow r in _rows) r.accountId};
        _rows = <VerificationRow>[..._rows, ...page.rows.where((VerificationRow r) => !shown.contains(r.accountId))];
        _next = page.nextCursor;
      });
    } catch (e) {
      if (!mounted || read != _listReads) return;
      if (_lapsed(e)) return _stepUp();
      final String said = e is ApiException ? apiMessage(e) : 'تعذر تحميل المزيد';
      // Nothing left on screen: the failure is the page's, with its retry,
      // where an empty list would say that nothing waits.
      if (_rows.isEmpty) return setState(() => _error = said);
      showAlertToast(said, context);
      setState(() => _moreFailed = said);
    } finally {
      _loadingMore = false;
      // A walk that was replaced while its next page was out (a tab chosen, a pull) left this flag set for the list that took its place, whose end
      // was drawn meanwhile and was told to wait. Drawn again, it asks (0531: with two tabs the replacement is one tap away).
      if (mounted && read != _listReads) setState(() {});
    }
  }

  Future<void> _decide(VerificationRow row, bool approve) async {
    String note = '';
    if (!approve) {
      // A refusal without a reason strands the contractor: the note is the
      // only thing they are ever told about what to fix.
      final String? entered = await _askForReason();
      if (entered == null || !mounted) return;
      note = entered;
    } else {
      final bool confirmed = await showConfirmDialog(
        context,
        title: 'توثيق الحساب',
        message: 'سيظهر شعار «موثق» على حساب ${isolatedPersonName(row.name)} '
            'لكل العملاء. هل راجعت الوثيقة؟',
        confirmText: 'نعم، وثّق الحساب',
      );
      if (!confirmed || !mounted) return;
    }

    setState(() => _busy.add(row.accountId));
    try {
      await _queue.decide(row, approve: approve, seen: VerificationTab.pending.wire, note: note);
    } catch (e) {
      if (!mounted) return;
      setState(() => _busy.remove(row.accountId));
      if (_lapsed(e)) return _stepUp();
      final String? reason = e is ApiException && e.code == 'conflict' ? e.reason : null;
      if (e is ApiException && e.code == 'not_found') {
        _decided.add((list: VerificationTab.pending, id: row.accountId));
        setState(() => _rows = _without(row, VerificationTab.pending));
        showAlertToast(kQueueGone, context);
      } else if (reason == 'state_changed') {
        // Q3: the request moved since this screen drew it. Nothing was written. The row leaves, is remembered as decided here (a read already
        // out cannot bring it back), the sentence says so, and the list is read again quietly for what is there now.
        _decided.add((list: VerificationTab.pending, id: row.accountId));
        setState(() => _rows = _without(row, VerificationTab.pending));
        showAlertToast(kQueueChanged, context);
        await _load(quiet: true);
      } else if (reason == 'replaced') {
        showAlertToast(kQueueReplaced, context);
        await _load();
      } else if (reason == 'party') {
        // The request is this moderator's own (0524): the row stays, and now says so in place of the two verdicts (a server that never sent `own`).
        setState(() => _rows = <VerificationRow>[for (final VerificationRow r in _rows) r.accountId == row.accountId ? r.asOwn() : r]);
        showAlertToast(kQueueOwnAlone, context);
      } else {
        showAlertToast('تعذر حفظ القرار، حاول مرة أخرى', context);
      }
      return;
    }

    _decided.add((list: VerificationTab.pending, id: row.accountId));
    if (!mounted) return;
    setState(() {
      _busy.remove(row.accountId);
      _rows = _without(row, VerificationTab.pending);
    });
    // The verdict's door tells the contractor in the same transaction (0351),
    // so this says what the Firebase page said.
    showDoneToast(approve ? 'تم توثيق الحساب وإبلاغ صاحبه' : 'تم رفض الطلب وإبلاغ صاحبه', context);
  }

  /// A tab chosen: the other list is let go of (its rows, its cursor, its open documents) and the chosen one is read, not quietly, which bumps [_listReads]: an
  /// answer for the tab left that comes back late is dropped, as a next page asked of it is.
  void _choose(VerificationTab tab) {
    if (tab == _tab) return;
    setState(() {
      _tab = tab;
      _rows = <VerificationRow>[];
      _next = null;
      _opened.clear();
    });
    _load();
  }

  /// «إزالة التوثيق»: ONE dialog, the confirmation and the reason the person reads. Cancel sends nothing. The refusals are the verdict's own, in the
  /// removal's words: the step-up lapsed leaves; 404 or `not_verified` (somebody removed it first, or the account lost it by a rename) drops the row and reads
  /// again; `replaced` reads again; `party` turns the row into his own; anything else keeps the row.
  Future<void> _remove(VerificationRow row) async {
    final String? note = await showDialog<String>(context: context, builder: (BuildContext ctx) => _RemovalDialog(name: row.name));
    if (note == null || !mounted) return;
    setState(() => _busy.add(row.accountId));
    try {
      await _queue.remove(row, note: note);
    } catch (e) {
      if (!mounted) return;
      setState(() => _busy.remove(row.accountId));
      if (_lapsed(e)) return _stepUp();
      final String? reason = e is ApiException && e.code == 'conflict' ? e.reason : null;
      if ((e is ApiException && e.code == 'not_found') || reason == 'not_verified') {
        _decided.add((list: VerificationTab.verified, id: row.accountId));
        setState(() => _rows = _without(row, VerificationTab.verified));
        showAlertToast(kQueueNotVerified, context);
        await _load(quiet: true);
      } else if (reason == 'replaced') {
        showAlertToast(kQueueReplaced, context);
        await _load();
      } else if (reason == 'party') {
        setState(() => _rows = <VerificationRow>[for (final VerificationRow r in _rows) r.accountId == row.accountId ? r.asOwn() : r]);
        showAlertToast(kQueueOwnRemoveAlone, context);
      } else {
        showAlertToast(kQueueRemoveFailed, context);
      }
      return;
    }
    // The door tells the person in the same transaction, so this says what was done and that he was told.
    _decided.add((list: VerificationTab.verified, id: row.accountId));
    if (!mounted) return;
    setState(() {
      _busy.remove(row.accountId);
      _rows = _without(row, VerificationTab.verified);
    });
    showDoneToast(kQueueRemoved, context);
  }

  /// The rows on screen without [row], when the list on screen is [left], the one the decision took it off. The other list is not touched: a verdict that
  /// answers after the tab was changed must not take a row off the list it was never on.
  List<VerificationRow> _without(VerificationRow row, VerificationTab left) =>
      _tab != left ? _rows : <VerificationRow>[for (final VerificationRow r in _rows) if (r.accountId != row.accountId) r];

  /// The refusal's reason. The dialog owns its controller, disposed with it
  /// once its route has gone — a controller disposed when the dialog's future
  /// completes is still drawn by the closing transition.
  Future<String?> _askForReason() =>
      showDialog<String>(context: context, builder: (BuildContext ctx) => const _ReasonDialog());

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.surface,
      appBar: AppTheme.appBar(context, 'طلبات التوثيق'),
      body: SafeArea(
        child: Column(
          children: <Widget>[
            _tabBar(),
            Expanded(child: _list()),
          ],
        ),
      ),
    );
  }

  /// The two lists (0531), the look of the other queues' tab row (`QueueTabBar`): two chips in a wrap, so both stay in view on a narrow phone.
  Widget _tabBar() {
    Widget chip(VerificationTab tab, String label) => ChoiceChip(
          key: ValueKey<String>('verification-tab-${tab.wire}'),
          label: Text(label, style: TextStyle(fontSize: 12.5.r)),
          selected: tab == _tab,
          selectedColor: AppTheme.accent.withValues(alpha: 0.12),
          onSelected: (_) => _choose(tab),
        );
    return Padding(
      padding: EdgeInsets.fromLTRB(16.w, 10.h, 16.w, 4.h),
      child: Align(
        alignment: AlignmentDirectional.centerStart,
        child: Wrap(
          spacing: 8.w,
          runSpacing: 6.h,
          children: <Widget>[
            chip(VerificationTab.pending, kQueueTabPending),
            chip(VerificationTab.verified, kQueueTabVerified),
          ],
        ),
      ),
    );
  }

  Widget _list() {
    return _loading
            ? const Center(child: CircularProgressIndicator())
            // Decisions emptied the list after a next page failed: that
            // failure is the page's now, never the empty sentence.
            : _error != null || (_rows.isEmpty && _moreFailed != null)
                ? _errorView()
                : RefreshIndicator(
                    color: AppTheme.accent,
                    onRefresh: _load,
                    // Empty only when the queue says so: decisions that emptied
                    // what was loaded leave its next page, which the end reads.
                    child: _rows.isEmpty && _next == null
                        ? ListView(
                            physics: const AlwaysScrollableScrollPhysics(),
                            children: <Widget>[
                              SizedBox(height: 120.h),
                              Icon(Icons.verified_user_outlined, size: 44.r, color: AppTheme.textFaint),
                              SizedBox(height: 10.h),
                              Text(
                                _tab == VerificationTab.verified ? kQueueVerifiedEmpty : 'لا توجد طلبات توثيق بانتظار المراجعة',
                                textAlign: TextAlign.center,
                                style: TextStyle(fontSize: 13.r, color: AppTheme.textSecondary),
                              ),
                            ],
                          )
                        : ListView.builder(
                            physics: const AlwaysScrollableScrollPhysics(),
                            padding: EdgeInsets.fromLTRB(12.w, 12.h, 12.w, 24.h),
                            itemCount: _rows.length + (_next == null ? 0 : 1),
                            itemBuilder: (BuildContext ctx, int index) {
                              if (index < _rows.length) return _card(_rows[index]);
                              // The end after a failed page: asked again only by
                              // hand, which draws the end below again, and it asks.
                              if (_moreFailed != null) {
                                return Center(
                                  child: TextButton(
                                    onPressed: () => setState(() => _moreFailed = null),
                                    child: const Text('إعادة المحاولة'),
                                  ),
                                );
                              }
                              // The end of what is loaded: the next page.
                              WidgetsBinding.instance.addPostFrameCallback((_) => _more());
                              return Padding(
                                padding: EdgeInsets.all(16.r),
                                child: const Center(child: CircularProgressIndicator(strokeWidth: 2)),
                              );
                            },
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
            Text(_error ?? _moreFailed ?? '', textAlign: TextAlign.center, style: TextStyle(fontSize: 13.r, color: AppTheme.textSecondary)),
            SizedBox(height: 10.h),
            TextButton(onPressed: _load, child: const Text('إعادة المحاولة')),
          ],
        ),
      ),
    );
  }

  Widget _card(VerificationRow row) {
    final bool busy = _busy.contains(row.accountId);
    final String? document = row.documentAddress;
    return Container(
      key: ValueKey<String>('verification-card-${row.accountId}'),
      margin: EdgeInsets.only(bottom: 10.h),
      padding: EdgeInsets.all(14.r),
      decoration: AppTheme.cardDecoration,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Row(
            children: <Widget>[
              if (row.document != null)
                AppChip(
                  label: row.document!.label,
                  icon: Icons.badge_outlined,
                  color: AppTheme.accent,
                  background: AppTheme.tint,
                ),
              const Spacer(),
              Flexible(
                child: Text(
                  row.name,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  textAlign: TextAlign.right,
                  style: TextStyle(fontSize: 14.r, fontWeight: FontWeight.bold, color: AppTheme.textPrimary),
                ),
              ),
            ],
          ),
          // His own request (0524): said before anything else on the card, and the two verdicts below are not drawn.
          if (row.own) ...<Widget>[
            SizedBox(height: 8.h),
            Container(
              key: ValueKey<String>('verification-own-${row.accountId}'),
              padding: EdgeInsets.all(10.r),
              decoration: BoxDecoration(color: AppTheme.tint, borderRadius: BorderRadius.circular(10.r)),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  Icon(Icons.info_outline, size: 16.r, color: AppTheme.accent),
                  SizedBox(width: 8.w),
                  Expanded(
                    child: Text(
                      _tab == VerificationTab.verified
                          ? (row.anotherModerator ? kQueueOwnRemove : kQueueOwnRemoveAlone)
                          : (row.anotherModerator ? kQueueOwn : kQueueOwnAlone),
                      textAlign: TextAlign.right,
                      style: TextStyle(fontSize: 12.r, height: 1.5, fontWeight: FontWeight.w600, color: AppTheme.textPrimary),
                    ),
                  ),
                ],
              ),
            ),
          ],
          SizedBox(height: 6.h),
          Text(
            '${row.phone}\n'
            'رقم الوثيقة: ${row.documentNumber}',
            textAlign: TextAlign.right,
            style: TextStyle(fontSize: 12.r, height: 1.6, color: AppTheme.textSecondary),
          ),
          if (row.numberMalformed)
            Padding(
              padding: EdgeInsets.only(top: 4.h),
              child: Text(kQueueMalformed,
                  textAlign: TextAlign.right, style: TextStyle(fontSize: 11.5.r, color: Colors.redAccent)),
            ),
          if (row.scanNote.isNotEmpty) _signalLine(row.scanNote, good: row.documentMatches == true, bad: row.scanMismatch),
          if (_tab == VerificationTab.pending && row.lastRemovalAt != null) _earlierRemoval(row),
          if (document != null) ...<Widget>[
            SizedBox(height: 10.h),
            if (_opened.contains(row.accountId))
              _documentImage(document)
            else
              OutlinedButton.icon(
                onPressed: () => setState(() {
                  _opened.add(row.accountId);
                  _drawn.add(document);
                }),
                icon: Icon(Icons.image_outlined, size: 16.r, color: AppTheme.accent),
                label: Text('عرض صورة الوثيقة', style: TextStyle(fontSize: 12.r, color: AppTheme.accent)),
              ),
          ],
          if (_tab == VerificationTab.verified) ...<Widget>[
            if (row.decidedAt != null)
              Padding(
                padding: EdgeInsets.only(top: 8.h),
                // Each minute while the queue is shown (F-sweep F38).
                child: MinuteClock(
                    builder: (BuildContext _, DateTime now) => Text(queueVerifiedAgo(row.decidedAt!, now: now),
                        key: ValueKey<String>('verification-ago-${row.accountId}'),
                        textAlign: TextAlign.right,
                        style: TextStyle(fontSize: 11.5.r, color: AppTheme.textFaint))),
              ),
            if (!row.own) ...<Widget>[SizedBox(height: 12.h), _removal(row, busy)],
          ] else if (!row.own) ...<Widget>[
            SizedBox(height: 12.h),
            _verdicts(row, busy),
          ],
        ],
      ),
    );
  }

  /// The one action of a badge that stands (0531): drawn on every badge but the moderator's own.
  Widget _removal(VerificationRow row, bool busy) {
    return Align(
      alignment: AlignmentDirectional.centerStart,
      child: OutlinedButton.icon(
        key: ValueKey<String>('verification-remove-${row.accountId}'),
        onPressed: busy ? null : () => _remove(row),
        icon: busy
            ? SizedBox(width: 14.r, height: 14.r, child: const CircularProgressIndicator(strokeWidth: 2, color: Colors.redAccent))
            : Icon(Icons.remove_moderator_outlined, size: 15.r, color: Colors.redAccent),
        label: Text(kQueueRemove, style: TextStyle(fontSize: 12.r, color: Colors.redAccent)),
        style: OutlinedButton.styleFrom(side: const BorderSide(color: Colors.redAccent)),
      ),
    );
  }

  /// The two verdicts, drawn on every request but the moderator's own.
  Widget _verdicts(VerificationRow row, bool busy) {
    return Row(
      children: <Widget>[
        OutlinedButton.icon(
          onPressed: busy ? null : () => _decide(row, false),
          icon: Icon(Icons.close, size: 15.r, color: Colors.redAccent),
          label: Text('رفض', style: TextStyle(fontSize: 12.r, color: Colors.redAccent)),
          style: OutlinedButton.styleFrom(side: const BorderSide(color: Colors.redAccent)),
        ),
        const Spacer(),
        ElevatedButton.icon(
          style: ElevatedButton.styleFrom(backgroundColor: AppTheme.accent),
          onPressed: busy ? null : () => _decide(row, true),
          icon: busy
              ? SizedBox(
                  width: 14.r,
                  height: 14.r,
                  child: const CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                )
              : Icon(Icons.verified_outlined, size: 16.r, color: Colors.white),
          label: Text('توثيق الحساب', style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.bold, color: Colors.white)),
        ),
      ],
    );
  }

  /// The document, through P6: the moderator's own session, a sixty-second
  /// address, never kept on disk.
  Widget _documentImage(String address) {
    return ClipRRect(
      borderRadius: BorderRadius.circular(12.r),
      child: Image(
        image: PrivateImage(address, reads: _reads),
        height: 220.h,
        width: double.infinity,
        fit: BoxFit.cover,
        loadingBuilder: (BuildContext ctx, Widget child, ImageChunkEvent? progress) => progress == null
            ? child
            : Container(
                height: 160.h,
                alignment: Alignment.center,
                color: Colors.grey.shade100,
                child: const CircularProgressIndicator(strokeWidth: 2),
              ),
        errorBuilder: (BuildContext ctx, Object error, StackTrace? stack) {
          // P6 refused the step-up: the gate, as a refused verdict or read is (R22-V-3).
          if (_lapsed(error)) WidgetsBinding.instance.addPostFrameCallback((_) => _stepUp());
          return Container(
            height: 60.h,
            alignment: Alignment.center,
            color: Colors.grey.shade100,
            child: Text('تعذر تحميل صورة الوثيقة', style: TextStyle(fontSize: 12.r, color: AppTheme.textFaint)),
          );
        },
      ),
    );
  }

  /// pwR5-A5c: the badge was taken away before this request was sent again: when, why, and what to check before giving it back.
  Widget _earlierRemoval(VerificationRow row) => Container(
        key: ValueKey<String>('verification-earlier-removal-${row.accountId}'),
        margin: EdgeInsets.only(top: 8.h),
        padding: EdgeInsets.all(10.r),
        decoration: BoxDecoration(
          color: Colors.redAccent.withValues(alpha: 0.06),
          borderRadius: BorderRadius.circular(10.r),
          border: Border.all(color: Colors.redAccent.withValues(alpha: 0.35)),
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            Icon(Icons.history, size: 16.r, color: Colors.redAccent),
            SizedBox(width: 8.w),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: <Widget>[
                  MinuteClock(
                      builder: (BuildContext _, DateTime now) => Text(queueEarlierRemoval(row.lastRemovalAt!, now: now),
                          textAlign: TextAlign.right,
                          style: TextStyle(fontSize: 12.r, height: 1.5, fontWeight: FontWeight.w600, color: AppTheme.textPrimary))),
                  if (row.lastRemovalReason != null)
                    Text(queueEarlierRemovalReason(row.lastRemovalReason!),
                        textAlign: TextAlign.right, style: TextStyle(fontSize: 12.r, height: 1.5, color: AppTheme.textSecondary)),
                  Text(kQueueEarlierRemovalHint,
                      textAlign: TextAlign.right, style: TextStyle(fontSize: 11.r, height: 1.5, color: AppTheme.textFaint)),
                ],
              ),
            ),
          ],
        ),
      );

  Widget _signalLine(String text, {bool good = false, bool bad = false}) {
    final Color colour = good
        ? const Color(0xFF2F8F5B)
        : bad
            ? Colors.redAccent
            : AppTheme.textFaint;
    return Padding(
      padding: EdgeInsets.only(top: 4.h),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.end,
        children: <Widget>[
          Flexible(child: Text(text, textAlign: TextAlign.right, style: TextStyle(fontSize: 11.5.r, color: colour))),
          SizedBox(width: 5.w),
          Icon(
            good
                ? Icons.check_circle_outline
                : bad
                    ? Icons.error_outline
                    : Icons.remove_circle_outline,
            size: 14.r,
            color: colour,
          ),
        ],
      ),
    );
  }
}

class _ReasonDialog extends StatefulWidget {
  const _ReasonDialog();

  @override
  State<_ReasonDialog> createState() => _ReasonDialogState();
}

class _ReasonDialogState extends State<_ReasonDialog> {
  final TextEditingController _reason = TextEditingController();

  @override
  void dispose() {
    _reason.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: TextDirection.rtl,
      child: AlertDialog(
        backgroundColor: Colors.white,
        title: Text('سبب الرفض', style: TextStyle(fontSize: 15.r, fontWeight: FontWeight.bold, color: AppTheme.accent)),
        content: TextField(
          controller: _reason,
          autofocus: true,
          maxLines: 3,
          // The note is bounded in CODE POINTS, which is what the route counts (`note` maxLength 500, Ajv): the shared stop and a counter in the same unit, in place of the field's own
          // `maxLength`, which counts what a reader sees as one letter (a letter typed with its fatha passed it at twice the server's count). Pwr5-CPM, as goods' IN-2.
          // The box's literal was 300 where the route and the client's cut take 500 ([VerificationQueueApi.noteMax]): it is the client's constant now.
          inputFormatters: const <TextInputFormatter>[CodePointLimit(VerificationQueueApi.noteMax)],
          textAlign: TextAlign.right,
          style: TextStyle(fontSize: 13.r),
          decoration: InputDecoration(
            counter: CodePointCounter(controller: _reason, max: VerificationQueueApi.noteMax),
            hintText: 'يصل هذا النص لصاحب الطلب — اشرح ما يجب تصحيحه',
            hintStyle: TextStyle(fontSize: 12.r, color: AppTheme.textFaint),
            border: const OutlineInputBorder(),
          ),
        ),
        actions: <Widget>[
          TextButton(
            onPressed: () => Navigator.of(context).pop(),
            child: Text('إلغاء', style: TextStyle(fontSize: 13.r, color: Colors.black54)),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(backgroundColor: Colors.redAccent),
            onPressed: () => Navigator.of(context).pop(_reason.text.trim()),
            child: Text('رفض الطلب', style: TextStyle(fontSize: 13.r, color: Colors.white)),
          ),
        ],
      ),
    );
  }
}

/// «إزالة التوثيق»: the confirmation and the reason in ONE dialog (a second «هل أنت متأكد؟» would add a tap and no information; the takedown's box does the same).
/// The red button waits for a reason of at least three characters, the takedown's rule (`takedownNote`, reused, not copied), and answers the trimmed note;
/// «إلغاء» answers null and sends nothing. It owns its controller, disposed with it.
class _RemovalDialog extends StatefulWidget {
  const _RemovalDialog({required this.name});

  final String name;

  @override
  State<_RemovalDialog> createState() => _RemovalDialogState();
}

class _RemovalDialogState extends State<_RemovalDialog> {
  final TextEditingController _note = TextEditingController();

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final String? note = takedownNote(_note.text);
    return Directionality(
      textDirection: TextDirection.rtl,
      child: AlertDialog(
        backgroundColor: Colors.white,
        title: Text(kQueueRemove, style: TextStyle(fontSize: 15.r, fontWeight: FontWeight.bold, color: AppTheme.accent)),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            Text(queueRemoveMessage(widget.name), style: TextStyle(fontSize: 13.r, height: 1.6, color: AppTheme.textPrimary)),
            SizedBox(height: 12.h),
            TextField(
              key: const ValueKey<String>('verification-removal-note'),
              controller: _note,
              autofocus: true,
              minLines: 2,
              maxLines: 4,
              // The route's unit, code points (review LOW-1): a field's own `maxLength` counts what a reader sees as one letter, so 200 letters each with a mark (400
              // code points) passed it and lost their last 50 in silence when the note was sent. The stop and the counter below count what the route counts. And a FULL
              // reason refuses a letter instead of cutting its end (delta LOW-2): the shared `CodePointLimit`, which also keeps the text on both sides of a paste and cuts only what was added.
              inputFormatters: const <TextInputFormatter>[CodePointLimit(kTakedownNoteMax)],
              buildCounter: (BuildContext context, {required int currentLength, required bool isFocused, required int? maxLength}) => Text(
                '${codePointCount(_note.text)} / $kTakedownNoteMax',
                key: const ValueKey<String>('verification-removal-counter'),
                // Left to right, as the other counters are: in an RTL dialog it drew «300 / 49».
                textDirection: TextDirection.ltr,
                style: TextStyle(fontSize: 11.r, color: AppTheme.textFaint),
              ),
              textAlign: TextAlign.right,
              style: TextStyle(fontSize: 13.r),
              onChanged: (_) => setState(() {}),
              decoration: const InputDecoration(labelText: kQueueRemoveReason, border: OutlineInputBorder()),
            ),
          ],
        ),
        actions: <Widget>[
          TextButton(
            onPressed: () => Navigator.of(context).pop(),
            child: Text('إلغاء', style: TextStyle(fontSize: 13.r, color: Colors.black54)),
          ),
          ElevatedButton(
            key: const ValueKey<String>('verification-removal-confirm'),
            style: ElevatedButton.styleFrom(backgroundColor: Colors.redAccent),
            onPressed: note == null ? null : () => Navigator.of(context).pop(note),
            child: Text(kQueueRemove, style: TextStyle(fontSize: 13.r, color: Colors.white)),
          ),
        ],
      ),
    );
  }
}
