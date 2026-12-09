// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «موعد جديد» — the schedule talk's sheets, for either side (offrw B2c, push 4b; the owner, 23 Nov 2026: «customer and contractor both can
// suggest a starting and ending time and the other side should approve it»; DECISIONS-v3 §S; PLAN-v2 §14.3 item 10). The rules are
// schedule_talk.dart's; the door is the cubit's `fileScheduleMove`; every refusal, the 429 and the silent send go through `runOfferDoor`
// as the price talk's sheets do, in the same frame (`offerSheetFrame`: the fields scroll, the send is pinned above the keyboard).
//
//   * the PROPOSAL sheet — a start, and an end or a length in days; a REQUIRED message (at most 280 CODE POINTS); a contractor's also each
//     milestone's end date (suggested by the same fit the acceptance uses); one confirm, because nothing is taken back;
//   * the ANSWER sheet — the current and the proposed schedule side by side, the proposer's message, the shift hint where the proposed start
//     has passed, an optional note; «قبول» (a contractor's, over an offer with milestones, fits them inside the new period first and sends
//     them in the same call) or «رفض».
// A date is a DAY on Riyadh's clock; the first day anyone may pick is today there.
import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show TextInputFormatter;
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/amount_box_text.dart' show amountTextDrawnOtherThanRead, holdsDirectionOverride, stripBidi;
import '../../../data/api/quote_failure.dart';
import '../../../data/api/schedule_moves.dart';
import '../../../data/form_number_text.dart' show FormNumberReading, NumberBoxKind, readFormNumber;
import '../../../data/models/asked_service_model.dart';
import '../../../data/models/schedule_round_model.dart';
import '../../../data/models/service_application_model.dart';
import '../../../data/text_cut.dart';
import '../../../logic/users_cubit/user_cubit.dart';
import '../../../styles/app_theme.dart';
import '../../../styles/my_style.dart';
import '../milestones/milestone_sheets.dart' show MilestoneAmountFormatter;
import 'offer_door_run.dart';
import 'price_talk_sheets.dart'
    show OfferMessageField, ReadOffer, kAcceptMessageField, kDeclineReasonField, kOfferSheetAmber, kOfferSheetRed, offerSheetFrame, showOfferSheet;
import 'quote_terms.dart';
import 'schedule_talk.dart';

const String kScheduleProposeSheetLine = 'اقترح بداية ونهاية للتنفيذ، ويرد الطرف الآخر بالقبول أو الرفض';
const String kScheduleStartField = 'تاريخ البدء';
const String kScheduleEndField = 'تاريخ الانتهاء';
const String kScheduleLengthField = 'المدة بالأيام';
const String kScheduleMessageField = 'رسالتك';
const String kScheduleStagesHeading = 'تواريخ انتهاء المراحل';
const String kScheduleStageOutside = 'تاريخ انتهاء المرحلة خارج مدة التنفيذ';
const String kScheduleStagesAuto = 'وزّع تلقائيًا';
const String kScheduleConfirmTitle = 'تأكيد الموعد الجديد';
const String kScheduleConfirmSend = 'إرسال';
const String kScheduleConfirmEdit = 'تعديل';
const String kScheduleConfirmNoTakeBack = 'لا يمكن سحب الموعد بعد إرساله.';
const String kScheduleSendFailed = 'تعذر إرسال الموعد، حاول مرة أخرى';
const String kScheduleAnswerFailed = 'تعذر إرسال ردك، حاول مرة أخرى';
const String kScheduleAcceptTitle = 'قبول الموعد';
const String kScheduleRefuseTitle = 'رفض الموعد';
const String kScheduleCurrentColumn = 'الحالي';
const String kScheduleProposedColumn = 'المقترح';
const String kScheduleStartLabel = 'البدء';
const String kScheduleEndLabel = 'الانتهاء';
const String kScheduleLengthLabel = 'المدة';
const String kScheduleFitHeading = 'عدّل تواريخ انتهاء المراحل لتناسب الموعد الجديد';
const String kScheduleResultLabel = 'سيصبح الموعد';

/// The sentence the days box says under itself for a text it cannot read as a whole number of days: «المدة بالأيام: أدخل رقمًا صحيحًا بلا كسور» (the
/// owner's, first-hand, 4 Dec 2026, «1-a 2-yes 3-a 4-yes approved»: row 7 of the sentence table, the shipped form of `spec_field_input.dart` with this
/// box's own label). One sentence for every days problem («5.5», «1,5», «1.500», «٥٫٥», letters, «5 يوم», a sign): the box says what it wants, not which
/// way the text went wrong.
const String kScheduleLengthNamedSentence = '$kScheduleLengthField: أدخل رقمًا صحيحًا بلا كسور';

/// The most days a typed length moves the period by (the fewest is 1): a readable number outside 1..[kMaxQuoteDurationDays] is ignored, not named. One ceiling
/// with the end picker's.
const int kScheduleLengthMaxDays = kMaxQuoteDurationDays;

/// What the days box holds.
enum ScheduleLengthText {
  /// Nothing, or only invisible marks.
  blank,

  /// A whole number of days from 1 to [kScheduleLengthMaxDays]: the period moves to it.
  days,

  /// A whole number the sheet does not take («0», «3651», a number of any length above the ceiling): ignored, as it always was, and NOT named. It is a
  /// number somebody meant, only too big or too small, and the field shows the period's real length once it is left.
  ignored,

  /// A text that is no whole number of days («5.5», «1,5», «1.500», «٥٫٥», «5 يوم», «-5», a lone point, letters): kept as typed, named, and it moves nothing.
  named,
}

/// What the days box holds, and the number of days when it is [ScheduleLengthText.days] (0 otherwise). The reading is goods' (`readFormNumber`, the
/// whole-number kind, the one reader every number box shares) after the invisible marks a pasted text carries are taken out (`stripBidi`, as every money
/// box does). It is NOT `readAmountBox`: that one skips a unit word of RIYALS at an end («5 ريال» reads 5), and a days box takes no unit word at all, so
/// «5 ريال» and «5 يوم» are both named. The typed text is never parsed into an integer here: a text of any length is answered, and one above the ceiling is
/// ignored, never a throw.
({ScheduleLengthText state, int days}) readScheduleLength(String text) {
  final String clean = stripBidi(text).trim();
  if (clean.isEmpty) return (state: ScheduleLengthText.blank, days: 0);
  // A text the box would draw otherwise than it reads it (a pasted direction override, «10» after U+202E drawn «01»; «1 000» after a right-to-left mark
  // drawn «000 1»; «1» then a line break then «000» drawn «1») is named like any other text that is no plain number of days (offrw AMOUNT-BIDI-DRAW, 9 Dec 2026).
  if (holdsDirectionOverride(text) || amountTextDrawnOtherThanRead(text)) return (state: ScheduleLengthText.named, days: 0);
  final FormNumberReading reading = readFormNumber(clean, NumberBoxKind.whole);
  final num? value = reading.value;
  if (reading.problem != null || value == null) return (state: ScheduleLengthText.named, days: 0);
  if (value < 1 || value > kScheduleLengthMaxDays) return (state: ScheduleLengthText.ignored, days: 0);
  return (state: ScheduleLengthText.days, days: value.round());
}

// ---------------------------------------------------------------------------------------------------------------------------
// Openers
// ---------------------------------------------------------------------------------------------------------------------------

/// «موعد جديد» for either side. True once sent.
Future<bool> showScheduleProposalSheet(
  BuildContext context, {
  required UsersCubit usersCubit,
  required AskedService askedService,
  required ServiceApplication application,
  required bool asContractor,
  ReadOffer? readAgain,
  OfferDoorTrace? trace,
}) async =>
    await showOfferSheet<bool>(
      context,
      (BuildContext _) => ScheduleProposalSheet(
          usersCubit: usersCubit,
          askedService: askedService,
          application: application,
          asContractor: asContractor,
          readAgain: readAgain,
          trace: trace),
    ) ??
    false;

/// «قبول» or «رفض» to the other side's waiting proposal (the offer's LATEST schedule row). True once sent.
Future<bool> showScheduleAnswerSheet(
  BuildContext context, {
  required UsersCubit usersCubit,
  required AskedService askedService,
  required ServiceApplication application,
  required bool asContractor,
  required bool accepting,
  ReadOffer? readAgain,
  OfferDoorTrace? trace,
}) async =>
    await showOfferSheet<bool>(
      context,
      (BuildContext _) => ScheduleAnswerSheet(
          usersCubit: usersCubit,
          askedService: askedService,
          application: application,
          asContractor: asContractor,
          accepting: accepting,
          readAgain: readAgain,
          trace: trace),
    ) ??
    false;

// ---------------------------------------------------------------------------------------------------------------------------
// Pieces both sheets and the hire sheet draw
// ---------------------------------------------------------------------------------------------------------------------------

/// A day as a field: its label until one is picked, then the day. [onTap] null = not pickable now. [keepLabel]: the label stays, small, above the
/// day once one is picked (the proposal sheet's two date fields: «تاريخ البدء» and «تاريخ الانتهاء» must not vanish when filled: B review, NIT 4).
class ScheduleDayField extends StatelessWidget {
  const ScheduleDayField({super.key, required this.label, required this.day, required this.today, this.onTap, this.red = false, this.keepLabel = false});

  final String label;
  final String day;
  final String today;
  final VoidCallback? onTap;
  final bool red;
  final bool keepLabel;

  @override
  Widget build(BuildContext context) => InkWell(
        borderRadius: BorderRadius.circular(12.r),
        onTap: onTap,
        child: Container(
          padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 10.h),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(12.r),
            border: red ? Border.all(color: kOfferSheetRed.withValues(alpha: 0.6)) : null,
          ),
          child: Row(children: <Widget>[
            Icon(Icons.calendar_today_outlined, size: 15.r, color: onTap == null ? Colors.black26 : AppTheme.accent),
            SizedBox(width: 6.w),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: <Widget>[
                if (keepLabel && day.isNotEmpty)
                  Text(label, key: const ValueKey<String>('scheduleDayLabel'), textAlign: TextAlign.right, style: TextStyle(fontSize: 10.5.r, color: Colors.black45)),
                Text(
                  day.isEmpty ? label : quoteDayLabel(day, today: today),
                  textAlign: TextAlign.right,
                  style: TextStyle(
                    fontSize: 12.r,
                    color: day.isEmpty ? Colors.black38 : Colors.black87,
                    fontWeight: day.isEmpty ? FontWeight.normal : FontWeight.w600,
                  ),
                ),
              ]),
            ),
          ]),
        ),
      );
}

/// The date picker of the schedule sheets: [first]..[last] inclusive, opening on [initial] held inside them.
Future<String?> pickScheduleDay(BuildContext context, {required String initial, required String first, required String last, required String help}) async {
  String start = initial;
  if (start.compareTo(first) < 0) start = first;
  if (start.compareTo(last) > 0) start = last;
  FocusManager.instance.primaryFocus?.unfocus();
  DateTime local(String day) => DateTime(quoteDate(day).year, quoteDate(day).month, quoteDate(day).day);
  final DateTime? d = await showDatePicker(
    context: context,
    initialDate: local(start),
    firstDate: local(first),
    lastDate: local(last),
    helpText: help,
    cancelText: 'إلغاء',
    confirmText: 'تم',
  );
  if (d == null) return null;
  return quoteDayOf(DateTime.utc(d.year, d.month, d.day));
}

/// The current and the proposed schedule side by side (LY17): one stacked row per field, «الحالي ← المقترح», what changed in the accent's
/// colour and the old one struck. [stages]: the milestones' rows too (a contractor's proposal carries them). Wraps rather than runs past the
/// phone at the largest text size. [shift]: the days a lapsed start moves every proposed date by (H4); the «المقترح» column then shows the dates the
/// acceptance will LEAVE, the shifted ones (B review, M-2), not the proposal as it was filed.
class ScheduleCompare extends StatelessWidget {
  const ScheduleCompare({super.key, required this.offer, required this.proposal, required this.today, this.stages = true, this.shift = 0});

  final ServiceApplication offer;
  final ScheduleRound proposal;
  final String today;
  final bool stages;
  final int shift;

  @override
  Widget build(BuildContext context) {
    String label(String day) => day.isEmpty ? '—' : quoteDayLabel(day, today: today);
    String days(String a, String b) => a.isEmpty || b.isEmpty ? '—' : quoteDaysLabel(quotePeriodDays(a, b));
    String moved(String day) => day.isEmpty || shift <= 0 ? day : quoteDayPlus(day, shift);
    final String proposedStart = moved(proposal.startsOn), proposedEnd = moved(proposal.endsOn);
    final Map<String, String> proposed = <String, String>{for (final StageDate s in proposal.stageDates) s.stageKey: moved(s.endsOn)};
    return Container(
      key: const ValueKey<String>('scheduleCompare'),
      padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 8.h),
      decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(12.r)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: <Widget>[
        // «الحالي ← المقترح», the arrow an icon that turns with the text direction (a phone's fonts may not draw the character).
        Row(key: const ValueKey<String>('scheduleCompareHeader'), children: <Widget>[
          Text(kScheduleCurrentColumn, style: TextStyle(fontSize: 11.r, color: Colors.black45)),
          SizedBox(width: 4.w),
          Icon(Icons.arrow_forward, size: 12.r, color: Colors.black38),
          SizedBox(width: 4.w),
          Text(kScheduleProposedColumn, style: TextStyle(fontSize: 11.r, color: Colors.black45)),
        ]),
        _CompareRow(key: const ValueKey<String>('scheduleCompareStart'), name: kScheduleStartLabel, was: label(offer.startsOn), now: label(proposedStart)),
        _CompareRow(key: const ValueKey<String>('scheduleCompareEnd'), name: kScheduleEndLabel, was: label(offer.endsOn), now: label(proposedEnd)),
        _CompareRow(
            key: const ValueKey<String>('scheduleCompareLength'),
            name: kScheduleLengthLabel,
            was: days(offer.startsOn, offer.endsOn),
            now: days(proposedStart, proposedEnd)),
        if (stages)
          for (final ProposedStage s in offer.proposedStages)
            if (proposed.containsKey(s.id))
              _CompareRow(key: ValueKey<String>('scheduleCompareStage-${s.id}'), name: s.title, was: label(s.endsOn), now: label(proposed[s.id]!)),
      ]),
    );
  }
}

class _CompareRow extends StatelessWidget {
  const _CompareRow({super.key, required this.name, required this.was, required this.now});

  final String name;
  final String was;
  final String now;

  @override
  Widget build(BuildContext context) {
    final bool changed = was != now;
    return Padding(
      padding: EdgeInsets.only(top: 6.h),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: <Widget>[
        Text(name, style: TextStyle(fontSize: 11.5.r, color: Colors.black54)),
        Wrap(spacing: 6.w, runSpacing: 2.h, crossAxisAlignment: WrapCrossAlignment.center, children: <Widget>[
          Text(was,
              key: const ValueKey<String>('scheduleWas'),
              style: TextStyle(fontSize: 12.5.r, color: Colors.black54, decoration: changed ? TextDecoration.lineThrough : null)),
          if (changed) ...<Widget>[
            Icon(Icons.arrow_forward, size: 14.r, color: AppTheme.accent),
            Text(now, key: const ValueKey<String>('scheduleNow'), style: TextStyle(fontSize: 12.5.r, fontWeight: FontWeight.w800, color: AppTheme.accent)),
          ],
        ]),
      ]),
    );
  }
}

/// The answers to a waiting proposal, as the price talk's three: «قبول» full width, then «رفض» and «موعد جديد» (the latter only where a
/// counter is open: not in the hire sheet, which offers answers).
class ScheduleAnswers extends StatelessWidget {
  const ScheduleAnswers({super.key, required this.busy, required this.onAccept, required this.onRefuse, this.onCounter, this.acceptLabel = kScheduleAccept});

  final bool busy;

  /// «قبول»; the hire sheet says «قبول الموعد», where «قبول السعر …» and «قبول العرض» stand beside it (B review, NIT 3).
  final String acceptLabel;

  /// Null where the proposal reads closed (an accept would be `stages_changed`): «قبول» is not drawn.
  final VoidCallback? onAccept;
  final VoidCallback onRefuse;
  final VoidCallback? onCounter;

  @override
  Widget build(BuildContext context) {
    final TextStyle style = TextStyle(fontSize: 12.r);
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: <Widget>[
      if (onAccept != null) ...<Widget>[
        ElevatedButton(
          key: const ValueKey<String>('scheduleAccept'),
          style: ElevatedButton.styleFrom(
            backgroundColor: MyStyles.c2,
            foregroundColor: Colors.white,
            disabledBackgroundColor: MyStyles.c2.withValues(alpha: .6),
            minimumSize: Size(0, 40.h),
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10.r)),
          ),
          onPressed: busy ? null : onAccept,
          child: busy
              ? SizedBox(width: 18.r, height: 18.r, child: const CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
              : Text(acceptLabel, style: style.copyWith(fontWeight: FontWeight.bold)),
        ),
        SizedBox(height: 8.h),
      ],
      Row(children: <Widget>[
        Expanded(
          child: OutlinedButton(
            key: const ValueKey<String>('scheduleRefuse'),
            style: OutlinedButton.styleFrom(foregroundColor: kOfferSheetRed),
            onPressed: busy ? null : onRefuse,
            child: Text(kScheduleRefuse, style: style),
          ),
        ),
        if (onCounter != null) ...<Widget>[
          SizedBox(width: 8.w),
          Expanded(
            child: OutlinedButton(
              key: const ValueKey<String>('scheduleCounter'),
              onPressed: busy ? null : onCounter,
              child: Text(kScheduleNewTitle, style: style),
            ),
          ),
        ],
      ]),
    ]);
  }
}

// ---------------------------------------------------------------------------------------------------------------------------
// The proposal sheet
// ---------------------------------------------------------------------------------------------------------------------------

class ScheduleProposalSheet extends StatefulWidget {
  const ScheduleProposalSheet({
    super.key,
    required this.usersCubit,
    required this.askedService,
    required this.application,
    required this.asContractor,
    this.readAgain,
    this.trace,
  });

  final UsersCubit usersCubit;
  final AskedService askedService;
  final ServiceApplication application;
  final bool asContractor;
  final ReadOffer? readAgain;
  final OfferDoorTrace? trace;

  @override
  State<ScheduleProposalSheet> createState() => _ProposalState();
}

class _ProposalState extends State<ScheduleProposalSheet> with OfferMeterWait<ScheduleProposalSheet> {
  final TextEditingController _note = TextEditingController();
  final TextEditingController _length = TextEditingController();
  // The length field says what it holds while it is typed in, and the REAL length (the one the period now has) once it is left: a value the sheet
  // ignores (empty, 0, over 3650) must not stay on the field beside the period that will be sent (offrw B6b path review, F3). The send restores it
  // as well (`_send`): a touch on it does not take the focus on a phone, and a send stopped by a check never reaches the confirm.
  final FocusNode _lengthFocus = FocusNode();
  // The rows this sheet's page had read when it opened: what the door is told, whatever happens to the page meanwhile.
  late final int _opened;
  late final String _today;
  late String _startsOn;
  late String _endsOn;
  // The contractor's milestones with the day each ends in this proposal.
  late List<MilestoneDay> _stages;
  bool _stagesEdited = false;
  String? _error;
  bool _sending = false;

  ServiceApplication get _offer => widget.application;
  RoundBy get _side => widget.asContractor ? RoundBy.contractor : RoundBy.customer;

  @override
  void initState() {
    super.initState();
    _opened = _offer.scheduleRead;
    _today = riyadhToday();
    _startsOn = _offer.startsOn;
    _endsOn = _offer.endsOn;
    _stages = widget.asContractor ? offerMilestoneDays(_offer) : const <MilestoneDay>[];
    _syncLength();
    _lengthFocus.addListener(_onLengthFocus);
  }

  @override
  void dispose() {
    _lengthFocus.removeListener(_onLengthFocus);
    _lengthFocus.dispose();
    _note.dispose();
    _length.dispose();
    super.dispose();
  }

  /// The field was left: whatever it holds, it now shows the period's real length.
  void _onLengthFocus() {
    if (_lengthFocus.hasFocus || !mounted) return;
    setState(_syncLength);
  }

  /// Whether the box holds a text it cannot read as a whole number of days («5.5», «1,5», «5 يوم»): kept as typed, named under the box, and the send is off.
  bool get _lengthNamed => readScheduleLength(_length.text).state == ScheduleLengthText.named;

  /// Writes the period's real length into the box, EXCEPT over a named text: the blur listener and `_send` (which calls this before it asks `_canSend`)
  /// both reach here, and a named text that either of them wrote over would lose its sentence and let the send through on a period nobody typed. A
  /// date pick sets the period another way, so it passes [force]: the box then shows the new period's length and the sentence goes with the text it was about.
  void _syncLength({bool force = false}) {
    if (_lengthNamed && !force) return;
    _length.text = _startsOn.isNotEmpty && _endsOn.isNotEmpty && _endsOn.compareTo(_startsOn) >= 0 ? '${quotePeriodDays(_startsOn, _endsOn)}' : '';
  }

  /// An input was edited (the days box, a date, a milestone's date or the message): every line the footer says is about the values the last send checked (the
  /// problem it named, what the door answered), and the values have changed, so the line goes in the same `setState` as the edit and the box's own sentence, if
  /// any, is the one sentence in view (offrw MONEY B3, fix round 1, the review's F1; the rule of B1b 5/6). The one line that stays is the wait after a 429 while it
  /// runs: it says the door is waiting, not what is in a box, and the send stays off for it. Call it INSIDE the edit's `setState`.
  void _forgetFoot() {
    if (!metered) _error = null;
  }

  List<StageDate> get _stageDates => <StageDate>[for (final MilestoneDay s in _stages) StageDate(s.key, s.endsOn)];

  /// The milestones' suggestion for the period now typed, from the offer's own (the contractor's own edits are kept).
  void _refit() {
    if (!widget.asContractor || _stagesEdited || _startsOn.isEmpty || _endsOn.isEmpty || _endsOn.compareTo(_startsOn) < 0) return;
    _stages = fitMilestoneDates(offerMilestoneDays(_offer), _offer.startsOn, _offer.endsOn, _startsOn, _endsOn);
  }

  Future<void> _pickStart() async {
    final String? day = await pickScheduleDay(context,
        initial: _startsOn.isEmpty ? _today : _startsOn, first: _today, last: quoteDayOneYearAfter(_today), help: kScheduleStartField);
    if (day == null || !mounted) return;
    setState(() {
      _forgetFoot();
      // Moving the start keeps the length: the end goes with it.
      final int len = _startsOn.isNotEmpty && _endsOn.isNotEmpty && _endsOn.compareTo(_startsOn) >= 0 ? quotePeriodDays(_startsOn, _endsOn) : 0;
      _startsOn = day;
      if (len > 0) _endsOn = quoteDayPlus(day, len - 1);
      _syncLength(force: true);
      _refit();
    });
  }

  Future<void> _pickEnd() async {
    final String from = _startsOn.isEmpty || _startsOn.compareTo(_today) < 0 ? _today : _startsOn;
    final String? day = await pickScheduleDay(context,
        initial: _endsOn.isEmpty ? from : _endsOn, first: from, last: quoteDayPlus(_startsOn.isEmpty ? from : _startsOn, kMaxQuoteDurationDays - 1), help: kScheduleEndField);
    if (day == null || !mounted) return;
    setState(() {
      _forgetFoot();
      _endsOn = day;
      _syncLength(force: true);
      _refit();
    });
  }

  /// The box was typed in: a whole number of days from 1 to 3650 moves the end; a text the box cannot read (named) moves nothing and keeps its sentence under
  /// the box; blank, 0 and a number above 3650 are ignored as they always were, and are not named.
  void _onLength(String text) {
    final ({ScheduleLengthText state, int days}) read = readScheduleLength(text);
    setState(() {
      _forgetFoot();
      if (_startsOn.isNotEmpty && read.state == ScheduleLengthText.days) {
        _endsOn = quoteDayPlus(_startsOn, read.days - 1);
        _refit();
      }
    });
  }

  Future<void> _pickStage(int i) async {
    if (_startsOn.isEmpty || _endsOn.isEmpty) return;
    final String? day = await pickScheduleDay(context, initial: _stages[i].endsOn.isEmpty ? _startsOn : _stages[i].endsOn, first: _startsOn, last: _endsOn, help: 'تاريخ انتهاء المرحلة');
    if (day == null || !mounted) return;
    setState(() {
      _forgetFoot();
      _stagesEdited = true;
      _stages = <MilestoneDay>[for (int k = 0; k < _stages.length; k++) k == i ? (key: _stages[k].key, endsOn: day) : _stages[k]];
    });
  }

  void _autoStages() => setState(() {
        _forgetFoot();
        _stagesEdited = false;
        _refit();
      });

  String _body() => '$_startsOn|$_endsOn|${_stages.map((MilestoneDay s) => '${s.key}=${s.endsOn}').join(',')}|${_note.text.trim()}';

  static const String _door = 'schedule';

  /// The same send was refused before, and nothing in it changed. A text in the days box that cannot be read is a change the body does not show (it moves
  /// nothing), and the box says its own sentence: the line is not said beside it (fix round 1, F1).
  bool get _stuck =>
      !_lengthNamed && widget.usersCubit.offerRefusals.isStuck(_door, _offer.quoteKey, body: _body(), state: scheduleStateFingerprint(_offer));

  /// The send is pressable once both days are set. A press with no message, or on the offer's own dates, says so in the foot and sends nothing
  /// ([scheduleProposalProblem]'s «اكتب رسالة مع الموعد الجديد» / «هذا هو الموعد الحالي، اختر مواعيد مختلفة»): a send greyed with no reason was
  /// the walk of 7 Dec 2026's step 10, as the price sheet's send already says its own (N1).
  bool get _canSend => !_sending && !metered && !_stuck && !_lengthNamed && _startsOn.isNotEmpty && _endsOn.isNotEmpty;

  Future<bool> _confirm() async {
    final bool? yes = await showDialog<bool>(
      context: context,
      builder: (BuildContext ctx) => Directionality(
        textDirection: TextDirection.rtl,
        child: AlertDialog(
          key: const ValueKey<String>('scheduleConfirm'),
          scrollable: true,
          title: Text(kScheduleConfirmTitle, style: MyStyles.textsmall.copyWith(color: MyStyles.c2, fontWeight: FontWeight.bold)),
          content: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: <Widget>[
            Text('${quotePeriodLabel(_startsOn, _endsOn, today: _today)} · ${quoteDaysLabel(quotePeriodDays(_startsOn, _endsOn))}',
                key: const ValueKey<String>('scheduleConfirmPeriod'), style: MyStyles.textsmall.copyWith(color: Colors.black87, fontWeight: FontWeight.bold)),
            SizedBox(height: 8.h),
            Text(kScheduleConfirmNoTakeBack, style: MyStyles.textsmall.copyWith(color: Colors.black54)),
          ]),
          actions: <Widget>[
            TextButton(key: const ValueKey<String>('scheduleConfirmEdit'), onPressed: () => Navigator.of(ctx).pop(false), child: const Text(kScheduleConfirmEdit)),
            TextButton(key: const ValueKey<String>('scheduleConfirmSend'), onPressed: () => Navigator.of(ctx).pop(true), child: const Text(kScheduleConfirmSend)),
          ],
        ),
      ),
    );
    return yes == true;
  }

  Future<void> _send() async {
    // The field shows the period that is checked and sent: a touch on the send does not take the focus from it on a phone, and a send that stops at
    // a check below never opens the confirm that would (offrw B6b path re-check, N1).
    setState(_syncLength);
    if (!_canSend) return;
    final String? problem = scheduleProposalProblem(
        offer: _offer, side: _side, startsOn: _startsOn, endsOn: _endsOn, stageDates: _stageDates, note: _note.text, today: _today);
    if (problem != null) {
      setState(() => _error = problem);
      return;
    }
    setState(() => _error = null);
    if (!await _confirm() || !mounted) return;
    setState(() => _sending = true);
    final String body = _body();
    final String state = scheduleStateFingerprint(_offer);
    final String sentStart = _startsOn, sentEnd = _endsOn;
    final OfferDoorResult r = await runOfferDoor(
      door: () async =>
          await widget.usersCubit.fileScheduleMove(
            askedService: widget.askedService,
            application: _offer,
            draft: ScheduleDraft(
              kind: ScheduleKind.proposed,
              startsOn: _startsOn,
              endsOn: _endsOn,
              stageDates: widget.asContractor ? _stageDates : null,
              note: _note.text,
              seenRounds: _opened,
            ),
          ) !=
          null,
      failure: () => widget.usersCubit.lastQuoteFailureDetail,
      readFresh: widget.readAgain ?? () async => null,
      // A row of MINE, a proposal, on the days I sent, beyond the rows the sheet opened on: the other side's own proposal landing in the
      // same moment is no proof that mine did (F2).
      sentEvidence: (ServiceApplication fresh) =>
          scheduleSentEvidence(fresh, opened: _opened, by: _side, kind: ScheduleKind.proposed, startsOn: sentStart, endsOn: sentEnd),
      otherwise: kScheduleSendFailed,
    );
    if (!mounted) return;
    if (settleOfferSheet(context, r,
        memory: widget.usersCubit.offerRefusals, door: _door, quote: _offer.quoteKey, body: body, state: state, trace: widget.trace)) {
      return;
    }
    setState(() {
      _sending = false;
      _error = r.sentence;
    });
    if (r.wait) startMeterWait();
  }

  @override
  Widget build(BuildContext context) {
    final bool hasPeriod = _startsOn.isNotEmpty && _endsOn.isNotEmpty && _endsOn.compareTo(_startsOn) >= 0;
    final bool lapsed = _startsOn.isNotEmpty && _startsOn == _offer.startsOn && _startsOn.compareTo(_today) < 0;
    // The milestones at fault, marked as the acceptance's fit marks them (the sentence that names the first of them is the send's).
    final FitProblem? stageFault = widget.asContractor && hasPeriod && _stages.isNotEmpty
        ? scheduleFitProblem(
            startsOn: _startsOn,
            endsOn: _endsOn,
            stageDates: _stageDates,
            titles: <String, String>{for (final ProposedStage o in _offer.proposedStages) o.id: o.title})
        : null;
    return offerSheetFrame(
      context,
      title: kScheduleNewTitle,
      line: kScheduleProposeSheetLine,
      error: _error,
      stuck: _stuck,
      lastMove: scheduleLastProposalLine(rows: _opened, asContractor: widget.asContractor),
      children: <Widget>[
        Row(children: <Widget>[
          Expanded(
            child: ScheduleDayField(
                key: const ValueKey<String>('scheduleStartsOn'), label: kScheduleStartField, day: _startsOn, today: _today, keepLabel: true, onTap: _sending ? null : _pickStart),
          ),
          SizedBox(width: 8.w),
          Expanded(
            child: ScheduleDayField(
                key: const ValueKey<String>('scheduleEndsOn'), label: kScheduleEndField, day: _endsOn, today: _today, keepLabel: true, onTap: _sending ? null : _pickEnd),
          ),
        ]),
        if (lapsed)
          Padding(
            padding: EdgeInsets.only(top: 4.h),
            child: Text('بدأت المدة في ${quoteDayLabel(_startsOn, today: _today)}', style: TextStyle(fontSize: 11.5.r, color: Colors.black54)),
          ),
        // Room for the length field's floating label, which rises half its own height above the field: at 8 it sat on the date row's edge
        // (offrw B6b; 4b's review NIT 4). It is the label's height at the reader's text size, so it grows with it.
        SizedBox(height: 8.h + 8 * MediaQuery.textScalerOf(context).scale(1)),
        TextField(
          key: const ValueKey<String>('scheduleLength'),
          controller: _length,
          focusNode: _lengthFocus,
          keyboardType: TextInputType.number,
          // Folds ٠-٩ and ۰-۹ to 0-9 and «٫» to «.» one to one and touches nothing else: it keeps every other character as typed, never refuses a key, never
          // returns what the box held, and keeps the selection and an open composition. The milestone amount box's formatter does exactly that (the digits guard's
          // CONVERTERS), so it is the one used; the reader (`readScheduleLength`) says what the folded text means.
          inputFormatters: const <TextInputFormatter>[MilestoneAmountFormatter()],
          textDirection: TextDirection.ltr,
          textAlign: TextAlign.right,
          // `readOnly`, not `enabled`: the box keeps its look and its text while the send is in flight.
          readOnly: _sending,
          onChanged: _onLength,
          decoration: InputDecoration(
            labelText: kScheduleLengthField,
            suffixText: 'يوم',
            errorText: _lengthNamed ? kScheduleLengthNamedSentence : null,
            errorMaxLines: 3,
            filled: true,
            fillColor: Colors.white,
            border: OutlineInputBorder(borderRadius: BorderRadius.circular(10.r), borderSide: BorderSide.none),
          ),
        ),
        // The length is said once, by the field above (the number and «يوم»): the «المدة: N يومًا» line that stood here said it twice. Its
        // gap was also the room the message field's floating label (the same half-height rise) needed once a message is typed.
        SizedBox(height: 10.h + 8 * MediaQuery.textScalerOf(context).scale(1)),
        OfferMessageField(
            key: const ValueKey<String>('scheduleMessageField'),
            controller: _note,
            hint: kScheduleMessageField,
            readOnly: _sending,
            onChanged: () => setState(_forgetFoot)),
        if (widget.asContractor && _stages.isNotEmpty) ...<Widget>[
          SizedBox(height: 10.h),
          Row(children: <Widget>[
            Expanded(child: Text(kScheduleStagesHeading, key: const ValueKey<String>('scheduleStagesHeading'), style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.bold))),
            TextButton(
              key: const ValueKey<String>('scheduleStagesAuto'),
              onPressed: _sending || !hasPeriod ? null : _autoStages,
              child: Text(kScheduleStagesAuto, style: TextStyle(fontSize: 11.r)),
            ),
          ]),
          for (int i = 0; i < _stages.length; i++) _stageRow(i, hasPeriod, stageFault),
        ],
      ],
      button: SizedBox(
        height: 42.h,
        child: ElevatedButton(
          key: const ValueKey<String>('scheduleSend'),
          style: ElevatedButton.styleFrom(
            backgroundColor: MyStyles.c2,
            foregroundColor: Colors.white,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10.r)),
          ),
          onPressed: _canSend ? _send : null,
          child: _sending
              ? SizedBox(width: 18.r, height: 18.r, child: const CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
              : Text(kScheduleSend, style: TextStyle(fontSize: 13.r, fontWeight: FontWeight.bold)),
        ),
      ),
    );
  }

  Widget _stageRow(int i, bool hasPeriod, FitProblem? fault) {
    final MilestoneDay s = _stages[i];
    final String title = _offer.proposedStages.firstWhere((ProposedStage o) => o.id == s.key, orElse: () => ProposedStage(id: s.key, title: 'مرحلة')).title;
    final bool outside = hasPeriod && s.endsOn.isNotEmpty && (s.endsOn.compareTo(_startsOn) < 0 || s.endsOn.compareTo(_endsOn) > 0);
    return Padding(
      padding: EdgeInsets.only(top: 6.h),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: <Widget>[
        Text(title, key: ValueKey<String>('scheduleStageTitle-${s.key}'), style: TextStyle(fontSize: 12.r, color: Colors.black87)),
        SizedBox(height: 2.h),
        ScheduleDayField(
            key: ValueKey<String>('scheduleStage-${s.key}'),
            label: kScheduleEndField,
            day: s.endsOn,
            today: _today,
            red: outside || (fault?.keys.contains(s.key) ?? false),
            onTap: _sending || !hasPeriod ? null : () => _pickStage(i)),
        if (outside) Text(kScheduleStageOutside, style: TextStyle(fontSize: 11.5.r, color: kOfferSheetRed)),
      ]),
    );
  }
}

// ---------------------------------------------------------------------------------------------------------------------------
// The answer sheet
// ---------------------------------------------------------------------------------------------------------------------------

class ScheduleAnswerSheet extends StatefulWidget {
  const ScheduleAnswerSheet({
    super.key,
    required this.usersCubit,
    required this.askedService,
    required this.application,
    required this.asContractor,
    required this.accepting,
    this.readAgain,
    this.trace,
  });

  final UsersCubit usersCubit;
  final AskedService askedService;
  final ServiceApplication application;
  final bool asContractor;
  final bool accepting;
  final ReadOffer? readAgain;
  final OfferDoorTrace? trace;

  @override
  State<ScheduleAnswerSheet> createState() => _AnswerState();
}

class _AnswerState extends State<ScheduleAnswerSheet> with OfferMeterWait<ScheduleAnswerSheet> {
  final TextEditingController _note = TextEditingController();
  late final int _opened;
  late final String _today;
  // The contractor who accepts a customer's proposal fits his milestones inside the new period first (S3). They are held in the frame the
  // acceptance will LEAVE, shifted by a lapsed start's delay, because that is what he reads and picks; [_stageDates] takes the shift off for the
  // send, as 0514's accept adds `delay` to every date it is given (`to_char((e.v->>'endsOn')::date + delay)`) (B review, M-2).
  late List<MilestoneDay> _stages;
  String? _error;
  bool _sending = false;

  ServiceApplication get _offer => widget.application;
  // The proposal this sheet was opened over, kept: a landed answer joins the offer's rows (the cubit mirrors it) while the sheet is closing.
  late final ScheduleRound _proposal;
  // The dates an acceptance leaves (after any shift); a refusal moves nothing: the proposal's own, shift 0.
  late final ({String startsOn, String endsOn, int shift}) _frame;
  bool get _fits => widget.accepting && widget.asContractor && _offer.proposedStages.isNotEmpty;

  @override
  void initState() {
    super.initState();
    _opened = _offer.scheduleRead;
    _proposal = _offer.latestSchedule!;
    _today = riyadhToday();
    _frame = widget.accepting
        ? scheduleAcceptedDates(_offer, _proposal, today: _today)
        : (startsOn: _proposal.startsOn, endsOn: _proposal.endsOn, shift: 0);
    _stages = _fits ? fitMilestoneDates(offerMilestoneDays(_offer), _offer.startsOn, _offer.endsOn, _frame.startsOn, _frame.endsOn) : const <MilestoneDay>[];
  }

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  /// What the door is sent: the milestones as they sit inside the PROPOSAL's own dates, the lapsed start's shift taken off (the door adds it).
  List<StageDate> get _stageDates => <StageDate>[
        for (final MilestoneDay s in _stages) StageDate(s.key, s.endsOn.isEmpty ? '' : quoteDayPlus(s.endsOn, -_frame.shift)),
      ];

  String _titleOf(String key) => _offer.proposedStages.firstWhere((ProposedStage o) => o.id == key, orElse: () => ProposedStage(id: key, title: 'مرحلة')).title;

  FitProblem? get _fitProblem => _fits
      ? scheduleFitProblem(
          startsOn: _frame.startsOn,
          endsOn: _frame.endsOn,
          stageDates: <StageDate>[for (final MilestoneDay s in _stages) StageDate(s.key, s.endsOn)],
          titles: <String, String>{for (final ProposedStage o in _offer.proposedStages) o.id: o.title},
        )
      : null;

  String get _door => widget.accepting ? 'scheduleAccept' : 'scheduleRefuse';

  String _body() => '${_note.text.trim()}|${_stages.map((MilestoneDay s) => '${s.key}=${s.endsOn}').join(',')}';

  bool get _stuck => widget.usersCubit.offerRefusals.isStuck(_door, _offer.quoteKey, body: _body(), state: scheduleStateFingerprint(_offer));

  bool get _canSend => !_sending && !metered && !_stuck && _fitProblem == null;

  Future<void> _pickStage(int i) async {
    final String? day = await pickScheduleDay(context, initial: _stages[i].endsOn, first: _frame.startsOn, last: _frame.endsOn, help: 'تاريخ انتهاء المرحلة');
    if (day == null || !mounted) return;
    setState(() => _stages = <MilestoneDay>[for (int k = 0; k < _stages.length; k++) k == i ? (key: _stages[k].key, endsOn: day) : _stages[k]]);
  }

  Future<void> _send() async {
    if (!_canSend) return;
    if (codePointCount(_note.text.trim()) > 280) {
      setState(() => _error = 'الرسالة أطول من 280 حرفًا');
      return;
    }
    setState(() {
      _sending = true;
      _error = null;
    });
    final String body = _body();
    final String state = scheduleStateFingerprint(_offer);
    final ScheduleKind kind = widget.accepting ? ScheduleKind.accepted : ScheduleKind.refused;
    final OfferDoorResult r = await runOfferDoor(
      door: () async =>
          await widget.usersCubit.fileScheduleMove(
            askedService: widget.askedService,
            application: _offer,
            draft: ScheduleDraft(kind: kind, stageDates: _fits ? _stageDates : null, note: _note.text, seenRounds: _opened),
          ) !=
          null,
      failure: () => widget.usersCubit.lastQuoteFailureDetail,
      readFresh: widget.readAgain ?? () async => null,
      sentEvidence: (ServiceApplication fresh) =>
          scheduleSentEvidence(fresh, opened: _opened, by: widget.asContractor ? RoundBy.contractor : RoundBy.customer, kind: kind),
      otherwise: kScheduleAnswerFailed,
    );
    if (!mounted) return;
    if (settleOfferSheet(context, r,
        memory: widget.usersCubit.offerRefusals, door: _door, quote: _offer.quoteKey, body: body, state: state, trace: widget.trace)) {
      return;
    }
    setState(() {
      _sending = false;
      _error = r.sentence;
    });
    if (r.wait) startMeterWait();
  }

  @override
  Widget build(BuildContext context) {
    final ScheduleRound p = _proposal;
    final int shift = _frame.shift;
    final String who = p.by == RoundBy.customer ? 'العميل' : 'المقاول';
    final FitProblem? fit = _fitProblem;
    return offerSheetFrame(
      context,
      title: widget.accepting ? kScheduleAcceptTitle : kScheduleRefuseTitle,
      line: 'اقترح $who موعدًا جديدًا',
      error: _error ?? fit?.sentence,
      stuck: _stuck,
      // A refusal that ends the talk says so; an acceptance is final and says nothing of the kind.
      lastMove: widget.accepting ? null : scheduleLastRefusalLine(rows: _opened),
      children: <Widget>[
        ScheduleCompare(offer: _offer, proposal: p, today: _today, stages: !_fits, shift: shift),
        if (p.note.isNotEmpty)
          Container(
            key: const ValueKey<String>('scheduleProposalNote'),
            width: double.infinity,
            margin: EdgeInsets.only(top: 8.h),
            padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 6.h),
            decoration: BoxDecoration(
              color: AppTheme.surface,
              borderRadius: BorderRadius.circular(10.r),
              border: BorderDirectional(start: BorderSide(color: AppTheme.accent.withValues(alpha: 0.5), width: 2.5)),
            ),
            child: Text('«${p.note}»', style: TextStyle(fontSize: 11.5.r, height: 1.5, color: AppTheme.textSecondary)),
          ),
        if (shift > 0) ...<Widget>[
          SizedBox(height: 8.h),
          Text(scheduleShiftHint(shift), key: const ValueKey<String>('scheduleShiftHint'), style: TextStyle(fontSize: 11.5.r, color: kOfferSheetAmber, height: 1.5)),
          Text('$kScheduleResultLabel: ${quotePeriodLabel(_frame.startsOn, _frame.endsOn, today: _today)}',
              key: const ValueKey<String>('scheduleShiftResult'), style: TextStyle(fontSize: 11.5.r, color: kOfferSheetAmber, fontWeight: FontWeight.w700)),
        ],
        SizedBox(height: 10.h),
        OfferMessageField(
            key: const ValueKey<String>('scheduleAnswerField'),
            controller: _note,
            hint: widget.accepting ? kAcceptMessageField : kDeclineReasonField,
            onChanged: () => setState(() {})),
        if (_fits) ...<Widget>[
          SizedBox(height: 10.h),
          Text(kScheduleFitHeading, key: const ValueKey<String>('scheduleFitHeading'), style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.bold)),
          for (int i = 0; i < _stages.length; i++) _fitRow(i, fit),
        ],
      ],
      button: SizedBox(
        height: 42.h,
        child: ElevatedButton(
          key: const ValueKey<String>('scheduleAnswerSend'),
          style: ElevatedButton.styleFrom(
            backgroundColor: widget.accepting ? MyStyles.c2 : kOfferSheetRed,
            foregroundColor: Colors.white,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10.r)),
          ),
          onPressed: _canSend ? _send : null,
          child: _sending
              ? SizedBox(width: 18.r, height: 18.r, child: const CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
              : Text(widget.accepting ? kScheduleAcceptTitle : kScheduleRefuseTitle, style: TextStyle(fontSize: 13.r, fontWeight: FontWeight.bold)),
        ),
      ),
    );
  }

  /// One milestone of the fit: its name, the new day (red when it is the one the rules fault), and the day it ends NOW beside it (L-5).
  Widget _fitRow(int i, FitProblem? fit) {
    final MilestoneDay m = _stages[i];
    final String was = _offer.proposedStages.firstWhere((ProposedStage o) => o.id == m.key, orElse: () => ProposedStage(id: m.key, title: 'مرحلة')).endsOn;
    return Padding(
      padding: EdgeInsets.only(top: 6.h),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: <Widget>[
        Text(_titleOf(m.key), style: TextStyle(fontSize: 12.r, color: Colors.black87)),
        SizedBox(height: 2.h),
        ScheduleDayField(
            key: ValueKey<String>('scheduleFit-${m.key}'),
            label: kScheduleEndField,
            day: m.endsOn,
            today: _today,
            red: fit?.keys.contains(m.key) ?? false,
            onTap: _sending ? null : () => _pickStage(i)),
        if (was.isNotEmpty)
          Padding(
            padding: EdgeInsets.only(top: 2.h),
            child: Text('كان ${quoteDayLabel(was, today: _today)}',
                key: ValueKey<String>('scheduleFitWas-${m.key}'), style: TextStyle(fontSize: 11.r, color: Colors.black45)),
          ),
      ]),
    );
  }
}
