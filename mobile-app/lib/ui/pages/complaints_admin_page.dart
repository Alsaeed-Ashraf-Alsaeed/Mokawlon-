// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/models/complaint.dart';
import '../../data/web_services/users_firestore/admin_firestore.dart';
import '../../shared.dart';
import '../../styles/app_theme.dart';

/// The moderators' complaints register.
///
/// The web has had this since the register shipped; the app did not, which
/// meant a moderator could only work complaints from a browser. That is a
/// problem beyond convenience: `اللائحة التنظيمية للتسويق والإعلانات العقارية`
/// obliges the platform to record, per complaint, "الإجراءات التي تمت بشأنها
/// ومدة معالجتها", and the published procedure commits to a first response
/// within one business day. An obligation that can only be met at a desk is
/// one that will be missed.
///
/// Two halves, deliberately. The open queue is work measured against a
/// five-business-day commitment, ordered oldest-first so the case waiting
/// longest is the one that survives the page limit. The closed half is the
/// record — and it has to be readable, because the action taken and the
/// processing duration are only final once a case closes, and those are
/// precisely the two things the Authority asked for.
class ComplaintsAdminPage extends StatefulWidget {
  const ComplaintsAdminPage({super.key});

  @override
  State<ComplaintsAdminPage> createState() => _ComplaintsAdminPageState();
}

class _ComplaintsAdminPageState extends State<ComplaintsAdminPage> {
  final AdminFirestore _admin = AdminFirestore();

  List<AdminComplaint> _rows = <AdminComplaint>[];
  bool _showClosed = false;
  bool _loading = true;
  String? _error;

  /// Case numbers mid-write, so one row's buttons disable without freezing
  /// the rest of the queue.
  final Set<String> _busy = <String>{};

  /// The action and note a moderator has picked, per case, before committing.
  final Map<String, ComplaintAction> _actions = <String, ComplaintAction>{};
  final Map<String, TextEditingController> _notes =
      <String, TextEditingController>{};

  /// The refusal, and which case it belongs to. Per case rather than one
  /// banner, so the reason appears beside the buttons that produced it — a
  /// message at the top of a long list is a message nobody reads.
  String? _rowErrorCase;
  String? _rowError;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    for (final TextEditingController c in _notes.values) {
      c.dispose();
    }
    super.dispose();
  }

  TextEditingController _noteFor(AdminComplaint c) => _notes.putIfAbsent(
      c.caseNumber, () => TextEditingController(text: c.resolutionNote));

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final List<AdminComplaint> page = await _admin.fetchComplaints(
        statuses: _showClosed ? closedComplaintStatuses : openComplaintStatuses,
        newestFirst: _showClosed,
      );
      if (!mounted) return;
      setState(() {
        _rows = page;
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = 'تعذر تحميل الشكاوى — تأكد أنك مسجل بحساب مشرف';
      });
    }
  }

  Future<void> _decide(AdminComplaint c, ComplaintStatus status) async {
    final ComplaintAction action = _actions[c.caseNumber] ?? c.lastAction;
    final String note = _noteFor(c).text.trim();

    // The published procedure forbids closing without a recorded reason:
    // "لا تُغلق أي شكوى دون تسجيل سبب الإغلاق والإجراء المتخذ في السجل".
    if ((status == ComplaintStatus.resolved ||
            status == ComplaintStatus.rejected) &&
        note.isEmpty) {
      setState(() {
        _rowErrorCase = c.caseNumber;
        _rowError = 'اكتب سبب الإغلاق في الخانة أعلاه — لا تُغلق شكوى دون '
            'تسجيل النتيجة في السجل.';
      });
      return;
    }
    if (action == ComplaintAction.none) {
      setState(() {
        _rowErrorCase = c.caseNumber;
        _rowError = 'اختر «الإجراء المتخذ» من القائمة أعلاه أولاً. اللائحة '
            'تلزم السجل بتسجيل الإجراء الذي تم بشأن الشكوى، والحالة وحدها '
            'ليست إجراءً.';
      });
      return;
    }
    if (status == ComplaintStatus.awaitingComplainant && note.isEmpty) {
      setState(() {
        _rowErrorCase = c.caseNumber;
        _rowError = 'اكتب ما تطلبه من مقدم الشكوى — يصله النص كما هو.';
      });
      return;
    }

    setState(() {
      _busy.add(c.caseNumber);
      _rowError = null;
      _rowErrorCase = null;
    });

    try {
      await _admin.decideComplaint(
        caseNumber: c.caseNumber,
        status: status,
        action: action,
        note: note,
      );
      if (!mounted) return;
      showDoneToast('تم حفظ القرار', context);
      await _load();
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _rowErrorCase = c.caseNumber;
        _rowError = 'تعذر حفظ القرار — تأكد أنك مسجل الدخول بحساب مشرف.';
      });
    } finally {
      if (mounted) setState(() => _busy.remove(c.caseNumber));
    }
  }

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Scaffold(
        backgroundColor: AppTheme.surface,
        appBar: AppTheme.appBar(context, 'الشكاوى'),
        body: SafeArea(
          top: false,
          child: Column(
            children: <Widget>[
              _tabs(),
              Expanded(child: _body()),
            ],
          ),
        ),
      ),
    );
  }

  Widget _tabs() {
    return Padding(
      padding: EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 8.h),
      child: Row(
        children: <Widget>[
          Expanded(child: _tab('المفتوحة', !_showClosed, false)),
          SizedBox(width: 8.w),
          Expanded(child: _tab('المغلقة', _showClosed, true)),
        ],
      ),
    );
  }

  Widget _tab(String label, bool active, bool closed) {
    return GestureDetector(
      onTap: () {
        if (_showClosed == closed) return;
        setState(() => _showClosed = closed);
        _load();
      },
      child: Container(
        height: 42.h,
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: active ? AppTheme.accent : AppTheme.tint,
          borderRadius: BorderRadius.circular(12.r),
        ),
        child: Text(
          label,
          style: TextStyle(
            fontSize: 13.r,
            fontWeight: FontWeight.bold,
            color: active ? Colors.white : AppTheme.textSecondary,
          ),
        ),
      ),
    );
  }

  Widget _body() {
    if (_loading) {
      return Center(
        child: CircularProgressIndicator(color: AppTheme.accent),
      );
    }
    if (_error != null) {
      return Center(
        child: Padding(
          padding: EdgeInsets.all(24.r),
          child: Text(
            _error!,
            textAlign: TextAlign.center,
            style: AppTheme.caption.copyWith(height: 1.7),
          ),
        ),
      );
    }
    if (_rows.isEmpty) {
      return Center(
        child: Text(
          _showClosed ? 'لم تُغلق أي شكوى بعد' : 'لا توجد شكاوى مفتوحة',
          style: AppTheme.caption,
        ),
      );
    }
    return RefreshIndicator(
      onRefresh: _load,
      color: AppTheme.accent,
      child: ListView.builder(
        padding: EdgeInsets.fromLTRB(16.w, 8.h, 16.w, 24.h),
        itemCount: _rows.length,
        itemBuilder: (BuildContext _, int i) => _card(_rows[i]),
      ),
    );
  }

  Widget _card(AdminComplaint c) {
    final bool busy = _busy.contains(c.caseNumber);
    return Container(
      margin: EdgeInsets.only(bottom: 12.h),
      padding: EdgeInsets.all(14.r),
      decoration: BoxDecoration(
        color: AppTheme.card,
        borderRadius: BorderRadius.circular(14.r),
        border: Border.all(color: AppTheme.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          _headline(c),
          SizedBox(height: 10.h),
          Text(
            c.subject,
            textAlign: TextAlign.right,
            style: AppTheme.body.copyWith(fontWeight: FontWeight.bold),
          ),
          if (c.details.isNotEmpty) ...<Widget>[
            SizedBox(height: 6.h),
            Text(
              c.details,
              textAlign: TextAlign.right,
              style: AppTheme.caption.copyWith(height: 1.7),
            ),
          ],
          SizedBox(height: 10.h),
          _kv('مقدم الشكوى', c.complainantName),
          _kv('جواله', c.complainantPhone, ltr: true),
          if (c.complainantEmail.isNotEmpty)
            _kv('بريده', c.complainantEmail, ltr: true),
          if (c.complainantNationalId.isNotEmpty)
            _kv('الهوية', c.complainantNationalId, ltr: true),
          if (c.againstPhone.isNotEmpty) _kv('ضد', c.againstPhone, ltr: true),
          if (c.reference.isNotEmpty) _kv('مرجع الإعلان', c.reference, ltr: true),
          _kv('المصدر', c.source == 'app' ? 'التطبيق' : 'الموقع'),
          _kv('السجل',
              '${c.stages} مرحلة${c.evidenceCount > 0 ? ' · ${c.evidenceCount} مرفق' : ''}'),

          if (c.isClosed) ...<Widget>[
            SizedBox(height: 10.h),
            _closedRecord(c),
          ] else ...<Widget>[
            SizedBox(height: 12.h),
            _actionPicker(c),
            SizedBox(height: 10.h),
            _noteBox(c),
            if (_rowErrorCase == c.caseNumber && _rowError != null) ...<Widget>[
              SizedBox(height: 8.h),
              Container(
                padding: EdgeInsets.all(10.r),
                decoration: BoxDecoration(
                  color: Colors.red.shade50,
                  borderRadius: BorderRadius.circular(10.r),
                ),
                child: Text(
                  _rowError!,
                  textAlign: TextAlign.right,
                  style: TextStyle(
                      fontSize: 11.r,
                      height: 1.6,
                      color: Colors.red.shade700),
                ),
              ),
            ],
            SizedBox(height: 10.h),
            _buttons(c, busy),
          ],
        ],
      ),
    );
  }

  Widget _headline(AdminComplaint c) {
    final Duration? open = c.openFor;
    return Wrap(
      spacing: 6.w,
      runSpacing: 6.h,
      crossAxisAlignment: WrapCrossAlignment.center,
      children: <Widget>[
        _chip(c.caseNumber, AppTheme.tint, AppTheme.accent, ltr: true),
        Text(c.category.shortLabel, style: AppTheme.caption),
        _chip(c.status.label, Colors.grey.shade100, AppTheme.textSecondary),
        if (c.appealCount > 0)
          _chip('تظلم ×${c.appealCount}', Colors.amber.shade50,
              Colors.brown.shade800),
        if (c.isClosed)
          _chip('مدة المعالجة ${c.processingLabel.isEmpty ? "—" : c.processingLabel}',
              AppTheme.tint, AppTheme.accent)
        else if (c.isPaused)
          _chip('المدة متوقفة — بانتظار مقدم الشكوى', Colors.amber.shade50,
              Colors.brown.shade800)
        else if (open != null)
          _chip('مفتوحة منذ ${open.inDays} يوم',
              c.isOverdue ? Colors.red.shade50 : Colors.transparent,
              c.isOverdue ? Colors.red.shade700 : AppTheme.textFaint),
        Text(
          'قُيدت ${_short(c.createdAt)} · الموعد ${_day(c.dueAt)}',
          style: AppTheme.caption.copyWith(fontSize: 10.r),
        ),
      ],
    );
  }

  Widget _chip(String text, Color bg, Color fg, {bool ltr = false}) {
    final Widget label = Text(
      text,
      style: TextStyle(fontSize: 10.r, fontWeight: FontWeight.bold, color: fg),
    );
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 8.r, vertical: 4.r),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(20.r),
      ),
      child: ltr
          ? Directionality(textDirection: TextDirection.ltr, child: label)
          : label,
    );
  }

  /// A closed case is a record, not a work item: what was decided, when, how
  /// long it took, and who signed it — and no controls, because the decision
  /// is signed and the timeline that recorded it cannot be rewritten.
  Widget _closedRecord(AdminComplaint c) {
    return Container(
      padding: EdgeInsets.all(12.r),
      decoration: BoxDecoration(
        color: AppTheme.tint,
        borderRadius: BorderRadius.circular(10.r),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          _kv('أُغلقت', _short(c.closedAt)),
          _kv('مدة المعالجة',
              c.processingLabel.isEmpty ? '—' : c.processingLabel),
          _kv('الإجراء المتخذ', c.lastAction.label),
          if (c.resolvedBy.isNotEmpty) _kv('بواسطة', c.resolvedBy, ltr: true),
          if (c.resolutionNote.isNotEmpty) ...<Widget>[
            SizedBox(height: 6.h),
            Text(
              c.resolutionNote,
              textAlign: TextAlign.right,
              style: AppTheme.caption
                  .copyWith(height: 1.7, color: AppTheme.textPrimary),
            ),
          ],
        ],
      ),
    );
  }

  Widget _actionPicker(AdminComplaint c) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        Text(
          'الإجراء المتخذ *',
          textAlign: TextAlign.right,
          style: AppTheme.caption.copyWith(fontWeight: FontWeight.bold),
        ),
        SizedBox(height: 6.h),
        Container(
          padding: EdgeInsets.symmetric(horizontal: 10.r),
          decoration: BoxDecoration(
            border: Border.all(color: AppTheme.border),
            borderRadius: BorderRadius.circular(10.r),
          ),
          child: DropdownButtonHideUnderline(
            child: DropdownButton<ComplaintAction>(
              isExpanded: true,
              value: _actions[c.caseNumber] ?? c.lastAction,
              style: AppTheme.body.copyWith(fontSize: 12.r),
              items: ComplaintAction.values
                  .map((ComplaintAction a) => DropdownMenuItem<ComplaintAction>(
                        value: a,
                        child: Text(a.label,
                            textAlign: TextAlign.right,
                            style: TextStyle(fontSize: 12.r)),
                      ))
                  .toList(),
              onChanged: (ComplaintAction? a) {
                if (a == null) return;
                setState(() {
                  _actions[c.caseNumber] = a;
                  _rowError = null;
                });
              },
            ),
          ),
        ),
      ],
    );
  }

  Widget _noteBox(AdminComplaint c) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        Text(
          'ما يُسجَّل في السجل ويصل لمقدم الشكوى',
          textAlign: TextAlign.right,
          style: AppTheme.caption.copyWith(fontWeight: FontWeight.bold),
        ),
        SizedBox(height: 6.h),
        TextField(
          controller: _noteFor(c),
          maxLines: 3,
          maxLength: 1000,
          textAlign: TextAlign.right,
          style: AppTheme.body.copyWith(fontSize: 12.r),
          onChanged: (_) {
            if (_rowError != null) setState(() => _rowError = null);
          },
          decoration: InputDecoration(
            counterText: '',
            hintText: 'يظهر هذا النص لمقدم الشكوى ويصله في رسالة على جواله.',
            hintStyle: AppTheme.caption.copyWith(fontSize: 10.r),
            border: OutlineInputBorder(
              borderRadius: BorderRadius.circular(10.r),
            ),
          ),
        ),
      ],
    );
  }

  Widget _buttons(AdminComplaint c, bool busy) {
    return Wrap(
      spacing: 8.w,
      runSpacing: 8.h,
      children: <Widget>[
        if (c.status != ComplaintStatus.inReview)
          _button('بدء المعالجة', busy, false,
              () => _decide(c, ComplaintStatus.inReview)),
        if (c.status != ComplaintStatus.awaitingComplainant)
          _button('طلب إيضاح', busy, false,
              () => _decide(c, ComplaintStatus.awaitingComplainant)),
        _button('تمت المعالجة', busy, true,
            () => _decide(c, ComplaintStatus.resolved)),
        _button('إغلاق دون إجراء', busy, false,
            () => _decide(c, ComplaintStatus.rejected)),
      ],
    );
  }

  Widget _button(String label, bool busy, bool primary, VoidCallback onTap) {
    return SizedBox(
      height: 38.h,
      child: primary
          ? ElevatedButton(
              style: ElevatedButton.styleFrom(
                backgroundColor: AppTheme.accent,
                elevation: 0,
                shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(10.r)),
              ),
              onPressed: busy ? null : onTap,
              child: Text(label,
                  style: TextStyle(fontSize: 12.r, color: Colors.white)),
            )
          : OutlinedButton(
              style: OutlinedButton.styleFrom(
                side: BorderSide(color: AppTheme.accent),
                shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(10.r)),
              ),
              onPressed: busy ? null : onTap,
              child: Text(label,
                  style: TextStyle(fontSize: 12.r, color: AppTheme.accent)),
            ),
    );
  }

  Widget _kv(String label, String value, {bool ltr = false}) {
    return Padding(
      padding: EdgeInsets.only(bottom: 3.h),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Text(label, style: AppTheme.caption.copyWith(fontSize: 10.r)),
          SizedBox(width: 8.w),
          Expanded(
            child: ltr
                ? Directionality(
                    textDirection: TextDirection.ltr,
                    child: Text(
                      value,
                      textAlign: TextAlign.left,
                      style: AppTheme.caption.copyWith(
                        fontSize: 10.r,
                        color: AppTheme.textPrimary,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                  )
                : Text(
                    value,
                    textAlign: TextAlign.left,
                    style: AppTheme.caption.copyWith(
                      fontSize: 10.r,
                      color: AppTheme.textPrimary,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
          ),
        ],
      ),
    );
  }

  String _short(String stamp) =>
      stamp.length >= 16 ? stamp.substring(0, 16) : stamp;

  String _day(String stamp) =>
      stamp.length >= 10 ? stamp.substring(0, 10) : stamp;
}
