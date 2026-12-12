// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// THE MILESTONES' SHEETS (design D; F1, the phone's pick, 18 Nov 2026): the add and edit sheet — a title, details, two days and an
// amount — and the reason a «no» carries. Each sends through the call it is given, so a refusal is said where it belongs (under its
// input, or at the foot of the sheet) and the sheet stays open with what was typed; each answers the page the send answered, or
// null when it was closed without sending. Every bound is the door's, counted as the door counts it: in CODE POINTS (0481).
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/amount_box_text.dart';
import '../../../data/api/milestones_api.dart';
import '../../../data/form_number_text.dart' show NumberBoxKind, NumberTextProblem, asciiNumber, numberBoxSentence;
import '../../../data/models/project_milestones.dart';
import '../../../data/riyadh_time.dart' show riyadhDate;
import '../../../data/text_cut.dart';
import '../../../styles/app_theme.dart';
import '../notifications/arabic_relative_time.dart' show arabicMonth;
import '../quotes/price_talk_sheets.dart' show priceLabelOf;
import '../quotes/step_comment.dart' show isolatedPersonName;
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
      'المبلغ: ${priceLabelOf(to.amount)} بدلًا من ${priceLabelOf(was.amount)}',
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

/// The confirmer's warning (C-a): final, then the milestone not done, as it stands on [page]; and, with the [agreedPrice] known,
/// how the agreed milestones stand against it (E8).
String closeAnswerWarning(ProjectMilestones page, {num? agreedPrice}) {
  const String sure = 'إغلاق المشروع نهائي ولا يمكن التراجع عنه.';
  final String? open = unfinishedMilestoneLine(page);
  final String? money = closeMoneyLine(page, agreedPrice);
  return <String>[sure, if (open != null) open, if (money != null) money].join(' ');
}

/// The second question before a close is accepted, on the page and in the chat: true to close. [page] is the hire's page as read
/// just now, so the milestone it names is the one not done now.
Future<bool> confirmCloseAnswer(BuildContext context, {required ProjectMilestones page, num? agreedPrice}) => confirmMilestoneStep(
      context,
      title: 'تأكيد الإغلاق',
      body: closeAnswerWarning(page, agreedPrice: agreedPrice),
      yes: 'إغلاق المشروع',
      danger: true,
    );

// E2E E8 (12 Dec 2026; the owner's option a, warn only): the milestones could add up to more, or less, than the price the customer
// accepted, and nothing said so: a stage of 9,000 ريال was asked on a deal of 6,100, and a project closed with 2,500 of its 6,100 in
// any stage. Nothing is refused for it; each place a sum is made or ended says how it stands against the price.

/// The agreed milestones' amounts (agreed and done, never one still proposed), added in whole halalas: [except] left out (the
/// milestone a change would replace).
int agreedMilestoneHalalas(Iterable<ProjectMilestone> milestones, {String? except}) {
  int halalas = 0;
  for (final ProjectMilestone m in milestones) {
    if (m.state == MilestoneState.proposed || m.id == except) continue;
    halalas += (m.values.amount * 100).round();
  }
  return halalas;
}

/// How [sumHalalas] of agreed milestones stands against [price]: «3,600 ريال من السعر المتفق عليه خارج المراحل», «المراحل تتجاوز
/// السعر المتفق عليه بـ 2,900 ريال», or null when they match or no price is known.
String? milestonesAgainstPriceLine(int sumHalalas, num? price) {
  if (price == null) return null;
  final int gap = (price * 100).round() - sumHalalas;
  if (gap == 0) return null;
  return gap > 0
      ? '${priceLabelOf(gap / 100)} من السعر المتفق عليه خارج المراحل'
      : 'المراحل تتجاوز السعر المتفق عليه بـ ${priceLabelOf(-gap / 100)}';
}

/// The agreed sum if one more milestone of [amount] were agreed beside [othersHalalas], when that passes [price]; null otherwise.
/// [lead] opens the sentence: «مع هذه المرحلة» in the sheet, «إذا قبلتها» on the request.
String? milestoneOverPriceLine(int othersHalalas, num amount, num? price, {required String lead}) {
  if (price == null) return null;
  final int sum = othersHalalas + (amount * 100).round();
  if (sum <= (price * 100).round()) return null;
  return '$lead يصبح مجموع المراحل ${priceLabelOf(sum / 100)}، أكثر من السعر المتفق عليه ${priceLabelOf(price)}';
}

/// What the two close questions add about the money, with stages agreed and a price known: the part of the price outside them, or
/// how far they pass it. Null with no agreed stage (the asker's question already says none was recorded) or no price.
String? closeMoneyLine(ProjectMilestones page, num? agreedPrice) {
  if (!page.milestones.any((ProjectMilestone m) => m.state != MilestoneState.proposed)) return null;
  final String? line = milestonesAgainstPriceLine(agreedMilestoneHalalas(page.milestones), agreedPrice);
  return line == null ? null : '$line.';
}

/// E2E E9 (12 Dec 2026): «تم الإنجاز» asked, or answered, before the milestone's first day: a soft line, never a refusal (the other
/// side still confirms). «لم يبدأ موعد هذه المرحلة بعد: تبدأ 20 ديسمبر»; null from its first day on.
String? milestoneNotStartedLine(MilestoneValues v, {required DateTime today}) {
  if (!v.startsOn.isAfter(today)) return null;
  final DateTime d = v.startsOn;
  return 'لم يبدأ موعد هذه المرحلة بعد: تبدأ ${d.day} ${arabicMonth(d.month)}${d.year == today.year ? '' : ' ${d.year}'}';
}

/// E2E E9 (12 Dec 2026): a new milestone's start before today (the picker greys those days out; this is said only for a sheet left
/// open past midnight).
const String kMilestonePastStart = 'اختر تاريخ بداية من اليوم أو بعده';

/// What the add and edit sheet is for: a new milestone, my own proposal revised in place, or a change asked of an agreed one.
enum MilestoneSheetMode { add, revise, change }

/// Opens the add or edit sheet over [context]. [initial] fills it (an edit); [send] is the step; answers its page, or null.
/// [agreedPrice] and [othersHalalas] (the agreed milestones' sum beside this one) let the sheet say when this milestone would take
/// the sum past the price (E8); with no price it says nothing.
Future<ProjectMilestones?> showMilestoneSheet(
  BuildContext context, {
  required MilestoneSheetMode mode,
  required String otherName,
  MilestoneValues? initial,
  required Future<ProjectMilestones> Function(MilestoneValues values) send,
  DateTime Function()? clock,
  num? agreedPrice,
  int othersHalalas = 0,
}) =>
    showModalBottomSheet<ProjectMilestones>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: Colors.white,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(20.r))),
      builder: (_) => MilestoneSheet(
          mode: mode, otherName: otherName, initial: initial, send: send, clock: clock, agreedPrice: agreedPrice, othersHalalas: othersHalalas),
    );

class MilestoneSheet extends StatefulWidget {
  const MilestoneSheet({
    super.key,
    required this.mode,
    required this.otherName,
    this.initial,
    required this.send,
    this.clock,
    this.agreedPrice,
    this.othersHalalas = 0,
  });

  final MilestoneSheetMode mode;
  final String otherName;
  final MilestoneValues? initial;
  final Future<ProjectMilestones> Function(MilestoneValues values) send;
  final DateTime Function()? clock;

  /// The price the customer accepted, null with none known (E8).
  final num? agreedPrice;

  /// The agreed milestones' sum in halalas, this one left out (a change replaces it).
  final int othersHalalas;

  @override
  State<MilestoneSheet> createState() => _MilestoneSheetState();
}

/// The amount box's keyboard half (offrw MONEY B2, 5 Dec 2026; the owner, first-hand, 4 Dec: «1-a», «4-yes approved»: every money field keeps what it cannot
/// read, shows its message, and does not send). It folds the digits of every script (٠-٩, ۰-۹) and the Arabic decimal mark «٫» to 0-9 and «.» ONE TO ONE, so the
/// caret, the selection and an open composition stay where they were, and touches nothing else: a mark, a letter, a unit word, an invisible mark stay as typed.
/// It never regroups (so a paste over a written or selected amount is never read as a new number), never returns `oldValue` and never refuses a key: no length
/// limit, no digit cap, no shape. What the text MEANS is [milestoneAmountOf]'s and [milestoneAmountSentence]'s, on goods' reader, and the sheet names a text
/// it cannot read under the box and does not send it.
class MilestoneAmountFormatter extends TextInputFormatter {
  const MilestoneAmountFormatter();

  @override
  TextEditingValue formatEditUpdate(TextEditingValue oldValue, TextEditingValue newValue) {
    final String folded = asciiNumber(newValue.text);
    return folded == newValue.text ? newValue : newValue.copyWith(text: folded);
  }
}

/// The amount [text] says, in riyals, halalas kept («4500.5», «4,500.50», «٤٥٠٠٫٥», «SAR 4,500.00»); null for none: a blank box, a text the reader cannot send as the
/// number it looks like («4,5», «10.000», «1.000.000»), a text that is no number, and a number above [kMilestoneAmountMax]. A thin call on [readAmountBox], so the
/// box, its sentence and the send cannot disagree.
num? milestoneAmountOf(String text) {
  final AmountBoxReading reading = readAmountBox(text, NumberBoxKind.money, max: kMilestoneAmountMax);
  return reading.state == AmountBoxState.readable ? reading.value : null;
}

/// The sentence for a text goods' reader NAMED, one per problem, the owner's words (4 Dec 2026; the sentence table, row 5), goods' own (`numberBoxSentence`, the
/// money kind): a mark that is no clean grouping, or one a money box does not accept ([NumberTextProblem.mark]); a second point ([NumberTextProblem.point]); a
/// third decimal ([NumberTextProblem.thousandDot]). [NumberTextProblem.fraction] is a whole-number box's and [NumberTextProblem.trailingZero] a measure box's: a money
/// box cannot have them, and if goods' reader ever gave one it says the mark's sentence. So does a lone point, which no problem names (null).
String milestoneProblemSentence(NumberTextProblem? problem) => switch (problem) {
      NumberTextProblem.point => numberBoxSentence(NumberTextProblem.point, NumberBoxKind.money)!,
      NumberTextProblem.thousandDot => numberBoxSentence(NumberTextProblem.thousandDot, NumberBoxKind.money)!,
      NumberTextProblem.mark ||
      NumberTextProblem.fraction ||
      NumberTextProblem.trailingZero ||
      null =>
        numberBoxSentence(NumberTextProblem.mark, NumberBoxKind.money)!,
    };

/// The one sentence the amount box says for [text], null where it has none to say (blank, or a number it can send): a named text says its problem's sentence
/// ([milestoneProblemSentence]), a text that is no number says «اكتب المبلغ بالأرقام فقط», and a number above [kMilestoneAmountMax] says the sentence the door
/// ships (`bad_amount`, «اكتب مبلغًا من 0 إلى 100,000,000 ريال»). It is the box's `errorText` as the person types and at the send, in the same slot as any other
/// refusal of the amount, so the box never shows two.
String? milestoneAmountSentence(String text) {
  final AmountBoxFinding found = readAmountBoxWhy(text, NumberBoxKind.money, max: kMilestoneAmountMax);
  return switch (found.state) {
    AmountBoxState.empty || AmountBoxState.readable => null,
    AmountBoxState.named => milestoneProblemSentence(found.problem),
    AmountBoxState.notNumber => kAmountNotNumberSentence,
    AmountBoxState.overRange => kMilestoneFieldMessages['bad_amount']!,
  };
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

  String get _note {
    final String who = isolatedPersonName(widget.otherName);
    return switch (widget.mode) {
      MilestoneSheetMode.add => 'لا تُسجّل المرحلة إلا بموافقة $who.',
      MilestoneSheetMode.revise => 'تبقى المرحلة بانتظار موافقة $who.',
      MilestoneSheetMode.change => 'يبقى الحالي ساريًا حتى موافقة $who على التعديل.',
    };
  }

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
    } else if (widget.mode == MilestoneSheetMode.add && starts.isBefore(_today)) {
      // E9: the picker offers no day before today for a new milestone; a sheet left open past midnight is told so here.
      errors['dates'] = kMilestonePastStart;
    } else if (starts.isBefore(_today.subtract(const Duration(days: kMilestoneDaysAway - 10))) ||
        ends.isAfter(_today.add(const Duration(days: kMilestoneDaysAway - 10)))) {
      errors['dates'] = kMilestoneFieldMessages['bad_dates']!;
    }
    // A text the box cannot read has no amount (named, no number, over the door's bound) and says its own sentence, the one already under the box; a blank box
    // says the door's («اكتب مبلغًا من 0 إلى …»). Nothing named is ever sent.
    final num? amount = milestoneAmountOf(_amount.text);
    if (amount == null) errors['amount'] = milestoneAmountSentence(_amount.text) ?? kMilestoneFieldMessages['bad_amount']!;
    setState(() {
      _errors = errors;
      _failure = null;
    });
    if (errors.isNotEmpty) return null;
    return MilestoneValues(title: title, details: details, startsOn: starts!, endsOn: ends!, amount: amount!);
  }

  /// The amount box's sentence as the person types: the sentence for what the box holds now, or none. It goes into the SAME slot every other refusal of the amount
  /// uses (`_errors['amount']`), replacing whatever stood there, so one sentence is in view and a stale one never outlives the text it was about.
  void _onAmountChanged(String text) {
    final String? said = milestoneAmountSentence(text);
    setState(() {
      final Map<String, String> errors = Map<String, String>.of(_errors);
      if (said == null) {
        errors.remove('amount');
      } else {
        errors['amount'] = said;
      }
      _errors = errors;
      _failure = null;
    });
  }

  /// An edit of the title or of the details (offrw MONEY B2b): the refusal the send said about that input goes with the text it was about, and so does the foot line
  /// («لم تغيّر شيئًا في المرحلة», a 409's), which was about the values that were sent. No live check of the title or the details: the next send says their sentences.
  void _onTextChanged(String input) {
    setState(() {
      _errors = Map<String, String>.of(_errors)..remove(input);
      _failure = null;
    });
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

  /// E8: the line when the amount typed would take the agreed milestones past the price; null for none, a text it cannot read, or no
  /// price. A proposal becomes one of the agreed ones once the other side accepts it, so it is counted as if it were.
  String? _overPrice() {
    final num? amount = milestoneAmountOf(_amount.text);
    if (amount == null) return null;
    return milestoneOverPriceLine(widget.othersHalalas, amount, widget.agreedPrice, lead: 'مع هذه المرحلة');
  }

  /// The server's field ('title', 'details', 'dates', 'endsOn', 'amount') as the sheet's input.
  static String _inputOf(String field) => switch (field) { 'endsOn' || 'dates' => 'dates', _ => field };

  Future<void> _pick({required bool start}) async {
    final DateTime today = _today;
    // E9: a new milestone starts today or later, so the days before today are greyed out. An edit keeps the day it already has
    // within reach (an agreed milestone may have started already), and no earlier one than that or today.
    final DateTime? own = widget.mode == MilestoneSheetMode.add ? null : (start ? widget.initial?.startsOn : widget.initial?.endsOn);
    final DateTime first = own != null && own.isBefore(today) ? own : today;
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
      _failure = null;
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
              // Held while the send is in flight, as the day buttons are: an edit made then would be refused or answered about the text that was sent (offrw MONEY B2b, fix round 1).
              readOnly: _sending,
              inputFormatters: const <TextInputFormatter>[CodePointLimit(kMilestoneTitleMax)],
              onChanged: (_) => _onTextChanged('title'),
              textInputAction: TextInputAction.next,
              decoration: _decoration('مثال: التبليط', _errors['title']),
            ),
            SizedBox(height: 12.h),
            Text('التفاصيل (اختياري)', style: label),
            SizedBox(height: 6.h),
            TextField(
              key: const ValueKey<String>('milestoneDetails'),
              controller: _details,
              readOnly: _sending,
              inputFormatters: const <TextInputFormatter>[CodePointLimit(kMilestoneDetailsMax)],
              onChanged: (_) => _onTextChanged('details'),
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
              readOnly: _sending,
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              inputFormatters: const <TextInputFormatter>[MilestoneAmountFormatter()],
              onChanged: _onAmountChanged,
              textDirection: TextDirection.ltr,
              decoration: _decoration('0', _errors['amount']),
            ),
            // E8: a soft line, never a refusal: the milestone is still sent if the person goes on.
            if (_overPrice() case final String over) ...<Widget>[
              SizedBox(height: 6.h),
              Text(over,
                  key: const ValueKey<String>('milestoneOverPrice'),
                  style: TextStyle(fontSize: 12.r, height: 1.5, color: kMilestoneAmberInk, fontWeight: FontWeight.w600)),
            ],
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
            Text('يصل السبب إلى ${isolatedPersonName(widget.otherName)} مع الرفض.', style: TextStyle(fontSize: 12.r, color: AppTheme.textSecondary)),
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
