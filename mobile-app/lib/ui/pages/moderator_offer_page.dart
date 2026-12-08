// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/api/api_client.dart';
import '../../data/api/api_messages.dart';
import '../../data/api/report_queue_api.dart';
import '../../data/mod_cancel_words.dart' show kModCancelModeratorLine;
import '../../data/models/moderator_offer.dart';
import '../../data/models/schedule_round_model.dart';
import '../../data/models/service_application_model.dart';
import '../../styles/app_theme.dart';
import '../widgets/quotes/price_talk_sheets.dart' show priceLabelOf;
import '../widgets/quotes/quote_terms.dart' show quotePeriodLabel, riyadhToday;
import '../widgets/quotes/schedule_talk.dart' show scheduleShiftLabel;
import '../widgets/quotes/step_comment.dart' show isolatedPersonName;
import '../widgets/notifications/arabic_relative_time.dart' show arabicDayOf;
import '../widgets/reads_again_when_shown.dart';

/// «مسار العرض», for a moderator (offrw B2, push 4a; plan §13.1 B4 item 10 and B2+B5 item 15, case 4.1): everything one offer's
/// parties did, in order, and everything its contractor wrote, opened from the report card of an offer. READ ONLY: offers have no
/// takedown (`report_targets` 'offer' hides nothing, 0120), so a moderator acts on the account from the card, and this page has no
/// button at all.
///
/// It is not the parties' path (`offerPathItems`): that speaks TO a party («عدّلتَ رسالة عرضك»), and a moderator is neither. This
/// draws the same facts about a third person, plus what the parties are never shown: the steps a change and a change back left
/// empty (hidden from both of them), what each field was before, and every message ever written (`messages`, 0513).
///
/// Read again when it is shown again and when a push is heard ([ReadsAgainWhenShown]), quietly: a page showing what was true
/// before keeps what it showed if the read fails. A refusal says its sentence (403 `forbidden`: the elevation lapsed, or this is
/// no moderator; 404: no such offer).
class ModeratorOfferPage extends StatefulWidget {
  const ModeratorOfferPage({super.key, required this.offerId, this.queue});

  /// The offer's id: the report's `contentId`.
  final String offerId;

  /// The API's moderator client; the build's own when none is given.
  final ReportQueueApi? queue;

  @override
  State<ModeratorOfferPage> createState() => _ModeratorOfferPageState();
}

/// The page's title and its section headings.
const String kModeratorOfferTitle = 'مسار العرض';
const String kModeratorOfferMessages = 'رسائل المقاول في العرض';
const String kModeratorOfferNoMessages = 'لم يكتب المقاول رسالة جديدة بعد إرسال العرض';
const String kModeratorStepHidden = 'خطوة مخفية عن الطرفين';
const String kModeratorProjectGone = 'المشروع محذوف';

class _ModeratorOfferPageState extends State<ModeratorOfferPage> with ReadsAgainWhenShown<ModeratorOfferPage> {
  late final ReportQueueApi _queue = widget.queue ?? ReportQueueApi.fromEnvironment();

  ModeratorOffer? _offer;
  String? _error;
  bool _loading = true;

  @override
  Future<void> readAgain() => _load(quiet: true);

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load({bool quiet = false}) async {
    if (!quiet && mounted) setState(() => _loading = true);
    try {
      final ModeratorOffer read = await _queue.offer(widget.offerId);
      if (!mounted) return;
      setState(() {
        _offer = read;
        _error = null;
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      // A quiet read that fails keeps what the page showed.
      setState(() {
        if (!quiet || _offer == null) _error = e is ApiException ? apiMessage(e) : kApiGenericMessage;
        _loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.surface,
      appBar: AppTheme.appBar(context, kModeratorOfferTitle),
      body: SafeArea(child: _body()),
    );
  }

  Widget _body() {
    final ModeratorOffer? offer = _offer;
    if (offer == null) {
      if (_loading) return const Center(key: ValueKey<String>('moderatorOfferLoading'), child: CircularProgressIndicator());
      return Center(
        child: Padding(
          padding: EdgeInsets.all(24.r),
          child: Column(mainAxisSize: MainAxisSize.min, children: <Widget>[
            Text(_error ?? kApiGenericMessage, key: const ValueKey<String>('moderatorOfferError'), textAlign: TextAlign.center, style: AppTheme.body),
            SizedBox(height: 12.h),
            OutlinedButton(key: const ValueKey<String>('moderatorOfferRetry'), onPressed: _load, child: const Text('إعادة المحاولة')),
          ]),
        ),
      );
    }
    final List<ModeratorEvent> events = moderatorEvents(offer);
    return ListView(
      key: const ValueKey<String>('moderatorOfferList'),
      padding: EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 24.h),
      children: <Widget>[
        _header(offer),
        SizedBox(height: 14.h),
        for (final ModeratorEvent e in events) _event(e),
        SizedBox(height: 14.h),
        Text(kModeratorOfferMessages, textAlign: TextAlign.right, style: AppTheme.sectionTitle),
        SizedBox(height: 6.h),
        if (offer.messages.isEmpty)
          Text(kModeratorOfferNoMessages, key: const ValueKey<String>('moderatorNoMessages'), textAlign: TextAlign.right, style: AppTheme.caption)
        else
          for (final ModeratorMessage m in offer.messages)
            Container(
              key: ValueKey<String>('moderatorMessage-${m.ordinal}'),
              margin: EdgeInsets.only(bottom: 8.h),
              padding: EdgeInsets.all(10.r),
              decoration: BoxDecoration(color: Colors.grey.shade50, borderRadius: BorderRadius.circular(10.r), border: Border.all(color: AppTheme.border)),
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: <Widget>[
                Text('${m.ordinal}. ${_when(m.at)}', textAlign: TextAlign.right, style: TextStyle(fontSize: 11.r, color: AppTheme.textFaint)),
                SizedBox(height: 4.h),
                Text(m.message, textAlign: TextAlign.right, style: TextStyle(fontSize: 13.r, height: 1.5, color: AppTheme.textPrimary)),
              ]),
            ),
      ],
    );
  }

  Widget _header(ModeratorOffer o) => Container(
        key: const ValueKey<String>('moderatorOfferHeader'),
        padding: EdgeInsets.all(12.r),
        decoration: AppTheme.cardDecoration,
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: <Widget>[
          Text('المقاول: ${isolatedPersonName(o.contractorName)}', textAlign: TextAlign.right, style: AppTheme.title),
          SizedBox(height: 4.h),
          Text('العميل: ${isolatedPersonName(o.customerName)}', textAlign: TextAlign.right, style: AppTheme.body),
          SizedBox(height: 4.h),
          Text(
            <String>[
              o.price > 0 ? 'السعر الحالي ${priceLabelOf(o.price)}' : 'لم يُحدَّد السعر',
              moderatorOfferStatus(o.status, closedByBlock: o.closedByBlock, cancelledByModerator: o.cancelledByModerator),
              if (o.projectDeleted) kModeratorProjectGone,
            ].join(' · '),
            textAlign: TextAlign.right,
            style: AppTheme.caption,
          ),
        ]),
      );

  Widget _event(ModeratorEvent e) => Container(
        key: ValueKey<String>(e.key),
        margin: EdgeInsets.only(bottom: 8.h),
        padding: EdgeInsets.all(10.r),
        decoration: BoxDecoration(
          color: e.hidden ? Colors.amber.shade50 : Colors.white,
          borderRadius: BorderRadius.circular(10.r),
          border: Border.all(color: e.hidden ? Colors.amber.shade300 : AppTheme.border),
        ),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: <Widget>[
          Text(e.title, textAlign: TextAlign.right, style: TextStyle(fontSize: 13.r, fontWeight: FontWeight.bold, color: AppTheme.textPrimary)),
          if (e.when.isNotEmpty) Text(e.when, textAlign: TextAlign.right, style: TextStyle(fontSize: 11.r, color: AppTheme.textFaint)),
          for (final String line in e.lines)
            Padding(
              padding: EdgeInsets.only(top: 4.h),
              child: Text(line, textAlign: TextAlign.right, style: TextStyle(fontSize: 12.5.r, height: 1.5, color: AppTheme.textSecondary)),
            ),
        ]),
      );
}

String _when(String at) {
  final DateTime? t = DateTime.tryParse(at);
  return t == null ? '' : arabicDayOf(at);
}

/// The offer's own status, in a word. A rejected offer the customer's block ended says so (S22, the owner's words of 27 and 28 Nov 2026): a moderator
/// reads that a block closed it, where «رفضه العميل أو اختير غيره» would say a decision did. An offer a moderator's cancel of the project ended
/// says so in W6 (the owner's words of 30 Nov 2026), rejected or still approved (the hired one): a moderator reads that a moderator closed it, where
/// «تم قبول العرض» would say the hire stands. The mark is held to the two states it can sit on, as the server's own CHECK holds it.
String moderatorOfferStatus(String status, {bool closedByBlock = false, bool cancelledByModerator = false}) => switch (status) {
      'approved' || 'rejected' when cancelledByModerator && !closedByBlock => kModCancelModeratorLine,
      'approved' => 'تم قبول العرض',
      'rejected' when closedByBlock => 'أُلغي بسبب حظر العميل للمقاول',
      'rejected' => 'رفضه العميل أو اختير غيره',
      'withdrawn' => 'سحبه المقاول',
      // A pending offer waits for the CUSTOMER. «قيد المراجعة» read, to a moderator, as «waiting for moderation» (B-L-6).
      _ => 'بانتظار الرد',
    };

/// One line of the path as the moderator reads it: [key] makes it findable, [hidden] marks a step the parties are never shown.
class ModeratorEvent {
  ModeratorEvent({required this.key, required this.at, required this.rank, required this.ordinal, required this.title, this.lines = const <String>[], this.hidden = false})
      : when = _when(at);
  final String key;
  final String at;

  /// A tie in time puts the sent step first, then a round, then a step.
  final int rank;
  final int ordinal;
  final String title;
  final List<String> lines;
  final bool hidden;
  final String when;
}

/// The offer's path, oldest first, in the third person: the sent step, every round of the price talk, every step outside it
/// (a hidden one too, as such), ordered by their moments and, on a tie, as listed. Public for the test that holds its words.
List<ModeratorEvent> moderatorEvents(ModeratorOffer o) {
  final List<ModeratorEvent> out = <ModeratorEvent>[
    ModeratorEvent(key: 'moderatorEvent-sent', at: o.filedAt, rank: 0, ordinal: 0, title: 'أُرسل العرض'),
    for (int i = 0; i < o.rounds.length; i++) _roundEvent(o.rounds[i], i + 1),
    for (final ModeratorStep s in o.steps) _stepEvent(s),
    for (final ScheduleRound r in o.schedule) _scheduleEvent(r),
  ];
  // Stable on a tie: the sort key carries the rank and the ordinal, then the arrival order of the list above.
  final List<(int, ModeratorEvent)> numbered = <(int, ModeratorEvent)>[for (int i = 0; i < out.length; i++) (i, out[i])];
  numbered.sort(((int, ModeratorEvent) a, (int, ModeratorEvent) b) {
    final DateTime? x = DateTime.tryParse(a.$2.at), y = DateTime.tryParse(b.$2.at);
    if (x != null && y != null) {
      final int c = x.compareTo(y);
      if (c != 0) return c;
    }
    final int r = a.$2.rank.compareTo(b.$2.rank);
    if (r != 0) return r;
    final int n = a.$2.ordinal.compareTo(b.$2.ordinal);
    return n != 0 ? n : a.$1.compareTo(b.$1);
  });
  return <ModeratorEvent>[for (final (int, ModeratorEvent) e in numbered) e.$2];
}

ModeratorEvent _roundEvent(QuoteRound r, int n) {
  final String who = r.by == RoundBy.customer ? 'العميل' : 'المقاول';
  final String title = switch (r.kind) {
    RoundKind.counter => r.hasPrice ? 'اقترح $who سعرًا: ${priceLabelOf(r.price)}' : 'اقترح $who تعديلًا',
    RoundKind.accepted => 'وافق $who على السعر',
    RoundKind.declined => 'رفض $who السعر المقترح',
  };
  return ModeratorEvent(key: 'moderatorEvent-round-$n', at: r.at, rank: 1, ordinal: n, title: title, lines: <String>[if (r.note.trim().isNotEmpty) 'الرسالة: ${r.note.trim()}']);
}

/// A row of the schedule talk in the third person (0514): who proposed what days, who accepted (and what it replaced and moved), who refused.
ModeratorEvent _scheduleEvent(ScheduleRound r) {
  final String who = r.by == RoundBy.customer ? 'العميل' : 'المقاول';
  final String today = riyadhToday();
  String period(String a, String b) => a.isEmpty || b.isEmpty ? '' : quotePeriodLabel(a, b, today: today);
  final String key = 'moderatorEvent-schedule-${r.ordinal}';
  switch (r.kind) {
    case ScheduleKind.proposed:
      final String days = period(r.startsOn, r.endsOn);
      return ModeratorEvent(key: key, at: r.at, rank: 3, ordinal: r.ordinal, title: 'اقترح $who موعدًا جديدًا${days.isEmpty ? '' : ': $days'}',
          lines: <String>[if (r.note.isNotEmpty) 'الرسالة: ${r.note}']);
    case ScheduleKind.accepted:
      final String days = period(r.startsOn, r.endsOn);
      final String was = period(r.wasStartsOn, r.wasEndsOn);
      return ModeratorEvent(key: key, at: r.at, rank: 3, ordinal: r.ordinal, title: 'وافق $who على الموعد الجديد', lines: <String>[
        if (days.isNotEmpty) days,
        if (was.isNotEmpty) 'كان $was',
        if (r.shiftDays > 0) 'نُقلت المواعيد بمقدار ${scheduleShiftLabel(r.shiftDays)} لأن بداية الموعد المقترح كانت قد مضت',
        // Its own sentence, not a «و» that follows nothing (B review, NIT 5): the acceptance carried new dates for the milestones.
        if (r.stageDates.isNotEmpty) 'اعتُمدت مواعيد جديدة للمراحل',
        if (r.note.isNotEmpty) 'الرسالة: ${r.note}',
      ]);
    case ScheduleKind.refused:
      return ModeratorEvent(key: key, at: r.at, rank: 3, ordinal: r.ordinal, title: 'رفض $who الموعد الجديد', lines: <String>[if (r.note.isNotEmpty) 'السبب: ${r.note}']);
  }
}

const Map<String, String> _fieldWords = <String, String>{
  'price': 'السعر', 'period': 'المدة', 'stages': 'المراحل', 'lines': 'البنود',
  'message': 'الرسالة', 'warranty': 'الضمان', 'stage_titles': 'أسماء المراحل', 'line_labels': 'أسماء البنود',
};

String _fields(List<String> changed) => changed.map((String c) => _fieldWords[c] ?? c).join(' · ');

ModeratorEvent _stepEvent(ModeratorStep s) {
  final String key = 'moderatorEvent-step-${s.ordinal}';
  final List<String> before = <String>[
    for (final MapEntry<String, dynamic> b in s.before.entries)
      if (b.value is String)
        'كان ${_fieldWords[b.key] ?? b.key}: ${(b.value as String).isEmpty ? 'فارغًا' : b.value}'
      else
        'كانت ${_fieldWords[b.key] ?? b.key} قبل التغيير',
  ];
  if (s.hidden) {
    return ModeratorEvent(
      key: key, at: s.at, rank: 2, ordinal: s.ordinal, hidden: true, title: kModeratorStepHidden,
      lines: <String>[
        if (s.changed.isNotEmpty) 'تغيّر ثم عاد: ${_fields(s.changed)}',
        if (s.message != null) 'الرسالة: ${s.message}',
        ...before,
      ],
    );
  }
  switch (s.kind) {
    case 'priced':
      return ModeratorEvent(key: key, at: s.at, rank: 2, ordinal: s.ordinal, title: 'حدد المقاول ${_fields(s.changed)}', lines: <String>[
        if (s.price != null) 'السعر: ${priceLabelOf(s.price!)}',
        if (s.startsOn != null && s.endsOn != null) 'من ${s.startsOn} إلى ${s.endsOn}',
      ]);
    case 'resplit':
      return ModeratorEvent(key: key, at: s.at, rank: 2, ordinal: s.ordinal, title: 'أعاد المقاول توزيع المبالغ على السعر المتفق عليه',
          lines: <String>[if (s.price != null) 'السعر المتفق عليه: ${priceLabelOf(s.price!)}']);
    default:
      return ModeratorEvent(key: key, at: s.at, rank: 2, ordinal: s.ordinal, title: 'حدّث المقاول التفاصيل: ${_fields(s.changed)}', lines: <String>[
        if (s.message != null) 'الرسالة: ${s.message}',
        if (s.warranty != null) 'الضمان: ${s.warranty!.isEmpty ? 'حُذف' : s.warranty}',
        ...before,
      ]);
  }
}
