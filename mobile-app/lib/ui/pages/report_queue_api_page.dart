// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show TextInputFormatter;
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data.dart';
import '../../data/api/api_client.dart';
import '../../data/api/api_messages.dart';
import '../../data/api/report_queue_api.dart';
import '../../data/api/saved_remote.dart' show isApiId;
import '../../data/models/company_model.dart';
import '../../data/models/content_report_model.dart';
import '../../logic/users_cubit/user_cubit.dart';
import '../../shared.dart';
import '../../styles/app_theme.dart';
import '../widgets/home/remote_image.dart';
import '../widgets/notifications/arabic_relative_time.dart';
import '../widgets/quotes/minute_clock.dart' show MinuteClock;
import 'each_worker_page.dart';
import 'moderator_offer_page.dart';
import '../widgets/reads_again_when_shown.dart';
import '../widgets/reviews/review_words_limit.dart' show CodePointCounter, CodePointLimit;

/// «البلاغات»: the reports by tab, newest filed first (O2), each closed as
/// acted on or as needing nothing (O3). It says what the Firebase app's page
/// (`ReportsAdminPage`, removed with that build) said wherever the two could
/// say the same; the sentences only this backend needs are the site's
/// (`REPORT_QUEUE_COPY`, webapp/src/lib/models/reportQueueApi.ts).
///
/// What the API does not serve is not drawn: no «الكل» tab (O2 serves one
/// status at a time). What it serves beyond the Firebase page is: the reported
/// account's name, and how many other reports are open against it.
///
/// A refusal of the step-up (403) means the elevation lapsed: it is cleared
/// and the page leaves, and the hub behind it is the gate again.
class ReportQueueApiPage extends StatefulWidget {
  const ReportQueueApiPage({super.key, this.queue});

  /// The API's queue; the build's own when none is given.
  final ReportQueueApi? queue;

  @override
  State<ReportQueueApiPage> createState() => _ReportQueueApiPageState();
}

/// The sentences only the API's queue says (the site's, word for word).
const String kReportQueueGone = 'لم يعد هذا البلاغ في الانتظار';

/// Q3 (the owner, 28 Nov): a colleague decided it first. Passive: true whoever moved it, and no verdict is named.
const String kReportQueueChanged = 'بُتّ في هذا البلاغ قبل قرارك — لم يُحفظ قرارك وأُعيد تحميل القائمة';
const String kReportQueueRouted = 'لا يمكنك البت في هذا البلاغ لصلتك بأحد طرفيه — يبت فيه مشرف آخر';

/// The sentence on a report the moderator is himself a PARTY of, the reported or the reporter (0519: a party never decides, deadlock or not).
/// It does not promise that another moderator decides: there may be none who may.
const String kReportQueueParty = 'لا يمكنك البت في هذا البلاغ لأنك أحد طرفيه';

/// The warning on a report the moderator is tied to and may decide ANYWAY, because no other moderator is free (0519, Decision W's deadlock
/// permit; the owner, 25 Nov 2026: «the moderator can still decide, with a warning on the card»). It says the three things before the press: the
/// tie, that nobody else is free, and that the decision is recorded with that note.
const String kReportQueueTiedDeadlock = 'لك صلة بأحد طرفي هذا البلاغ ولا يوجد مشرف آخر مؤهل — يمكنك البت فيه، ويُسجَّل قرارك مع ملاحظة بوجود الصلة';

/// The line on a CLOSED report that was decided that way: the record, naming nobody.
const String kReportQueueDecidedTied = 'بُتّ في هذا البلاغ مع وجود صلة للمشرف بأحد طرفيه، لعدم وجود مشرف آخر مؤهل';
const String kReportQueueOthersOpen = 'بلاغات أخرى مفتوحة ضده:';

/// The heading over the pictures dropped while the report was open — the site's
/// copy, word for word (REPORT-HOLD).
const String kReportQueueHeldPhotos = 'صور حذفها المقاول من المشروع بعد البلاغ';

/// «عرض مسار العرض» on the card of a report against an offer.
const String kReportQueueOfferPath = 'عرض مسار العرض';

/// «عرض الحساب» on an account C2 does not answer: a customer, a suspended
/// contractor or a deleted account have no public page, and C2 says the same
/// 404 for each, so this says what is true of all three.
const String kReportQueueNoPage = 'لا توجد صفحة عامة لهذا الحساب';

/// A party whose account has a blank name: the queues' own word (the property queue's advertiser, the project queue's customer), so the
/// line never reads «المُبلِّغ: » with nothing after it.
const String kReportQueueNoName = 'بدون اسم';

/// E2E E3: «صرف النظر» asks first, like the moderator's other verdicts. Before, one tap closed the report with no question and no way back, and
/// the reporter was told «راجعنا بلاغك» at once. The reason is optional and is read by the moderators only (the closed tab's «القرار: …»).
const String kReportDismissTitle = 'صرف النظر عن البلاغ؟';
const String kReportDismissLead = 'سيُغلق البلاغ دون أي إجراء على المحتوى، ويُبلَّغ مقدمه بأن فريق مقاولون راجعه.';
const String kReportDismissHint = 'السبب (اختياري)، يقرؤه المشرفون فقط';
const String kReportDismissYes = 'تأكيد صرف النظر';

class _ReportQueueApiPageState extends State<ReportQueueApiPage> with ReadsAgainWhenShown<ReportQueueApiPage> {
  late final ReportQueueApi _queue = widget.queue ?? ReportQueueApi.fromEnvironment();

  List<QueuedReport> _reports = <QueuedReport>[];
  ReportStatus _filter = ReportStatus.pending;
  bool _loading = true;
  bool _loadingMore = false;
  String? _next;
  String? _error;

  /// Which read is current: a tab changed mid-read drops the old tab's answer.
  int _read = 0;

  /// Report ids mid-write, so one row's buttons disable without freezing the
  /// rest of the queue.
  final Set<String> _busyIds = <String>{};
  bool _left = false;

  /// The reports decided on this page, in order: a read asked before a decision landed must not put
  /// its row back ([_decided] writes it).
  final List<QueuedReport> _decidedHere = <QueuedReport>[];

  /// A quiet read from the top is out: «تحميل المزيد» reads nothing meanwhile ([_loadMore]).
  bool _readingAgain = false;

  /// Shown again (a reported account's page opened from here closed): the tab shown read again from
  /// its first page, quietly.
  @override
  Future<void> readAgain() => _load(quiet: true);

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
    if (mounted) Navigator.of(context).maybePop();
  }

  bool _lapsed(Object e) => e is ApiException && e.code == 'forbidden';

  /// [quiet]: shown again. The rows stay drawn while the read runs (no spinner), a report decided
  /// meanwhile stays out as [_decided] took it out, and a failure keeps the rows and says nothing; a
  /// lapsed elevation still leaves. A read, or a next page, still under way is let finish.
  Future<void> _load({bool quiet = false}) async {
    if (quiet && (_loading || _loadingMore || _left)) return;
    final int read = ++_read;
    final int decided = _decidedHere.length;
    if (quiet) {
      _readingAgain = true;
    } else {
      setState(() {
        _loading = true;
        _loadingMore = false;
        _error = null;
      });
    }
    try {
      final ReportQueuePage page = await _queue.page(_filter);
      if (!mounted || read != _read) return;
      List<QueuedReport> rows = page.rows;
      if (_filter == ReportStatus.pending) {
        for (final QueuedReport gone in _decidedHere.skip(decided)) {
          rows = _without(rows, gone);
        }
      }
      setState(() {
        _reports = rows;
        _next = page.nextCursor;
        _loading = false;
        _loadingMore = false;
        _error = null;
      });
    } catch (e) {
      if (!mounted || read != _read) return;
      if (_lapsed(e)) return _stepUp();
      if (quiet) return;
      setState(() {
        _loading = false;
        _error = moderatorFailureText(e, page: 'تعذر تحميل البلاغات — تأكد أنك مسجل بحساب مشرف');
      });
    } finally {
      if (read == _read) _readingAgain = false;
    }
  }

  /// The next page, on «تحميل المزيد». Pressed while a quiet read from the top is out, it reads
  /// nothing: its cursor belongs to the old walk, and the page it brought would land under the new
  /// first page, skipping the reports filed since (the queue is newest first, O2). Pressed again once
  /// the read is in, it reads the cursor that read brought.
  Future<void> _loadMore() async {
    final String? cursor = _next;
    if (_loadingMore || cursor == null || _readingAgain) return;
    final int read = _read;
    setState(() => _loadingMore = true);
    try {
      final ReportQueuePage page = await _queue.page(_filter, cursor: cursor);
      if (!mounted || read != _read) return;
      setState(() {
        final Set<String> shown = <String>{for (final QueuedReport r in _reports) r.id};
        _reports = <QueuedReport>[..._reports, ...page.rows.where((QueuedReport r) => !shown.contains(r.id))];
        _next = page.nextCursor;
        _loadingMore = false;
      });
    } catch (e) {
      if (!mounted || read != _read) return;
      if (_lapsed(e)) return _stepUp();
      setState(() => _loadingMore = false);
      showAlertToast(e is ApiException ? apiMessage(e) : 'تعذر تحميل المزيد', context);
    }
  }

  Future<void> _close(QueuedReport report, {required bool resolved}) async {
    // A resolution is worth one line so the second moderator knows what was actually done; a dismissal asks first (E3), with
    // a reason it may leave empty. Either dialog cancelled sends nothing.
    final String? note = await _askForNote(dismissal: !resolved);
    if (note == null || !mounted) return;

    setState(() => _busyIds.add(report.id));
    try {
      await _queue.decide(report.id, resolved: resolved, seen: report.status.name, note: note);
    } catch (e) {
      if (!mounted) return;
      setState(() => _busyIds.remove(report.id));
      if (_lapsed(e)) return _stepUp();
      if (e is ApiException && e.code == 'not_found') {
        _decided(report);
        showAlertToast(kReportQueueGone, context);
      } else if (e is ApiException && e.code == 'conflict' && e.reason == 'state_changed') {
        // Q3: the report moved since this screen drew it. Nothing was written. The row leaves, is remembered as decided here (a read already
        // out cannot bring it back), the sentence says so, and the tab is read again quietly for what is there now.
        _decided(report);
        showAlertToast(kReportQueueChanged, context);
        _load(quiet: true);
      } else if (e is ApiException && e.code == 'conflict' && e.reason == 'party') {
        // The moderator is a party of this report himself (0519): the row stays, and now says THAT, not «another moderator decides».
        setState(() {
          _reports = <QueuedReport>[for (final QueuedReport r in _reports) r.id == report.id ? r.asParty() : r];
        });
        showAlertToast(kReportQueueParty, context);
      } else if (e is ApiException && e.code == 'conflict' && e.reason == 'routed') {
        // The report still waits, for another moderator: the row stays — and now says so up front instead of offering
        // the same two buttons again (an older server that never sent the flag, or a tie made since the read).
        setState(() {
          _reports = <QueuedReport>[for (final QueuedReport r in _reports) r.id == report.id ? r.asRouted() : r];
        });
        showAlertToast(kReportQueueRouted, context);
      } else {
        showAlertToast('تعذر حفظ القرار، حاول مرة أخرى', context);
      }
      return;
    }

    if (!mounted) return;
    setState(() => _busyIds.remove(report.id));
    _decided(report);
    showDoneToast(resolved ? 'تم إغلاق البلاغ' : 'تم صرف البلاغ', context);
  }

  /// A report decided, or found gone, leaves the pending tab in place rather
  /// than on the next refresh, so working through a backlog reads as progress;
  /// and the rows against the same account count one fewer open besides
  /// themselves, as O2 would now count them. Only on the pending tab, as on the
  /// Firebase page: the answer can arrive after the moderator changed tabs, and
  /// the closed tab's own read lists the report just closed. Only while the row
  /// is still drawn: a list read again since counts without it already.
  void _decided(QueuedReport report) {
    _decidedHere.add(report);
    if (_filter != ReportStatus.pending || !_reports.any((QueuedReport r) => r.id == report.id)) return;
    setState(() => _reports = _without(_reports, report));
  }

  /// [rows] without [report], the rows against the same account counting one fewer open; [rows] as
  /// they are when [report] is not among them.
  static List<QueuedReport> _without(List<QueuedReport> rows, QueuedReport report) {
    if (!rows.any((QueuedReport r) => r.id == report.id)) return rows;
    final bool counted = report.reportedId.isNotEmpty;
    return <QueuedReport>[
      for (final QueuedReport r in rows)
        if (r.id != report.id) counted && r.reportedId == report.reportedId ? r.oneFewerOpen() : r,
    ];
  }

  /// The note, in the Firebase page's dialog; for a dismissal, the question «صرف النظر عن البلاغ؟» with an optional reason (E3). The
  /// dialog owns its controller, disposed with it once its route has gone: disposed when the dialog's future completed, it was still
  /// read by the field animating out. null: cancelled.
  Future<String?> _askForNote({required bool dismissal}) =>
      showDialog<String>(context: context, builder: (BuildContext ctx) => _NoteDialog(dismissal: dismissal));

  /// Opens the reported account's public page (C2, by the account's id), as
  /// the Firebase page opened it by phone. C2 answers a contractor who is
  /// listed; anyone else has no page to open.
  Future<void> _openReportedAccount(QueuedReport report) async {
    if (report.reportedId.isEmpty) return;
    final UsersCubit users = context.read<UsersCubit>();
    UserModel? reported;
    try {
      reported = await users.loadProfile(report.reportedId);
    } catch (e) {
      if (!mounted) return;
      showAlertToast(e is ApiException ? apiMessage(e) : kReportQueueNoPage, context);
      return;
    }
    if (!mounted) return;
    final UserModel? page = reported;
    if (page == null) {
      showAlertToast(kReportQueueNoPage, context);
      return;
    }
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => BlocProvider<UsersCubit>.value(
          value: users,
          child: EachWorkerPage(worker: page),
        ),
      ),
    );
  }

  /// «عرض مسار العرض» on the card of a report against an OFFER: its whole path, read only ([ModeratorOfferPage]).
  Future<void> _openOffer(QueuedReport report) => Navigator.of(context).push(
        MaterialPageRoute<void>(builder: (_) => ModeratorOfferPage(offerId: report.contentId, queue: _queue)),
      );

  // -------------------------------------------------------------------- build

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.surface,
      appBar: AppTheme.appBar(context, 'البلاغات'),
      body: SafeArea(
        child: Column(
          children: <Widget>[
            _filterBar(),
            Expanded(child: _body()),
          ],
        ),
      ),
    );
  }

  Widget _filterBar() {
    return SizedBox(
      height: 52.h,
      child: ListView(
        scrollDirection: Axis.horizontal,
        reverse: true,
        padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 8.h),
        children: <Widget>[
          for (final ReportStatus filter in ReportStatus.values)
            Padding(
              padding: EdgeInsets.only(left: 8.w),
              child: ChoiceChip(
                label: Text(
                  filter.label,
                  style: TextStyle(
                    fontSize: 12.r,
                    fontWeight: FontWeight.bold,
                    color: filter == _filter ? Colors.white : AppTheme.textSecondary,
                  ),
                ),
                selected: filter == _filter,
                showCheckmark: false,
                backgroundColor: Colors.white,
                selectedColor: AppTheme.accent,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(20.r),
                  side: BorderSide(color: AppTheme.border),
                ),
                onSelected: (_) {
                  setState(() => _filter = filter);
                  _load();
                },
              ),
            ),
        ],
      ),
    );
  }

  Widget _body() {
    if (_loading) {
      return const Center(child: CircularProgressIndicator());
    }
    if (_error != null) {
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
    // Empty only when the server says so: a page the moderator's own verdicts
    // emptied still has «تحميل المزيد» while there is a next page (rev22, R-1;
    // the queues' lesson, Q-2).
    if (_reports.isEmpty && _next == null) {
      return RefreshIndicator(
        color: AppTheme.accent,
        onRefresh: _load,
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          children: <Widget>[
            SizedBox(height: 120.h),
            Icon(Icons.inbox_outlined, size: 44.r, color: AppTheme.textFaint),
            SizedBox(height: 10.h),
            Text(
              _filter == ReportStatus.pending ? 'لا توجد بلاغات بانتظار المراجعة' : 'لا توجد بلاغات هنا',
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 13.r, color: AppTheme.textSecondary),
            ),
          ],
        ),
      );
    }

    return RefreshIndicator(
      color: AppTheme.accent,
      onRefresh: _load,
      child: ListView.builder(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: EdgeInsets.fromLTRB(12.w, 12.h, 12.w, 24.h),
        itemCount: _reports.length + 1,
        itemBuilder: (BuildContext ctx, int index) {
          if (index == _reports.length) {
            if (_next == null) return SizedBox(height: 12.h);
            return Padding(
              padding: EdgeInsets.symmetric(vertical: 12.h),
              child: Center(
                child: _loadingMore
                    ? const CircularProgressIndicator()
                    : TextButton(onPressed: _loadMore, child: const Text('تحميل المزيد')),
              ),
            );
          }
          return _reportCard(_reports[index]);
        },
      ),
    );
  }

  Widget _reportCard(QueuedReport report) {
    final bool busy = _busyIds.contains(report.id);
    final ReportStatus status = report.status;
    // Each party by NAME, never by phone (pathwalk round 5, item 43: the server sends none). A party that is an account with a blank name is
    // «بدون اسم»; a report against no account names no reported party (its id is empty), and a guest's names no reporter (its name is null).
    final String reported = report.reportedId.isEmpty ? '' : (report.reportedName.trim().isEmpty ? kReportQueueNoName : report.reportedName.trim());
    final String? reporterName = report.reporterName;
    final String reporter = reporterName == null ? '' : (reporterName.trim().isEmpty ? kReportQueueNoName : reporterName.trim());
    final String parties = <String>[
      if (reported.isNotEmpty) 'المُبلَّغ عنه: $reported',
      if (reporter.isNotEmpty) 'المُبلِّغ: $reporter',
    ].join('  ·  ');

    return Container(
      key: ValueKey<String>('report-card-${report.id}'),
      margin: EdgeInsets.only(bottom: 10.h),
      padding: EdgeInsets.all(14.r),
      decoration: AppTheme.cardDecoration,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Row(
            children: <Widget>[
              AppChip(
                label: report.kindLabel,
                icon: Icons.flag_outlined,
                color: AppTheme.accent,
                background: AppTheme.tint,
              ),
              SizedBox(width: 6.w),
              if (status != ReportStatus.pending)
                AppChip(
                  label: status.label,
                  color: status == ReportStatus.resolved ? const Color(0xFF2F8F5B) : Colors.blueGrey,
                  background: Colors.grey.shade100,
                ),
              // The age takes what the chips leave and ends in «…» past it. It grows
              // with the report («منذ يوم», then «منذ 11 شهرًا»), and beside a Spacer
              // it pushed the row past the card's edge once a closed row had both chips.
              Expanded(
                // Each minute while the queue is shown (F-sweep F38).
                child: MinuteClock(
                  builder: (BuildContext _, DateTime now) => Text(
                    arabicRelativeTime(report.filedAt, now: now),
                    textAlign: TextAlign.end,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(fontSize: 11.r, color: AppTheme.textFaint),
                  ),
                ),
              ),
            ],
          ),
          SizedBox(height: 10.h),
          // Another moderator decides this one (0399): said before anything else on the card, in the site's sentence, and the
          // verdict buttons below are not drawn. Only a waiting row: a closed one never had them.
          if (status == ReportStatus.pending && report.routed) ...<Widget>[
            Container(
              key: ValueKey<String>(report.party ? 'report-party-${report.id}' : 'report-routed-${report.id}'),
              padding: EdgeInsets.all(10.r),
              decoration: BoxDecoration(color: AppTheme.tint, borderRadius: BorderRadius.circular(10.r)),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  Icon(Icons.info_outline, size: 16.r, color: AppTheme.accent),
                  SizedBox(width: 8.w),
                  Expanded(
                    child: Text(
                      report.party ? kReportQueueParty : kReportQueueRouted,
                      textAlign: TextAlign.right,
                      style: TextStyle(fontSize: 12.r, height: 1.5, fontWeight: FontWeight.w600, color: AppTheme.textPrimary),
                    ),
                  ),
                ],
              ),
            ),
            SizedBox(height: 10.h),
          ],
          // Tied to a party, and nobody else is free (0519): the verdicts stay, and the card warns BEFORE the press that the decision is
          // recorded with that note. The server's word (`inConflict`), never the app's guess; a routed row never says both.
          if (status == ReportStatus.pending && !report.routed && report.inConflict) ...<Widget>[
            Container(
              key: ValueKey<String>('report-tied-deadlock-${report.id}'),
              padding: EdgeInsets.all(10.r),
              decoration: BoxDecoration(
                color: Colors.amber.shade50,
                borderRadius: BorderRadius.circular(10.r),
                border: Border.all(color: Colors.amber.shade700),
              ),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  Icon(Icons.warning_amber_rounded, size: 16.r, color: Colors.amber.shade900),
                  SizedBox(width: 8.w),
                  Expanded(
                    child: Text(
                      kReportQueueTiedDeadlock,
                      textAlign: TextAlign.right,
                      style: TextStyle(fontSize: 12.r, height: 1.5, fontWeight: FontWeight.w600, color: AppTheme.textPrimary),
                    ),
                  ),
                ],
              ),
            ),
            SizedBox(height: 10.h),
          ],
          Text(
            report.reasonLabel,
            textAlign: TextAlign.right,
            style: TextStyle(fontSize: 13.5.r, fontWeight: FontWeight.bold, color: AppTheme.textPrimary),
          ),
          if (report.details.trim().isNotEmpty) ...<Widget>[
            SizedBox(height: 4.h),
            Text(
              report.details,
              textAlign: TextAlign.right,
              style: TextStyle(fontSize: 12.r, height: 1.5, color: AppTheme.textSecondary),
            ),
          ],
          if (report.contentSummary.trim().isNotEmpty) ...<Widget>[
            SizedBox(height: 8.h),
            // The reported words themselves, kept apart from the reporter's —
            // captured at report time, so they survive the author deleting the
            // content.
            Container(
              padding: EdgeInsets.all(10.r),
              decoration: BoxDecoration(
                color: Colors.grey.shade50,
                borderRadius: BorderRadius.circular(10.r),
                border: Border.all(color: AppTheme.border),
              ),
              child: Text(
                report.contentSummary,
                textAlign: TextAlign.right,
                maxLines: 4,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(fontSize: 12.r, height: 1.5, color: AppTheme.textPrimary),
              ),
            ),
          ],
          // Below the reported words and above «المُبلَّغ عنه:», as the site draws them;
          // only an open report carries any (QueuedReport.fromJson).
          if (report.heldPhotos.isNotEmpty) ...<Widget>[
            SizedBox(height: 8.h),
            Text(
              kReportQueueHeldPhotos,
              textAlign: TextAlign.right,
              style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.w600, color: AppTheme.textPrimary),
            ),
            SizedBox(height: 6.h),
            SizedBox(
              key: ValueKey<String>('report-held-photos-${report.id}'),
              height: 96.r,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                itemCount: report.heldPhotos.length,
                separatorBuilder: (_, __) => SizedBox(width: 6.w),
                itemBuilder: (BuildContext _, int i) => ClipRRect(
                  borderRadius: BorderRadius.circular(10.r),
                  child: RemoteImage(
                    url: report.heldPhotos[i],
                    width: 96.r,
                    height: 96.r,
                    fallbackIcon: Icons.image_outlined,
                    backgroundColor: Colors.grey.shade100,
                  ),
                ),
              ),
            ),
          ],
          if (parties.isNotEmpty) ...<Widget>[
            SizedBox(height: 8.h),
            Text(
              parties,
              textAlign: TextAlign.right,
              style: TextStyle(fontSize: 11.r, color: AppTheme.textFaint),
            ),
          ],
          if (report.othersOpen > 0) ...<Widget>[
            SizedBox(height: 4.h),
            Text(
              '$kReportQueueOthersOpen ${report.othersOpen}',
              textAlign: TextAlign.right,
              style: TextStyle(fontSize: 11.r, fontWeight: FontWeight.w600, color: AppTheme.accent),
            ),
          ],
          if (status != ReportStatus.pending && report.resolutionNote.trim().isNotEmpty) ...<Widget>[
            SizedBox(height: 4.h),
            Text(
              'القرار: ${report.resolutionNote}',
              textAlign: TextAlign.right,
              style: TextStyle(fontSize: 11.r, color: AppTheme.textFaint),
            ),
          ],
          // The record of a decision made while tied (0519): on a closed report only, naming nobody.
          if (status != ReportStatus.pending && report.decidedInConflict) ...<Widget>[
            SizedBox(height: 4.h),
            Text(
              kReportQueueDecidedTied,
              key: ValueKey<String>('report-decided-tied-${report.id}'),
              textAlign: TextAlign.right,
              style: TextStyle(fontSize: 11.r, fontWeight: FontWeight.w600, color: Colors.amber.shade900),
            ),
          ],
          SizedBox(height: 10.h),
          // A Wrap, not the Firebase page's Row: at a Pixel 6's width the
          // three buttons did not fit one line, and the verdicts go under
          // «عرض الحساب» rather than off the card.
          Wrap(
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: 8.w,
            runSpacing: 6.h,
            children: <Widget>[
              if (report.reportedId.isNotEmpty)
                OutlinedButton.icon(
                  onPressed: busy ? null : () => _openReportedAccount(report),
                  icon: Icon(Icons.person_search_outlined, size: 15.r, color: AppTheme.accent),
                  label: Text('عرض الحساب', style: TextStyle(fontSize: 12.r, color: AppTheme.accent)),
                  style: OutlinedButton.styleFrom(padding: EdgeInsets.symmetric(horizontal: 10.w)),
                ),
              if (report.kind == 'offer' && isApiId(report.contentId))
                OutlinedButton.icon(
                  key: ValueKey<String>('report-offer-${report.id}'),
                  onPressed: busy ? null : () => _openOffer(report),
                  icon: Icon(Icons.timeline, size: 15.r, color: AppTheme.accent),
                  label: Text(kReportQueueOfferPath, style: TextStyle(fontSize: 12.r, color: AppTheme.accent)),
                  style: OutlinedButton.styleFrom(padding: EdgeInsets.symmetric(horizontal: 10.w)),
                ),
              if (status == ReportStatus.pending && !report.routed)
                Row(
                  mainAxisSize: MainAxisSize.min,
                  children: <Widget>[
                    OutlinedButton(
                      onPressed: busy ? null : () => _close(report, resolved: false),
                      style: OutlinedButton.styleFrom(padding: EdgeInsets.symmetric(horizontal: 10.w)),
                      child: Text('صرف النظر', style: TextStyle(fontSize: 12.r, color: AppTheme.textSecondary)),
                    ),
                    SizedBox(width: 8.w),
                    ElevatedButton(
                      style: ElevatedButton.styleFrom(
                        backgroundColor: AppTheme.accent,
                        padding: EdgeInsets.symmetric(horizontal: 12.w),
                      ),
                      onPressed: busy ? null : () => _close(report, resolved: true),
                      child: Text('تمت المعالجة', style: TextStyle(fontSize: 12.r, color: Colors.white)),
                    ),
                  ],
                ),
            ],
          ),
        ],
      ),
    );
  }
}

/// «ما الذي تم عمله؟»: the Firebase page's dialog, in its words; [dismissal]: «صرف النظر عن البلاغ؟», which says what the dismissal does
/// and takes an optional reason (E3).
class _NoteDialog extends StatefulWidget {
  const _NoteDialog({required this.dismissal});

  final bool dismissal;

  @override
  State<_NoteDialog> createState() => _NoteDialogState();
}

class _NoteDialogState extends State<_NoteDialog> {
  final TextEditingController _note = TextEditingController();

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: TextDirection.rtl,
      child: AlertDialog(
        backgroundColor: Colors.white,
        title: Text(widget.dismissal ? kReportDismissTitle : 'ما الذي تم عمله؟',
            style: TextStyle(fontSize: 15.r, fontWeight: FontWeight.bold, color: AppTheme.accent)),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            if (widget.dismissal) ...<Widget>[
              Text(kReportDismissLead, style: TextStyle(fontSize: 13.r, height: 1.5, color: AppTheme.textSecondary)),
              SizedBox(height: 10.h),
            ],
            TextField(
              controller: _note,
              // A dismissal's reason is optional: the keyboard does not cover the question it answers.
              autofocus: !widget.dismissal,
              maxLines: 3,
              // The note is bounded in CODE POINTS, which is what the route counts (`note` maxLength 300, Ajv): the shared stop and a counter in the same unit, in place of the field's own
              // `maxLength`, which counts what a reader sees as one letter (a letter typed with its fatha passed it at twice the server's count). Pwr5-CPM, as goods' IN-2.
              inputFormatters: const <TextInputFormatter>[CodePointLimit(ReportQueueApi.noteMax)],
              textAlign: TextAlign.right,
              style: TextStyle(fontSize: 13.r),
              decoration: InputDecoration(
                counter: CodePointCounter(controller: _note, max: ReportQueueApi.noteMax),
                hintText: widget.dismissal ? kReportDismissHint : 'مثال: تم حذف المحتوى المخالف',
                hintStyle: TextStyle(fontSize: 12.r, color: AppTheme.textFaint),
                border: const OutlineInputBorder(),
              ),
            ),
          ],
        ),
        actions: <Widget>[
          TextButton(
            onPressed: () => Navigator.of(context).pop(),
            child: Text('إلغاء', style: TextStyle(fontSize: 13.r, color: Colors.black54)),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(backgroundColor: AppTheme.accent),
            onPressed: () => Navigator.of(context).pop(_note.text.trim()),
            child: Text(widget.dismissal ? kReportDismissYes : 'إغلاق البلاغ', style: TextStyle(fontSize: 13.r, color: Colors.white)),
          ),
        ],
      ),
    );
  }
}
