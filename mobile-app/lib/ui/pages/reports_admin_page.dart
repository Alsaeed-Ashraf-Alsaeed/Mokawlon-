// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/models/company_model.dart';
import '../../data/models/content_report_model.dart';
import '../../data/web_services/users_firestore/admin_firestore.dart';
import '../../logic/users_cubit/user_cubit.dart';
import '../../shared.dart';
import '../../styles/app_theme.dart';
import '../widgets/notifications/arabic_relative_time.dart';
import 'each_worker_page.dart';

/// The moderators' queue of content reports — the other half of the Guideline
/// 1.2 commitment.
///
/// Filing a report has existed since build 20; *acting* on one meant opening
/// the Firebase console and reading raw documents, which is why the promised
/// 24-hour handling depended on somebody remembering to look. This screen
/// makes the queue visible where the moderators already are, and records what
/// was decided so a second moderator does not re-work a closed report.
///
/// What it deliberately does not do: delete content from here. Every reported
/// surface already carries the moderator's delete control in place, where the
/// content can be seen in context — this screen navigates there rather than
/// duplicating destructive actions against a summary.
class ReportsAdminPage extends StatefulWidget {
  const ReportsAdminPage({super.key});

  @override
  State<ReportsAdminPage> createState() => _ReportsAdminPageState();
}

class _ReportsAdminPageState extends State<ReportsAdminPage> {
  final AdminFirestore _admin = AdminFirestore();

  List<ContentReport> _reports = <ContentReport>[];
  ReportStatus? _filter = ReportStatus.pending;
  bool _loading = true;
  bool _loadingMore = false;
  bool _exhausted = false;
  String? _error;

  /// Report ids mid-write, so one row's buttons disable without freezing the
  /// rest of the queue.
  final Set<String> _busyIds = <String>{};

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final List<ContentReport> page =
          await _admin.fetchReports(status: _filter);
      if (!mounted) return;
      setState(() {
        _reports = page;
        _exhausted = page.length < AdminFirestore.pageSize;
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = 'تعذر تحميل البلاغات — تأكد أنك مسجل بحساب مشرف';
      });
    }
  }

  Future<void> _loadMore() async {
    if (_loadingMore || _exhausted || _admin.reportCursor == null) return;
    setState(() => _loadingMore = true);
    try {
      final List<ContentReport> page = await _admin.fetchReports(
        status: _filter,
        startAfter: _admin.reportCursor,
      );
      if (!mounted) return;
      setState(() {
        _reports = <ContentReport>[..._reports, ...page];
        _exhausted = page.length < AdminFirestore.pageSize;
        _loadingMore = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() => _loadingMore = false);
    }
  }

  Future<void> _close(ContentReport report, ReportStatus verdict) async {
    // A dismissal needs no explanation; a resolution is worth one line so the
    // second moderator knows what was actually done.
    String note = '';
    if (verdict == ReportStatus.resolved) {
      final String? entered = await _askForNote();
      if (entered == null || !mounted) return;
      note = entered;
    }

    setState(() => _busyIds.add(report.id));
    try {
      await _admin.resolveReport(
        reportId: report.id,
        status: verdict,
        note: note,
      );
    } catch (_) {
      if (!mounted) return;
      setState(() => _busyIds.remove(report.id));
      showAlertToast('تعذر حفظ القرار، حاول مرة أخرى', context);
      return;
    }

    if (!mounted) return;
    setState(() {
      _busyIds.remove(report.id);
      // A closed report leaves the pending queue in place rather than on the
      // next refresh, so working through a backlog reads as progress.
      if (_filter == ReportStatus.pending) {
        _reports = <ContentReport>[
          for (final ContentReport r in _reports)
            if (r.id != report.id) r,
        ];
      }
    });
    showDoneToast(
      verdict == ReportStatus.resolved ? 'تم إغلاق البلاغ' : 'تم صرف البلاغ',
      context,
    );
  }

  Future<String?> _askForNote() {
    final TextEditingController controller = TextEditingController();
    // Disposed when the dialog closes, whichever way — see
    // `verification_admin_page.dart`.
    return _showNoteDialog(controller).whenComplete(controller.dispose);
  }

  Future<String?> _showNoteDialog(TextEditingController controller) {
    return showDialog<String>(
      context: context,
      builder: (BuildContext ctx) => Directionality(
        textDirection: TextDirection.rtl,
        child: AlertDialog(
          backgroundColor: Colors.white,
          title: Text('ما الذي تم عمله؟',
              style: TextStyle(
                  fontSize: 15.r,
                  fontWeight: FontWeight.bold,
                  color: AppTheme.accent)),
          content: TextField(
            controller: controller,
            autofocus: true,
            maxLines: 3,
            maxLength: 300,
            textAlign: TextAlign.right,
            style: TextStyle(fontSize: 13.r),
            decoration: InputDecoration(
              hintText: 'مثال: تم حذف المحتوى المخالف',
              hintStyle: TextStyle(fontSize: 12.r, color: AppTheme.textFaint),
              border: const OutlineInputBorder(),
            ),
          ),
          actions: <Widget>[
            TextButton(
              onPressed: () => Navigator.of(ctx).pop(),
              child: Text('إلغاء',
                  style: TextStyle(fontSize: 13.r, color: Colors.black54)),
            ),
            ElevatedButton(
              style: ElevatedButton.styleFrom(backgroundColor: AppTheme.accent),
              onPressed: () => Navigator.of(ctx).pop(controller.text.trim()),
              child: Text('إغلاق البلاغ',
                  style: TextStyle(fontSize: 13.r, color: Colors.white)),
            ),
          ],
        ),
      ),
    );
  }

  /// Opens the reported account, where the in-place moderation controls are.
  Future<void> _openReportedAccount(ContentReport report) async {
    if (report.reportedPhone.isEmpty) return;
    final UsersCubit users = context.read<UsersCubit>();
    try {
      final UserModel reported =
          await users.getEachWorkerDataFromCubit(report.reportedPhone);
      if (!mounted) return;
      await Navigator.of(context).push(
        MaterialPageRoute<void>(
          builder: (_) => BlocProvider<UsersCubit>.value(
            value: users,
            child: EachWorkerPage(worker: reported),
          ),
        ),
      );
    } catch (_) {
      if (!mounted) return;
      showAlertToast('لم يعد هذا الحساب موجودًا', context);
    }
  }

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
    final List<ReportStatus?> filters = <ReportStatus?>[
      ReportStatus.pending,
      ReportStatus.resolved,
      ReportStatus.dismissed,
      null,
    ];
    return SizedBox(
      height: 52.h,
      child: ListView(
        scrollDirection: Axis.horizontal,
        reverse: true,
        padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 8.h),
        children: <Widget>[
          for (final ReportStatus? filter in filters)
            Padding(
              padding: EdgeInsets.only(left: 8.w),
              child: ChoiceChip(
                label: Text(
                  filter?.label ?? 'الكل',
                  style: TextStyle(
                    fontSize: 12.r,
                    fontWeight: FontWeight.bold,
                    color: filter == _filter
                        ? Colors.white
                        : AppTheme.textSecondary,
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
              Text(_error!,
                  textAlign: TextAlign.center,
                  style:
                      TextStyle(fontSize: 13.r, color: AppTheme.textSecondary)),
              SizedBox(height: 10.h),
              TextButton(onPressed: _load, child: const Text('إعادة المحاولة')),
            ],
          ),
        ),
      );
    }
    if (_reports.isEmpty) {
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
              _filter == ReportStatus.pending
                  ? 'لا توجد بلاغات بانتظار المراجعة'
                  : 'لا توجد بلاغات هنا',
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
            if (_exhausted) return SizedBox(height: 12.h);
            return Padding(
              padding: EdgeInsets.symmetric(vertical: 12.h),
              child: Center(
                child: _loadingMore
                    ? const CircularProgressIndicator()
                    : TextButton(
                        onPressed: _loadMore,
                        child: const Text('تحميل المزيد'),
                      ),
              ),
            );
          }
          return _reportCard(_reports[index]);
        },
      ),
    );
  }

  Widget _reportCard(ContentReport report) {
    final bool busy = _busyIds.contains(report.id);
    final ReportStatus status = report.triageStatus;

    return Container(
      margin: EdgeInsets.only(bottom: 10.h),
      padding: EdgeInsets.all(14.r),
      decoration: AppTheme.cardDecoration,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Row(
            children: <Widget>[
              AppChip(
                label: report.kind.label,
                icon: Icons.flag_outlined,
                color: AppTheme.accent,
                background: AppTheme.tint,
              ),
              SizedBox(width: 6.w),
              if (status != ReportStatus.pending)
                AppChip(
                  label: status.label,
                  color: status == ReportStatus.resolved
                      ? const Color(0xFF2F8F5B)
                      : Colors.blueGrey,
                  background: Colors.grey.shade100,
                ),
              const Spacer(),
              Text(
                arabicRelativeTime(report.createdAt),
                style: TextStyle(fontSize: 11.r, color: AppTheme.textFaint),
              ),
            ],
          ),
          SizedBox(height: 10.h),
          Text(
            report.reason.label,
            textAlign: TextAlign.right,
            style: TextStyle(
                fontSize: 13.5.r,
                fontWeight: FontWeight.bold,
                color: AppTheme.textPrimary),
          ),
          if (report.details.trim().isNotEmpty) ...<Widget>[
            SizedBox(height: 4.h),
            Text(
              report.details,
              textAlign: TextAlign.right,
              style: TextStyle(
                  fontSize: 12.r, height: 1.5, color: AppTheme.textSecondary),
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
                style: TextStyle(
                    fontSize: 12.r, height: 1.5, color: AppTheme.textPrimary),
              ),
            ),
          ],
          SizedBox(height: 8.h),
          Text(
            'المُبلَّغ عنه: ${report.reportedPhone}'
            '${report.reporterPhone.isNotEmpty ? '  ·  المُبلِّغ: ${report.reporterPhone}' : ''}',
            textAlign: TextAlign.right,
            style: TextStyle(fontSize: 11.r, color: AppTheme.textFaint),
          ),
          if (status != ReportStatus.pending &&
              report.resolutionNote.trim().isNotEmpty) ...<Widget>[
            SizedBox(height: 4.h),
            Text(
              'القرار: ${report.resolutionNote}',
              textAlign: TextAlign.right,
              style: TextStyle(fontSize: 11.r, color: AppTheme.textFaint),
            ),
          ],
          SizedBox(height: 10.h),
          Row(
            children: <Widget>[
              OutlinedButton.icon(
                onPressed: busy ? null : () => _openReportedAccount(report),
                icon: Icon(Icons.person_search_outlined,
                    size: 15.r, color: AppTheme.accent),
                label: Text('عرض الحساب',
                    style:
                        TextStyle(fontSize: 12.r, color: AppTheme.accent)),
              ),
              const Spacer(),
              if (status == ReportStatus.pending) ...<Widget>[
                OutlinedButton(
                  onPressed:
                      busy ? null : () => _close(report, ReportStatus.dismissed),
                  child: Text('صرف النظر',
                      style: TextStyle(
                          fontSize: 12.r, color: AppTheme.textSecondary)),
                ),
                SizedBox(width: 8.w),
                ElevatedButton(
                  style:
                      ElevatedButton.styleFrom(backgroundColor: AppTheme.accent),
                  onPressed:
                      busy ? null : () => _close(report, ReportStatus.resolved),
                  child: Text('تمت المعالجة',
                      style: TextStyle(fontSize: 12.r, color: Colors.white)),
                ),
              ],
            ],
          ),
        ],
      ),
    );
  }
}
