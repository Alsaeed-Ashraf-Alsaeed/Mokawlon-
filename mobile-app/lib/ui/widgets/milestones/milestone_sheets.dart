// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE MILESTONES' SHEETS (design D; F1, the phone's pick, 18 Nov 2026): the add and edit sheet — a title, details, two days and an
// amount — and the reason a «no» carries. Each sends through the call it is given, so a refusal is said where it belongs (under its
// input, or at the foot of the sheet) and the sheet stays open with what was typed; each answers the page the send answered, or
// null when it was closed without sending. Every bound is the door's, counted as the door counts it: in CODE POINTS (0481).
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/api/milestones_api.dart';
import '../../../data/arabic_text.dart' show toLatinDigits;
import '../../../data/models/project_milestones.dart';
import '../../../data/riyadh_time.dart' show riyadhDate;
import '../../../data/text_cut.dart';
import '../../../styles/app_theme.dart';
import '../notifications/arabic_relative_time.dart' show arabicMonth;
import '../project_plan/plan_widgets.dart' show formatRiyals;
import '../reviews/review_words_limit.dart' show CodePointLimit;

/// A request still open when the hire ended ([AskState.ended]): nobody answered it, and nobody can now — on its card in the
/// chat and under its milestone on the page.
const String kAskEndedLine = 'انتهى المشروع قبل الرد';

const Color kMilestoneRed = Color(0xFFC62828);

/// What waits on the reader: the page's chips and the chat's cards.
const Color kMilestoneAmberInk = Color(0xFF9A5B00);
const Color kMilestoneAmberGround = Color(0xFFFFF3D6);

/// «10 – 20 ديسمبر», «28 ديسمبر – 5 يناير», with the year where it is not [thisYear] (or the two days' years differ).
String milestoneRange(DateTime from, DateTime to, {required int thisYear}) {
  String dm(DateTime d) => '${d.day} ${arabicMonth(d.month)}';
  final bool sameYear = from.year == to.year;
  final bool plain = sameYear && from.year == thisYear;
  if (from == to) return plain ? dm(from) : '${dm(from)} ${from.year}';
  if (sameYear && from.month == to.month) return plain ? '${from.day} – ${dm(to)}' : '${from.day} – ${dm(to)} ${to.year}';
  if (plain) return '${dm(from)} – ${dm(to)}';
  if (sameYear) return '${dm(from)} – ${dm(to)} ${to.year}';
  return '${dm(from)} ${from.year} – ${dm(to)} ${to.year}';
}

/// What a change asks, field by field, against what the milestone says now: only what it changes (the page's open ask and the
/// chat's card say the same lines).
List<String> milestoneChangeLines(MilestoneValues to, MilestoneValues was, {required int thisYear}) {
  String range(MilestoneValues v) => milestoneRange(v.startsOn, v.endsOn, thisYear: thisYear);
  return <String>[
    if (to.title != was.title) 'العنوان: «${to.title}» بدلًا من «${was.title}»',
    if (!to.sameDays(was)) 'التاريخ: ${range(to)} بدلًا من ${range(was)}',
    if ((to.amount * 100).round() != (was.amount * 100).round())
      'المبلغ: ${formatRiyals(to.amount)} بدلًا من ${formatRiyals(was.amount)}',
    if (to.details != was.details) to.details.isEmpty ? 'التفاصيل: تُحذف' : 'التفاصيل: ${to.details}',
  ];
}

/// The one milestone not done, by name and never a count (the owner, 18 Nov 2026), in the words both warnings use: the asker's
/// ([closeAskWarning]) and, since C-a (the owner, 19 Nov 2026: «warn the confirmer of an unfinished milestone too»), the
/// confirmer's ([closeAnswerWarning]). Null when every milestone is done, or there are none.
String? unfinishedMilestoneLine(ProjectMilestones page) {
  final ProjectMilestone? open = page.atHand;
  if (open == null) return null;
  return page.severalUnfinished ? 'ما زالت مراحل لم تكتمل، منها «${open.title}».' : 'ما زالت مرحلة «${open.title}» لم تكتمل.';
}

/// The confirmer's warning (C-a): final, then the milestone not done, as it stands on [page].
String closeAnswerWarning(ProjectMilestones page) {
  const String sure = 'إغلاق المشروع نهائي ولا يمكن التراجع عنه.';
  final String? open = unfinishedMilestoneLine(page);
  return open == null ? sure : '$sure $open';
}

/// The second question before a close is accepted, on the page and in the chat: true to close. [page] is the hire's page as read
/// just now, so the milestone it names is the one not done now.
Future<bool> confirmCloseAnswer(BuildContext context, {required ProjectMilestones page}) => confirmMilestoneStep(
      context,
      title: 'تأكيد الإغلاق',
      body: closeAnswerWarning(page),
      yes: 'إغلاق المشروع',
      danger: true,
    );

/// What the add and edit sheet is for: a new milestone, my own proposal revised in place, or a change asked of an agreed one.
enum MilestoneSheetMode { add, revise, change }

/// Opens the add or edit sheet over [context]. [initial] fills it (an edit); [send] is the step; answers its page, or null.
Future<ProjectMilestones?> showMilestoneSheet(
  BuildContext context, {
  required MilestoneSheetMode mode,
  required String otherName,
  MilestoneValues? initial,
  required Future<ProjectMilestones> Function(MilestoneValues values) send,
  DateTime Function()? clock,
}) =>
    showModalBottomSheet<ProjectMilestones>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: Colors.white,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20.r))),
      builder: (_) => MilestoneSheet(mode: mode, otherName: otherName, initial: initial, send: send, clock: clock),
    );

class MilestoneSheet extends StatefulWidget {
  const MilestoneSheet({
    super.key,
    required this.mode,
    required this.otherName,
    this.initial,
    required this.send,
    this.clock,
  });

  final MilestoneSheetMode mode;
  final String otherName;
  final MilestoneValues? initial;
  final Future<ProjectMilestones> Function(MilestoneValues values) send;
  final DateTime Function()? clock;

  @override
  State<MilestoneSheet> createState() => _MilestoneSheetState();
}

/// The amount as typed: Western or Arabic digits, one decimal point, at most two places after it.
class MilestoneAmountFormatter extends TextInputFormatter {
  const MilestoneAmountFormatter();

  static final RegExp _shape = RegExp(r'^\d{0,9}([.]\d{0,2})?$');

  @override
  TextEditingValue formatEditUpdate(TextEditingValue oldValue, TextEditingValue newValue) {
    final String text = toLatinDigits(newValue.text).replaceAll('٫', '.').replaceAll(RegExp('[,٬\\s]'), '');
    if (!_shape.hasMatch(text)) return oldValue;
    if (text == newValue.text) return newValue;
    final int at = math.min(text.length, newValue.selection.extentOffset < 0 ? text.length : newValue.selection.extentOffset);
    return TextEditingValue(text: text, selection: TextSelection.collapsed(offset: at));
  }
}

/// The amount [text] says, in riyals; null for none.
num? milestoneAmountOf(String text) {
  final String t = toLatinDigits(text).replaceAll('٫', '.').replaceAll(RegExp('[,٬\\s]'), '');
  if (t.isEmpty) return null;
  final num? n = num.tryParse(t);
  return n != null && n.isFinite ? n : null;
}

String _amountText(num amount) {
  if (amount == amount.roundToDouble()) return amount.round().toString();
  return amount.toStringAsFixed(2).replaceFirst(RegExp(r'0$'), '');
}

class _MilestoneSheetState extends State<MilestoneSheet> {
  late final TextEditingController _title = TextEditingController(text: widget.initial?.title ?? '');
  late final TextEditingController _details = TextEditingController(text: widget.initial?.details ?? '');
  late final TextEditingController _amount =
      TextEditingController(text: widget.initial == null ? '' : _amountText(widget.initial!.amount));
  late DateTime? _starts = widget.initial?.startsOn;
  late DateTime? _ends = widget.initial?.endsOn;

  /// Each input's refusal, by the sheet's own name for it: 'title', 'details', 'dates', 'amount'.
  Map<String, String> _errors = const <String, String>{};

  /// A refusal about no one input, said at the foot.
  String? _failure;
  bool _sending = false;

  /// Riyadh's today, the day the chat's milestone doors count from (the offer plan, §14.10).
  DateTime get _today => riyadhDate((widget.clock ?? DateTime.now)());

  @override
  void dispose() {
    _title.dispose();
    _details.dispose();
    _amount.dispose();
    super.dispose();
  }

  String get _heading => switch (widget.mode) {
        MilestoneSheetMode.add => 'مرحلة جديدة',
        MilestoneSheetMode.revise => 'تعديل المرحلة المقترحة',
        MilestoneSheetMode.change => 'تعديل المرحلة',
      };

  String get _note => switch (widget.mode) {
        MilestoneSheetMode.add => 'لا تُسجّل المرحلة إلا بموافقة ${widget.otherName}.',
        MilestoneSheetMode.revise => 'تبقى المرحلة بانتظار موافقة ${widget.otherName}.',
        MilestoneSheetMode.change => 'يبقى الحالي ساريًا حتى موافقة ${widget.otherName} على التعديل.',
      };

  String get _sendLabel => switch (widget.mode) {
        MilestoneSheetMode.add => 'إرسال الطلب',
        MilestoneSheetMode.revise => 'حفظ التعديل',
        MilestoneSheetMode.change => 'إرسال طلب التعديل',
      };

  /// The values as typed, or null with each input's refusal set: the door's own checks, in the door's units.
  MilestoneValues? _check() {
    final Map<String, String> errors = <String, String>{};
    final String title = _title.text.trim().replaceAll(RegExp(r'\s+'), ' ');
    if (title.isEmpty || codePointCount(title) > kMilestoneTitleMax) errors['title'] = kMilestoneFieldMessages['bad_title']!;
    final String details = _details.text.trim();
    if (codePointCount(details) > kMilestoneDetailsMax) errors['details'] = kMilestoneFieldMessages['bad_details']!;
    final DateTime? starts = _starts, ends = _ends;
    if (starts == null || ends == null) {
      errors['dates'] = 'اختر تاريخ البداية وتاريخ النهاية';
    } else if (ends.isBefore(starts)) {
      errors['dates'] = kMilestoneFieldMessages['dates_reversed']!;
    } else if (starts.isBefore(_today.subtract(const Duration(days: kMilestoneDaysAway - 10))) ||
        ends.isAfter(_today.add(const Duration(days: kMilestoneDaysAway - 10)))) {
      errors['dates'] = kMilestoneFieldMessages['bad_dates']!;
    }
    final num? amount = milestoneAmountOf(_amount.text);
    if (amount == null || amount < 0 || amount > kMilestoneAmountMax) errors['amount'] = kMilestoneFieldMessages['bad_amount']!;
    setState(() {
      _errors = errors;
      _failure = null;
    });
    if (errors.isNotEmpty) return null;
    return MilestoneValues(title: title, details: details, startsOn: starts!, endsOn: ends!, amount: amount!);
  }

  bool _unchanged(MilestoneValues v) {
    final MilestoneValues? was = widget.initial;
    return was != null &&
        was.title == v.title &&
        was.details == v.details &&
        was.sameDays(v) &&
        (was.amount * 100).round() == (v.amount * 100).round();
  }

  Future<void> _send() async {
    if (_sending) return;
    final MilestoneValues? values = _check();
    if (values == null) return;
    if (_unchanged(values)) {
      setState(() => _failure = kMilestoneReasonMessages['unchanged']);
      return;
    }
    setState(() => _sending = true);
    try {
      final ProjectMilestones page = await widget.send(values);
      if (mounted) Navigator.of(context).pop(page);
    } catch (error) {
      if (!mounted) return;
      final String? field = milestoneFieldOf(error);
      final String said = milestoneFailureText(error);
      setState(() {
        _sending = false;
        if (field != null) {
          _errors = <String, String>{_inputOf(field): said};
        } else {
          _failure = said;
        }
      });
    }
  }

  /// The server's field ('title', 'details', 'dates', 'endsOn', 'amount') as the sheet's input.
  static String _inputOf(String field) => switch (field) { 'endsOn' || 'dates' => 'dates', _ => field };

  Future<void> _pick({required bool start}) async {
    final DateTime today = _today;
    final DateTime first = today.subtract(const Duration(days: kMilestoneDaysAway - 10));
    final DateTime last = today.add(const Duration(days: kMilestoneDaysAway - 10));
    DateTime initial = (start ? _starts : _ends) ?? (start ? null : _starts) ?? today;
    if (initial.isBefore(first)) initial = first;
    if (initial.isAfter(last)) initial = last;
    // A day is not more typing: closing the picker hands the focus back to the field that held it, and that field's keyboard
    // rose again over the sheet (seen on the device in the offer sheet, 22 Nov 2026; the same picker here).
    FocusManager.instance.primaryFocus?.unfocus();
    final DateTime? day = await showDatePicker(
      context: context,
      initialDate: initial,
      firstDate: first,
      lastDate: last,
      helpText: start ? 'تاريخ البداية' : 'تاريخ النهاية',
      cancelText: 'إلغاء',
      confirmText: 'تم',
    );
    if (day == null || !mounted) return;
    setState(() {
      if (start) {
        _starts = DateTime(day.year, day.month, day.day);
      } else {
        _ends = DateTime(day.year, day.month, day.day);
      }
      _errors = Map<String, String>.of(_errors)..remove('dates');
    });
  }

  @override
  Widget build(BuildContext context) {
    final TextStyle label = TextStyle(fontSize: 12.5.r, fontWeight: FontWeight.w600, color: AppTheme.textPrimary);
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: SingleChildScrollView(
        padding: EdgeInsets.fromLTRB(16.w, 14.h, 16.w, 16.h),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            Text(_heading,
                key: const ValueKey<String>('milestoneSheetHeading'),
                style: TextStyle(fontSize: 16.r, fontWeight: FontWeight.bold, color: AppTheme.textPrimary)),
            SizedBox(height: 4.h),
            Text(_note, style: TextStyle(fontSize: 12.r, color: AppTheme.textSecondary)),
            SizedBox(height: 14.h),
            Text('عنوان المرحلة', style: label),
            SizedBox(height: 6.h),
            TextField(
              key: const ValueKey<String>('milestoneTitle'),
              controller: _title,
              inputFormatters: const <TextInputFormatter>[CodePointLimit(kMilestoneTitleMax)],
              textInputAction: TextInputAction.next,
              decoration: _decoration('مثال: التبليط', _errors['title']),
            ),
            SizedBox(height: 12.h),
            Text('التفاصيل (اختياري)', style: label),
            SizedBox(height: 6.h),
            TextField(
              key: const ValueKey<String>('milestoneDetails'),
              controller: _details,
              inputFormatters: const <TextInputFormatter>[CodePointLimit(kMilestoneDetailsMax)],
              minLines: 2,
              maxLines: 5,
              decoration: _decoration('ما يشمله العمل في هذه المرحلة', _errors['details']),
            ),
            SizedBox(height: 12.h),
            Row(
              children: <Widget>[
                Expanded(child: _dayButton(start: true)),
                SizedBox(width: 10.w),
                Expanded(child: _dayButton(start: false)),
              ],
            ),
            if (_errors['dates'] != null) ...<Widget>[
              SizedBox(height: 6.h),
              Text(_errors['dates']!,
                  key: const ValueKey<String>('milestoneDatesError'),
                  style: TextStyle(fontSize: 12.r, color: kMilestoneRed)),
            ],
            SizedBox(height: 12.h),
            Text('المبلغ (ريال)', style: label),
            SizedBox(height: 6.h),
            TextField(
              key: const ValueKey<String>('milestoneAmount'),
              controller: _amount,
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              inputFormatters: const <TextInputFormatter>[MilestoneAmountFormatter()],
              textDirection: TextDirection.ltr,
              decoration: _decoration('0', _errors['amount']),
            ),
            if (_failure != null) ...<Widget>[
              SizedBox(height: 10.h),
              Text(_failure!,
                  key: const ValueKey<String>('milestoneSheetFailure'),
                  style: TextStyle(fontSize: 12.5.r, color: kMilestoneRed, fontWeight: FontWeight.w600)),
            ],
            SizedBox(height: 16.h),
            FilledButton(
              key: const ValueKey<String>('milestoneSheetSend'),
              onPressed: _sending ? null : _send,
              style: FilledButton.styleFrom(
                backgroundColor: AppTheme.accent,
                padding: EdgeInsets.symmetric(vertical: 12.h),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12.r)),
              ),
              child: _sending
                  ? SizedBox(width: 18.r, height: 18.r, child: const CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                  : Text(_sendLabel, style: TextStyle(fontSize: 14.r, fontWeight: FontWeight.bold)),
            ),
          ],
        ),
      ),
    );
  }

  Widget _dayButton({required bool start}) {
    final DateTime? day = start ? _starts : _ends;
    final String words = day == null ? 'اختر اليوم' : '${day.day} ${arabicMonth(day.month)} ${day.year}';
    return OutlinedButton(
      key: ValueKey<String>(start ? 'milestoneStarts' : 'milestoneEnds'),
      onPressed: _sending ? null : () => _pick(start: start),
      style: OutlinedButton.styleFrom(
        padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 10.h),
        side: BorderSide(color: _errors['dates'] != null ? kMilestoneRed : AppTheme.border),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10.r)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Text(start ? 'من' : 'إلى', style: TextStyle(fontSize: 11.r, color: AppTheme.textSecondary)),
          SizedBox(height: 2.h),
          Text(words,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(fontSize: 13.r, fontWeight: FontWeight.w600, color: AppTheme.textPrimary)),
        ],
      ),
    );
  }

  InputDecoration _decoration(String hint, String? error) => InputDecoration(
        hintText: hint,
        errorText: error,
        errorMaxLines: 3,
        isDense: true,
        border: OutlineInputBorder(borderRadius: BorderRadius.circular(10.r)),
      );
}

/// Opens the sheet a «no» is sent from: [heading] names what is refused; the reason (1 to 280 code points) goes with it.
Future<ProjectMilestones?> showMilestoneReasonSheet(
  BuildContext context, {
  required String heading,
  required String otherName,
  required Future<ProjectMilestones> Function(String reason) send,
}) =>
    showModalBottomSheet<ProjectMilestones>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: Colors.white,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20.r))),
      builder: (_) => MilestoneReasonSheet(heading: heading, otherName: otherName, send: send),
    );

class MilestoneReasonSheet extends StatefulWidget {
  const MilestoneReasonSheet({super.key, required this.heading, required this.otherName, required this.send});

  final String heading;
  final String otherName;
  final Future<ProjectMilestones> Function(String reason) send;

  @override
  State<MilestoneReasonSheet> createState() => _MilestoneReasonSheetState();
}

class _MilestoneReasonSheetState extends State<MilestoneReasonSheet> {
  final TextEditingController _reason = TextEditingController();
  String? _error;
  bool _sending = false;

  @override
  void dispose() {
    _reason.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    if (_sending) return;
    final String reason = _reason.text.trim();
    if (reason.isEmpty) {
      setState(() => _error = kMilestoneFieldMessages['reason_required']);
      return;
    }
    if (codePointCount(reason) > kMilestoneReasonMax) {
      setState(() => _error = kMilestoneFieldMessages['reason_too_long']);
      return;
    }
    setState(() {
      _sending = true;
      _error = null;
    });
    try {
      final ProjectMilestones page = await widget.send(reason);
      if (mounted) Navigator.of(context).pop(page);
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _sending = false;
        _error = milestoneFailureText(error);
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: SingleChildScrollView(
        padding: EdgeInsets.fromLTRB(16.w, 14.h, 16.w, 16.h),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            Text(widget.heading,
                key: const ValueKey<String>('milestoneReasonHeading'),
                style: TextStyle(fontSize: 16.r, fontWeight: FontWeight.bold, color: AppTheme.textPrimary)),
            SizedBox(height: 4.h),
            Text('يصل السبب إلى ${widget.otherName} مع الرفض.', style: TextStyle(fontSize: 12.r, color: AppTheme.textSecondary)),
            SizedBox(height: 12.h),
            TextField(
              key: const ValueKey<String>('milestoneReason'),
              controller: _reason,
              autofocus: true,
              minLines: 3,
              maxLines: 6,
              inputFormatters: const <TextInputFormatter>[CodePointLimit(kMilestoneReasonMax)],
              decoration: InputDecoration(
                hintText: 'اكتب السبب',
                errorText: _error,
                errorMaxLines: 3,
                isDense: true,
                border: OutlineInputBorder(borderRadius: BorderRadius.circular(10.r)),
              ),
            ),
            SizedBox(height: 14.h),
            FilledButton(
              key: const ValueKey<String>('milestoneReasonSend'),
              onPressed: _sending ? null : _send,
              style: FilledButton.styleFrom(
                backgroundColor: kMilestoneRed,
                padding: EdgeInsets.symmetric(vertical: 12.h),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12.r)),
              ),
              child: _sending
                  ? SizedBox(width: 18.r, height: 18.r, child: const CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                  : Text('إرسال الرفض', style: TextStyle(fontSize: 14.r, fontWeight: FontWeight.bold)),
            ),
          ],
        ),
      ),
    );
  }
}

/// A yes-or-back dialog before a step that asks something of the other side; true for yes.
Future<bool> confirmMilestoneStep(
  BuildContext context, {
  required String title,
  required String body,
  required String yes,
  bool danger = false,
}) async {
  final bool? answer = await showDialog<bool>(
    context: context,
    builder: (BuildContext context) => AlertDialog(
      title: Text(title, style: TextStyle(fontSize: 16.r, fontWeight: FontWeight.bold)),
      content: Text(body, style: TextStyle(fontSize: 13.5.r, height: 1.5)),
      actions: <Widget>[
        TextButton(
          key: const ValueKey<String>('milestoneConfirmNo'),
          onPressed: () => Navigator.of(context).pop(false),
          child: const Text('تراجع'),
        ),
        FilledButton(
          key: const ValueKey<String>('milestoneConfirmYes'),
          onPressed: () => Navigator.of(context).pop(true),
          style: FilledButton.styleFrom(backgroundColor: danger ? kMilestoneRed : AppTheme.accent),
          child: Text(yes),
        ),
      ],
    ),
  );
  return answer == true;
}
