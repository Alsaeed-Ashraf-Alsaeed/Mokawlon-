// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// «تقديم عرض سعر» — the contractor's offer sheet (the owner, 20 Nov 2026, first-hand: «the user has three choices for the price
// 1-the total price of the project 2-the price as a combination of the milestone , this should be a toggel in the top … first
// section is money second section is the perid the user should pick the staring date and the end date , then the miles stones
// the milestones should be the name the price and the end date … pricing constraints toggel now remove it … last section is the
// messgae»; and on 21 Nov, «3-yes» to an optional warranty line). The plan: .git/mokawlon-2a/phone/PLAN-offer-form.md §1, §2,
// §14.9-§14.11, §15, §16. The server's half is 0501 (the terms, checked by name) and 0503 (the hire lays the milestones on these
// dates).
//
// Sections, in order: «السعر» (one choice at the top: «سعر إجمالي» or «سعر بالبنود», and the contractor's own lines), «مدة
// التنفيذ» (a start and an end day), «المراحل (اختياري)» (a name, a price and an end day each), «الضمان (اختياري)», «رسالتك
// للعميل». Gone: «شروط السعر», «طريقة العرض», the four fixed cost fields, the days field, a milestone's description and days.
import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/amount_box_text.dart';
import '../../../data/arabic_amount_words.dart' show riyalsInWords;
import '../../../data/api/api_messages.dart' show writeFailureText;
import '../../../data/form_number_text.dart' show NumberBoxKind;
import '../../../data/models/asked_service_model.dart';
import '../../../data/models/my_offer.dart';
import '../../../data/models/service_application_model.dart';
import '../../../data/properties/board_filters.dart' show groupDigits;
import '../home/home_dialogs.dart' show showConfirmDialog;
import '../number_box_fit.dart'
    show NumberBoxFit, kNumberBoxCaret, numberBoxFloor, numberBoxInputStyle, numberBoxTextWidth, widestLegalNumberText, widestOfItsShape;
import '../project_card.dart' show projectPriceSentence, projectStartWindow;
import '../../../data/money_format.dart';
import '../request/budget_chip.dart' show BudgetVerdictPill, BudgetVerdictWords, budgetVerdictOf;
import 'offer_door_run.dart';
import 'quote_message_limit.dart';
import 'offer_path.dart' show kSetDatesNotifies, offerLengthLine;
import 'offer_standing.dart' show kCannotSplitLine, suggestSplit;
import 'price_talk_sheets.dart' show kOfferSheetAmber, kPriceConfirmNoTakeBack, kPriceConfirmSend, priceFigureOf, priceLabelOf;
import 'schedule_sheets.dart' show kScheduleConfirmNoTakeBack;
import 'quote_terms.dart';
import 'riyal_amount_box.dart';
import 'set_price.dart';
import '../../../styles/app_theme.dart';
import '../../../styles/my_style.dart';

/// How long the ✓ and «تم إرسال عرضك» stay on the sheet before it closes.
const Duration kQuoteSentHold = Duration(milliseconds: 1300);

/// A new milestone's id: one no milestone on the list carries.
///
/// Minted from the largest `p<n>` in use, never from the list's length — after «p2» is removed from p1, p2, p3 the length says
/// «p3», which is still there. Two milestones with one id are one key twice, and the API refuses the whole save for it (0303
/// `duplicate_stage`) with a sentence the contractor could not act on: the ids are never shown. An id of another shape (one a
/// quote was filed with elsewhere) never matches `p<n>`, so it cannot collide with the next one.
String nextStageId(List<ProposedStage> stages) {
  int top = 0;
  for (final ProposedStage s in stages) {
    final Match? m = RegExp(r'^p(\d+)$').firstMatch(s.id);
    final int n = m == null ? 0 : int.parse(m.group(1)!);
    if (n > top) top = n;
  }
  return 'p${top + 1}';
}

/// What the milestones cost, added up: the live line under them, and the check that they equal the price.
num stagesTotal(List<ProposedStage> stages) => stages.fold<num>(0, (num n, ProposedStage s) => n + s.amount);

/// Whether the price lines and the typed total disagree by more than a riyal: the question «إرسال العرض» asks before such an
/// offer goes, in «سعر إجمالي». One rule for the line and the question.
bool breakdownDisagrees(num parts, num stated) => parts > 0 && stated > 0 && (parts - stated).abs() > 1;

/// The question asked before an offer whose lines do not add up to its total is sent — asked, not refused: a round total over
/// an itemised estimate is an honest offer (the plan, §1.1).
const String kBreakdownMismatchTitle = 'مجموع البنود لا يساوي المبلغ المعلن';
const String kBreakdownSendAnyway = 'إرسال كما هو';
const String kBreakdownEdit = 'تعديل';
String breakdownMismatchText(num parts, num stated) =>
    'مجموع البنود ${formatAmount(parts)} ريال، والمبلغ المعلن ${formatAmount(stated)} ريال. سيرى العميل هذا الفرق في عرضك.';

/// The names a line can be added by with one tap (the plan, §1.4b item 8).
const List<String> kQuickLineNames = <String>['المصنعية', 'المواد', 'المعدات', 'النقل', 'التصاريح'];

/// The two rows a new offer opens with: NAMES, not hints (§14.9), editable and removable; a row left without an amount is not a
/// line and is not sent.
const List<String> kFirstLineNames = <String>['المصنعية', 'المواد'];

// The days the sheet reads and writes (Riyadh calendar days, YYYY-MM-DD) are quote_terms.dart's, shared with every card.

// ---------------------------------------------------------------------------------------------------------------------------
// What the sheet holds, and what «إرسال العرض» checks
// ---------------------------------------------------------------------------------------------------------------------------

/// The TEXT of every box of riyals that holds what it cannot read, kept in the draft beside the numbers (offrw MONEY B1a, D9; the owner, 4 Dec
/// 2026, «1-a»: a box keeps what it cannot read, names it, and does not send). The number a box gives the sheet is 0 then, and a draft that
/// kept only that 0 would bring the box back EMPTY, and an empty total is a valid, priceless offer: the text typed as «10.5» would come back as a
/// price the person never meant to leave out. The state is never stored (the restore reads each text again); only the text is.
///
/// Every box is kept, on screen or not: a named total that «سعر بالبنود» hides comes back when the person switches back. The rows are keyed by their
/// place on the list (a part) and by their id (a milestone); these are NOT part of the wire shapes ([QuotePriceLine.toJson], [ProposedStage.toJson]).
class QuoteNamedTexts {
  const QuoteNamedTexts({this.total, this.lines = const <int, String>{}, this.stages = const <String, String>{}});

  /// The total's text, or null when its box reads (or is blank).
  final String? total;

  /// A part's text by its index in `lines`.
  final Map<int, String> lines;

  /// A milestone's text by its id.
  final Map<String, String> stages;

  bool get isEmpty => total == null && lines.isEmpty && stages.isEmpty;

  Map<String, dynamic> toJson() => <String, dynamic>{
        if (total != null) 'total': total,
        if (lines.isNotEmpty) 'lines': <String, String>{for (final MapEntry<int, String> e in lines.entries) '${e.key}': e.value},
        if (stages.isNotEmpty) 'stages': <String, String>{...stages},
      };

  /// [toJson] read back; null for anything malformed (not a map, a value that is not text, a part key that is not an index of a part the draft has,
  /// a milestone key that is not the id of one the draft has): the caller then reads no draft at all, never one half read. A key unknown to this
  /// build at the top is ignored.
  static QuoteNamedTexts? fromJson(Object? json, {required int lineCount, required Set<String> stageIds}) {
    if (json is! Map) return null;
    String? total;
    if (json.containsKey('total')) {
      final Object? t = json['total'];
      if (t is! String) return null;
      total = t;
    }
    final Map<int, String> lines = <int, String>{};
    if (json.containsKey('lines')) {
      final Object? raw = json['lines'];
      if (raw is! Map) return null;
      for (final MapEntry<dynamic, dynamic> e in raw.entries) {
        final Object? key = e.key, text = e.value;
        if (key is! String || text is! String || !RegExp(r'^(0|[1-9][0-9]{0,5})$').hasMatch(key)) return null;
        final int index = int.parse(key);
        if (index >= lineCount) return null;
        lines[index] = text;
      }
    }
    final Map<String, String> stages = <String, String>{};
    if (json.containsKey('stages')) {
      final Object? raw = json['stages'];
      if (raw is! Map) return null;
      for (final MapEntry<dynamic, dynamic> e in raw.entries) {
        final Object? key = e.key, text = e.value;
        if (key is! String || text is! String || !stageIds.contains(key)) return null;
        stages[key] = text;
      }
    }
    return QuoteNamedTexts(total: total, lines: lines, stages: stages);
  }
}

/// The sheet's values as one snapshot: what it opens on, and what it sends.
class QuoteSheetValues {
  const QuoteSheetValues({
    this.message = '',
    this.total = 0,
    this.mode = QuotePriceMode.total,
    this.lines = const <QuotePriceLine>[],
    this.startsOn = '',
    this.endsOn = '',
    this.stages = const <ProposedStage>[],
    this.warranty = '',
    this.named = const QuoteNamedTexts(),
  });

  final String message;

  /// The typed total, «سعر إجمالي»'s; 0 when it is left for after the visit.
  final num total;
  final QuotePriceMode mode;

  /// Every row as typed, an unpriced one included.
  final List<QuotePriceLine> lines;
  final String startsOn;
  final String endsOn;

  /// In end-date order, an undated one (an older offer's) last.
  final List<ProposedStage> stages;
  final String warranty;

  /// The text of every box of riyals that holds what it cannot read (its number above is 0): the draft keeps it, so the box comes back named and
  /// not empty. Empty when every box reads or is blank, and then it is not in [toJson] at all (a sheet that holds none is as it was).
  final QuoteNamedTexts named;

  /// The lines that go: the rows with an amount, their names trimmed. A pre-named row left empty is not a line.
  List<QuotePriceLine> get pricedLines => <QuotePriceLine>[
        for (final QuotePriceLine l in lines)
          if (l.amount > 0) QuotePriceLine(label: l.label.trim(), amount: l.amount),
      ];

  num get linesTotal => pricedLines.fold<num>(0, (num n, QuotePriceLine l) => n + l.amount);

  /// The price that is sent: «سعر بالبنود» is its lines added up; «سعر إجمالي» is what was typed.
  num get price => mode == QuotePriceMode.parts ? linesTotal : total;

  bool get hasPeriod => startsOn.isNotEmpty && endsOn.isNotEmpty;

  /// Every field as the sheet holds it, a row with no amount and a milestone with no name or end date included: the draft
  /// kept on the phone (quote_draft.dart), and one sheet compared with another.
  Map<String, dynamic> toJson() => <String, dynamic>{
        'message': message,
        'total': total,
        'mode': mode.name,
        'lines': <Map<String, dynamic>>[for (final QuotePriceLine l in lines) l.toJson()],
        'startsOn': startsOn,
        'endsOn': endsOn,
        'stages': <Map<String, dynamic>>[for (final ProposedStage s in stages) s.toJson()],
        'warranty': warranty,
        if (!named.isEmpty) 'named': named.toJson(),
      };

  /// [toJson] read back; null for anything else (a draft another build wrote in another shape, or a broken one), never a
  /// sheet half read. A milestone keeps an empty name (one added and not named yet), as the sheet held it.
  static QuoteSheetValues? fromJson(Object? json) {
    if (json is! Map) return null;
    String? text(Map<dynamic, dynamic> m, String k) => m[k] is String ? m[k] as String : null;
    // Any amount the fields can hold, one past the bounds included: the draft keeps what was typed, and «إرسال العرض» says
    // what is wrong with it.
    num? amount(Map<dynamic, dynamic> m, String k) {
      final Object? v = m[k];
      return v is num && v.isFinite && v >= 0 ? v : null;
    }

    final String? message = text(json, 'message'), startsOn = text(json, 'startsOn'), endsOn = text(json, 'endsOn');
    final String? warranty = text(json, 'warranty'), modeName = text(json, 'mode');
    final num? total = amount(json, 'total');
    final Object? rawLines = json['lines'], rawStages = json['stages'];
    if (message == null || startsOn == null || endsOn == null || warranty == null || total == null) return null;
    if (rawLines is! List || rawStages is! List) return null;
    if ((startsOn.isNotEmpty && quoteDay(startsOn).isEmpty) || (endsOn.isNotEmpty && quoteDay(endsOn).isEmpty)) return null;
    final QuotePriceMode? mode = QuotePriceMode.values.where((QuotePriceMode m) => m.name == modeName).firstOrNull;
    if (mode == null) return null;
    final List<QuotePriceLine> lines = <QuotePriceLine>[];
    for (final Object? l in rawLines) {
      if (l is! Map) return null;
      final String? label = text(l, 'label');
      final num? a = amount(l, 'amount');
      if (label == null || a == null) return null;
      lines.add(QuotePriceLine(label: label, amount: a));
    }
    final List<ProposedStage> stages = <ProposedStage>[];
    for (final Object? s in rawStages) {
      if (s is! Map) return null;
      final String? id = text(s, 'id'), title = text(s, 'title'), note = text(s, 'note'), end = text(s, 'endsOn');
      final num? a = amount(s, 'amount');
      final Object? days = s['durationDays'];
      if (id == null || id.isEmpty || title == null || note == null || end == null || a == null || days is! int) return null;
      if (end.isNotEmpty && quoteDay(end).isEmpty) return null;
      stages.add(ProposedStage(id: id, title: title, amount: a, durationDays: days, note: note, endsOn: end));
    }
    // A draft from before this key has none: read as before. One that has it and cannot be read is no draft.
    QuoteNamedTexts named = const QuoteNamedTexts();
    if (json.containsKey('named')) {
      final QuoteNamedTexts? read = QuoteNamedTexts.fromJson(json['named'], lineCount: lines.length, stageIds: <String>{for (final ProposedStage s in stages) s.id});
      if (read == null) return null;
      named = read;
    }
    return QuoteSheetValues(
      message: message,
      total: total,
      mode: mode,
      lines: lines,
      startsOn: startsOn,
      endsOn: endsOn,
      stages: stages,
      warranty: warranty,
      named: named,
    );
  }
}

/// How long after the last change the sheet hands its draft over to be kept, as the property form's
/// (`kDraftSaveAfter`); at once when the app goes to the background or the sheet closes.
const Duration kQuoteDraftSaveAfter = Duration(milliseconds: 600);

/// What the first send's sheet says about the offer once it is sent (offrw B2, plan §13.1 item 14, case CO42; the owner, 23 Nov
/// 2026: «the offer should be done once and the edit should be in the offer card only»). A plain line of the screen, not an
/// API message.
const String kQuoteSendOnceNote = 'بعد الإرسال لا يُعدَّل العرض إلا من مساره: سعر جديد، وتحديث التفاصيل';

/// The same line for an offer sent with NO price («السعر بعد المعاينة»): there is no «سعر جديد» on it until it has a price (the server's
/// `price_not_set`, the owner's Q13), and its way to one is «حدد السعر» (B-L-7).
const String kQuoteSendOnceNotePriceless = 'بعد الإرسال لا يُعدَّل العرض إلا من مساره: حدد السعر، وتحديث التفاصيل';

/// «السعر» of an offer that already has one, said under it in «حدد السعر»: it is not typed over here, and where a new price is possible at
/// all (a priced offer, pending, not agreed, under nineteen rounds: `canCounter`) it comes from «سعر جديد». An agreed offer or one whose
/// talk is over has no such door, so the sentence does not promise it (B-L-7).
String quoteStandingPriceCaption({required bool newPriceOpen}) =>
    newPriceOpen ? 'سعر العرض محدد من قبل ولا يتغير من هنا. أي سعر جديد يكون من «سعر جديد»' : 'سعر العرض محدد من قبل ولا يتغير من هنا';

/// The note over a sheet opened on its kept draft, and its button.
const String kQuoteDraftRestored = 'استعدنا مسودة عرضك غير المرسل';
const String kQuoteDraftDiscard = 'تجاهل';

/// What is wrong with the sheet, as the one sentence it shows — or null. In the plan's order (§2), the first that applies.
/// The server checks the same (0501's quote_terms_check), by name, and answers with the same words (api_messages.dart).
///
/// [datesChanged]: whether this save set or moved the period; a start that has passed is refused only then (§14.9), so an
/// offer whose work already began can still have its message or warranty edited.
///
/// [setting]: the sheet is «حدد السعر» (offrw B2): there is no message to ask for, what the offer is still owed is REQUIRED
/// (`set_price_required`, `period_incomplete`), and where the price STANDS ([standingPrice]) its price, its parts and its
/// milestones' amounts are not the sheet's to check: they are the offer's own and the server holds them to nothing here
/// (a period set on a priced offer is held only to the date rules, B4a).
String? quoteSheetProblem(QuoteSheetValues v,
    {required String today, required bool datesChanged, SetPriceNeeds? setting, num standingPrice = 0}) {
  final bool standing = setting != null && !setting.price;
  final num price = standing ? standingPrice : v.price;
  // The message in CODE POINTS, as the server counts it (500 at most, 10 at least): quote_message_limit.dart.
  if (setting == null) {
    final String? messageProblem = quoteMessageProblem(v.message);
    if (messageProblem != null) return messageProblem;
  }
  if (!standing) {
    for (final QuotePriceLine l in v.lines) {
      if (l.amount > 0 && l.label.trim().isEmpty) return 'اكتب اسمًا لكل بند';
      if (l.amount < 0 || l.amount > kMaxQuotePrice) return 'اكتب مبلغ كل بند بالأرقام';
    }
    if (v.mode == QuotePriceMode.parts && v.pricedLines.isEmpty) return 'أضف بندًا واحدًا على الأقل بسعره';
    if (v.mode == QuotePriceMode.total && v.pricedLines.isNotEmpty && v.total <= 0) {
      return 'اكتب السعر الإجمالي، أو اختر سعر بالبنود';
    }
    if (price < 0 || price > kMaxQuotePrice) {
      return v.mode == QuotePriceMode.parts ? 'مجموع البنود أكبر من الحد المسموح' : 'اكتب سعرًا صحيحًا بالأرقام';
    }
    if (setting != null && price <= 0) {
      return writeFailureText('set_price_required', otherwise: 'اكتب السعر الذي تحدده لهذا العرض');
    }
  }
  if (v.startsOn.isEmpty != v.endsOn.isEmpty || (setting != null && setting.period && !v.hasPeriod)) {
    return 'اختر تاريخ البدء وتاريخ الانتهاء معًا';
  }
  if (v.hasPeriod) {
    if (datesChanged && v.startsOn.compareTo(today) < 0) return 'تاريخ البدء مضى، اختر تاريخًا جديدًا';
    if (datesChanged && v.startsOn.compareTo(quoteDayPlus(today, 365)) > 0) return 'تاريخ البدء بعيد، اختر تاريخًا خلال سنة';
    if (v.endsOn.compareTo(v.startsOn) < 0) return 'تاريخ الانتهاء قبل تاريخ البدء';
    if (quotePeriodDays(v.startsOn, v.endsOn) > kMaxQuoteDurationDays) return 'المدة أطول من الحد المسموح';
  }
  if (v.stages.isNotEmpty) {
    if (price <= 0 || !v.hasPeriod) return 'حدد السعر والمدة لتبقى المراحل، أو احذفها';
    for (final ProposedStage s in v.stages) {
      if (s.title.trim().isEmpty) return 'اكتب اسمًا لكل مرحلة';
      if (!standing && (s.amount <= 0 || s.amount > kMaxQuotePrice)) return 'اكتب سعرًا لكل مرحلة';
      if (!s.hasEnd) return 'اختر تاريخ انتهاء كل مرحلة';
      if (s.endsOn.compareTo(v.startsOn) < 0 || s.endsOn.compareTo(v.endsOn) > 0) {
        return 'تاريخ انتهاء «${s.title.trim()}» خارج مدة التنفيذ';
      }
    }
    if (v.stages.map((ProposedStage s) => s.endsOn).toSet().length < v.stages.length) return 'لكل مرحلة تاريخ انتهاء مختلف';
    final num sum = stagesTotal(v.stages);
    if (!standing && (sum * 100).round() != (price * 100).round()) {
      return 'مجموع المراحل ${formatAmount(sum)} ريال والسعر الإجمالي ${formatAmount(price)} ريال: يجب أن يتساويا';
    }
  }
  return null;
}

/// The milestones in end-date order, an undated one last, ties as they were: how the sheet lists them and how they are sent
/// (§1.3: «The rows are kept in end-date order»).
List<ProposedStage> stagesByEnd(List<ProposedStage> stages) {
  final List<(int, ProposedStage)> indexed = <(int, ProposedStage)>[for (int i = 0; i < stages.length; i++) (i, stages[i])];
  indexed.sort(((int, ProposedStage) a, (int, ProposedStage) b) {
    if (a.$2.hasEnd != b.$2.hasEnd) return a.$2.hasEnd ? -1 : 1;
    final int byEnd = a.$2.endsOn.compareTo(b.$2.endsOn);
    return byEnd != 0 ? byEnd : a.$1.compareTo(b.$1);
  });
  return <ProposedStage>[for (final (int, ProposedStage) e in indexed) e.$2];
}

/// A whole number of riyals the APP COMPUTED, as the fields show it, grouped («150,000»); '' for 0. For a value the app itself worked out in whole riyals
/// (the sum of the parts, a «وزّع تلقائيًا» share). It ROUNDS: never for an amount that was stored, which has halalas the person never typed ([quoteAmountOpenText]).
String quoteAmountText(num v) => v > 0 ? groupDigits(v.round()) : '';

/// What a box of whole riyals (K1) opens on for an amount that was STORED (an offer's milestone or part, a draft's number): a whole amount as the fields show it
/// («4,500»), and an amount with halalas WITH them, grouped, two decimals («4,500.40», «0.40»), so the box reads it, names it («اكتب المبلغ بالريال الكامل بلا
/// كسور مثل 4500») and the send stays off until the person types whole riyals. A stored amount is never rounded into a box: a number nobody typed would be filed
/// (the owner, 4 Dec 2026: a box that cannot read a price keeps it, says so, does not send, and never guesses). '' for an amount of no halalas at all.
///
/// Whether there are halalas is decided in whole halalas, `(v * 100).round()`, as the server stores them (`numeric(12,2)`): 4500.004 is 450000 halalas, a whole
/// 4,500, and `v != v.round()` on the double would call it a fraction and name a box that holds nothing the server keeps.
String quoteAmountOpenText(num v) {
  final int halalas = (v * 100).round();
  if (halalas <= 0) return '';
  final String riyals = groupDigits(halalas ~/ 100);
  final int fraction = halalas % 100;
  return fraction == 0 ? riyals : '$riyals.${fraction.toString().padLeft(2, '0')}';
}

// ---------------------------------------------------------------------------------------------------------------------------
// The sheet
// ---------------------------------------------------------------------------------------------------------------------------

/// What the sheet is for: the first send of an offer, or «حدد السعر» over an offer that was sent with its price or its period blank
/// (offrw B2, plan §6.5d). There is no third: an offer is sent once, and every other change is a step of its path.
enum QuoteSheetMode { send, setPrice }

/// The form a contractor fills in to bid on a project.
///
/// It owns its fields and asks [quoteSheetProblem] before anything is sent; [onSend] files the offer, and throws a StateError
/// whose message is the sentence to show when it is refused. The ✓ and «تم إرسال عرضك» are shown only after [onSend]
/// completed, and the sheet then closes itself.
///
/// The price may be left blank — «السعر بعد المعاينة» is the honest answer for a contractor who cannot price a villa from a
/// paragraph — and so may the period; the customer's comparison handles an unpriced offer as a first-class case.
class QuoteFormSheet extends StatefulWidget {
  const QuoteFormSheet({
    super.key,
    required this.initial,
    required this.today,
    required this.onSend,
    this.history,
    this.project,
    this.draft,
    this.onDraft,
    this.refusedAlready,
    this.mode = QuoteSheetMode.send,
    this.offer,
  }) : assert(mode == QuoteSheetMode.send || offer != null, 'the sheet of «حدد السعر» is over an offer');

  /// A new offer's standing answers, whether or not the sheet opens on a [draft]: «تجاهل» goes back to them, and whether this
  /// send sets the period is measured from them. The sheet is the first send's alone: an offer is sent once (the owner,
  /// 23 Nov 2026), and every later change is a step of its path.
  final QuoteSheetValues initial;

  /// Today in Riyadh (YYYY-MM-DD).
  final String today;
  final Future<void> Function(QuoteSheetValues values) onSend;

  /// Whatever «عروضي» has already paged in; absent until that screen was opened, which costs nothing.
  final BidHistory? history;

  /// The project the offer is on: the customer's budget beside the price, with the verdict the customer will read under the
  /// total (the plan, §1.4b item 3), and the customer's «موعد البدء» over the period (item 4). Nothing new is disclosed: the
  /// contractor reads both on the project's page. Null draws neither.
  final AskedService? project;

  /// The draft kept on the phone for this offer (§1.4b item 7, §14.8): the sheet opens on it instead of [initial], saying so,
  /// with «تجاهل».
  final QuoteSheetValues? draft;

  /// Where the sheet hands what it holds to be kept, [kQuoteDraftSaveAfter] after the last change, and at once when the app
  /// goes to the background or the sheet closes unsent: the values, or null when they are [initial]'s again (nothing worth
  /// keeping) or the draft was set aside with «تجاهل». Never once the offer was sent.
  final void Function(QuoteSheetValues? values)? onDraft;

  /// Whether sending [values] would be the very send this door was just refused over the very same project (the refusal's memory,
  /// `OfferRefusalMemory`): then the send is not offered and «تعذر حفظ هذا التعديل» says why. Null never says it.
  final bool Function(QuoteSheetValues values)? refusedAlready;

  /// [QuoteSheetMode.setPrice]: the sheet gives an offer sent with its price or its period blank what it is missing, and nothing
  /// else (no message, no warranty; what the offer has is drawn and cannot be typed over). Its [initial] is the offer as it
  /// stands ([setPriceInitial]); it keeps no draft.
  final QuoteSheetMode mode;

  /// The offer [QuoteSheetMode.setPrice] is over.
  final ServiceApplication? offer;

  @override
  State<QuoteFormSheet> createState() => _QuoteFormSheetState();
}

/// One box of riyals the sheet draws: which one (a stable id), its controller, and whether 0 is a valid answer in it (the total of a first send and a
/// part: yes, a blank total is «السعر بعد المعاينة» and a part at 0 is a row left out; «حدد السعر»'s total and a stage's price: no), which decides
/// the range sentence it is held to.
class _AmountBox {
  const _AmountBox(this.id, this.controller, {required this.zeroValid});
  final String id;
  final TextEditingController controller;
  final bool zeroValid;
}

class _LineRow {
  _LineRow(this.id, String label, num amount)
      : label = TextEditingController(text: label),
        amount = TextEditingController(text: quoteAmountOpenText(amount));
  final String id;
  final TextEditingController label;
  final TextEditingController amount;
  void dispose() {
    label.dispose();
    amount.dispose();
  }
}

class _StageRow {
  _StageRow(ProposedStage s)
      : stage = s,
        title = TextEditingController(text: s.title),
        amount = TextEditingController(text: quoteAmountOpenText(s.amount));
  ProposedStage stage;
  final TextEditingController title;
  final TextEditingController amount;
  void dispose() {
    title.dispose();
    amount.dispose();
  }
}

class _QuoteFormSheetState extends State<QuoteFormSheet> with WidgetsBindingObserver, OfferMeterWait<QuoteFormSheet> {
  static const Color _ground = Color(0xFFF4F7F5);
  static const Color _line = Color(0xFFE3E9E5);
  static const Color _fill = Color(0xFFF1F4F2);
  static const Color _tint = Color(0xFFE6F0E9);
  static const Color _green = Color(0xFF2E7D32);

  final TextEditingController _message = TextEditingController();
  final TextEditingController _total = TextEditingController();
  final TextEditingController _warranty = TextEditingController();
  QuotePriceMode _mode = QuotePriceMode.total;
  String _startsOn = '';
  String _endsOn = '';
  final List<_LineRow> _lines = <_LineRow>[];
  final List<_StageRow> _stages = <_StageRow>[];
  int _lineIds = 0;
  bool _sending = false;
  bool _sent = false;
  String? _error;

  /// The box whose sentence the footer is saying after a refused send, and the sentence: that box's own copy under it is hidden while the footer
  /// says it, so one box never shows the same words twice (R48). Any edit clears [_error], and the box's own copy returns.
  ({String id, String sentence})? _gate;

  /// [QuoteFormSheet.initial] as the fields hold it: a sheet that is this again keeps no draft.
  late final String _untouched;

  /// The sheet opened on its kept draft, and «تجاهل» has not set it aside.
  bool _fromDraft = false;
  Timer? _draftSoon;

  @override
  void initState() {
    super.initState();
    _take(widget.initial);
    _untouched = jsonEncode(_values.toJson());
    if (widget.draft != null) {
      _take(widget.draft!);
      _fromDraft = true;
    }
    WidgetsBinding.instance.addObserver(this);
  }

  /// Every field from [v], the rows built again.
  void _take(QuoteSheetValues v) {
    _message.text = v.message;
    _total.text = quoteAmountOpenText(v.total);
    _warranty.text = v.warranty;
    _mode = v.mode;
    _startsOn = v.startsOn;
    _endsOn = v.endsOn;
    for (final _LineRow r in _lines) {
      r.dispose();
    }
    _lines.clear();
    for (final QuotePriceLine l in v.lines) {
      _lines.add(_LineRow('l${++_lineIds}', l.label, l.amount));
    }
    for (final _StageRow r in _stages) {
      r.dispose();
    }
    _stages.clear();
    for (final ProposedStage s in stagesByEnd(v.stages)) {
      _stages.add(_StageRow(s));
    }
    // A box that held what it cannot read comes back holding it, named (its saved number is 0): the text goes in as it was, past the formatter.
    final String? total = v.named.total;
    if (total != null) _total.text = total;
    for (final MapEntry<int, String> e in v.named.lines.entries) {
      if (e.key < _lines.length) _lines[e.key].amount.text = e.value;
    }
    for (final _StageRow r in _stages) {
      final String? text = v.named.stages[r.stage.id];
      if (text != null) r.amount.text = text;
    }
  }

  /// A change to the sheet: drawn again, the last sentence cleared, and the draft kept a moment later.
  void _edit(VoidCallback change) {
    setState(() {
      change();
      _error = null;
      _gate = null;
    });
    _keepDraftSoon();
  }

  void _keepDraftSoon() {
    if (widget.onDraft == null || _busy) return;
    _draftSoon?.cancel();
    _draftSoon = Timer(kQuoteDraftSaveAfter, _keepDraftNow);
  }

  /// What the sheet holds, handed over to be kept now; nothing once the offer went.
  void _keepDraftNow() {
    _draftSoon?.cancel();
    _draftSoon = null;
    final void Function(QuoteSheetValues?)? keep = widget.onDraft;
    if (keep == null || _sent) return;
    final QuoteSheetValues v = _values;
    keep(jsonEncode(v.toJson()) == _untouched ? null : v);
  }

  /// «تجاهل»: the sheet goes back to the offer as it is, and the draft is not kept.
  void _discardDraft() {
    _draftSoon?.cancel();
    _draftSoon = null;
    setState(() {
      _take(widget.initial);
      _fromDraft = false;
      _error = null;
    });
    widget.onDraft?.call(null);
  }

  // A call, the app switcher, the home button: what was typed is kept before the app may be closed.
  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state != AppLifecycleState.resumed && _draftSoon != null) _keepDraftNow();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    // A swipe down or the ✕ keeps what was typed (the fields are read before they go); a sent offer keeps nothing.
    _keepDraftNow();
    _message.dispose();
    _total.dispose();
    _warranty.dispose();
    for (final _LineRow r in _lines) {
      r.dispose();
    }
    for (final _StageRow r in _stages) {
      r.dispose();
    }
    super.dispose();
  }

  bool get _busy => _sending || _sent;

  bool get _setting => widget.mode == QuoteSheetMode.setPrice;

  /// What the offer is still owed: in the first send everything is the sheet's.
  late final SetPriceNeeds _needs = _setting
      ? SetPriceNeeds.of(widget.offer!)
      : const SetPriceNeeds(price: true, period: true, lengthOnly: false);

  /// The price, its mode and its parts are typed here only where the price is owed; the milestones' amounts and names are the
  /// contractor's only then too (where the price stands they are the offer's own, and the body says so).
  bool get _priceEditable => !_setting || _needs.price;

  /// The two days are typed here only where the offer has none.
  bool get _periodEditable => !_setting || _needs.period;

  /// The price the footer and the checks speak of: the sheet's own, or the standing one.
  num _priceOf(QuoteSheetValues v) => _priceEditable ? v.price : widget.offer!.price;

  // ------------------------------------------------------------------------------------------------- the boxes of riyals

  /// What [c] holds, read by the one reader (`readAmountBox`, on goods' `readFormNumber`): a number only where the text is one the box can
  /// send, in range. A text it cannot read has NO number, never 0 and never a guess.
  AmountBoxReading _readBox(TextEditingController c) => readAmountBox(c.text, NumberBoxKind.whole, max: kMaxQuotePrice);

  /// [c]'s number for the sheet's values: 0 for a blank box and for one that holds what it cannot read (the send is refused by name before any
  /// number is used, and the draft keeps the text, not this 0).
  num _amountOf(TextEditingController c) => amountBoxValueOf(_readBox(c));

  bool _holds(TextEditingController c) => amountBoxHoldsProblem(_readBox(c).state);

  /// The total is drawn as a box only in «سعر إجمالي» and only where the price is owed; the rows of parts and of stages are drawn as boxes only where
  /// the price is owed. The ONE place those conditions are written: the build and the gate both ask these.
  bool get _totalDrawn => _priceEditable && _mode == QuotePriceMode.total;
  bool get _rowsDrawn => _priceEditable;

  _AmountBox get _totalBox => _AmountBox('total', _total, zeroValid: !_setting);
  _AmountBox _lineBox(_LineRow r) => _AmountBox('line:${r.id}', r.amount, zeroValid: true);
  _AmountBox _stageBox(_StageRow r) => _AmountBox('stage:${r.stage.id}', r.amount, zeroValid: false);

  /// Every box on screen, in the order the person reads them.
  List<_AmountBox> _drawnBoxes() => <_AmountBox>[
        if (_totalDrawn) _totalBox,
        if (_rowsDrawn) for (final _LineRow r in _lines) _lineBox(r),
        if (_rowsDrawn) for (final _StageRow r in _stages) _stageBox(r),
      ];

  /// The first box on screen that holds what it cannot read, with its sentence; null when every box on screen is blank or readable.
  ({_AmountBox box, String sentence})? _firstHeld() {
    for (final _AmountBox b in _drawnBoxes()) {
      final String? sentence = amountBoxSentence(_readBox(b.controller).state, zeroValid: b.zeroValid);
      if (sentence != null) return (box: b, sentence: sentence);
    }
    return null;
  }

  /// Whether the box the typed total is in (in «سعر إجمالي») is blank, or reads 0: the only totals «سعر بالبنود» → «سعر إجمالي» may write the parts' sum over.
  bool get _totalIsBlank {
    final AmountBoxReading r = _readBox(_total);
    return r.state == AmountBoxState.empty || (r.state == AmountBoxState.readable && r.value == 0);
  }

  /// Whether a part, a stage, or the price itself (the total in «سعر إجمالي», the parts in «سعر بالبنود») holds what it cannot read: the lines that
  /// add them up say «—» or are not drawn, never a sum that leaves the box out. Read from the boxes on screen only: a total hidden by «سعر بالبنود» is
  /// not the price.
  bool get _partsHeld => _rowsDrawn && _lines.any((_LineRow r) => _holds(r.amount));
  bool get _stagesHeld => _rowsDrawn && _stages.any((_StageRow r) => _holds(r.amount));
  bool get _priceHeld => _totalDrawn ? _holds(_total) : _partsHeld;

  /// Whether the footer is saying [box]'s sentence right now (the last refused send named it, and nothing was edited since): its own copy under it
  /// is hidden then, and a red outline and the scroll to it say which box it is.
  bool _gated(_AmountBox box) => _gate != null && _gate!.id == box.id && _error == _gate!.sentence;

  /// One key per box id, on the box's frame: the refused send scrolls to it.
  final Map<String, GlobalKey> _boxKeys = <String, GlobalKey>{};
  GlobalKey _boxKey(String id) => _boxKeys.putIfAbsent(id, () => GlobalKey(debugLabel: 'amount-box-$id'));

  /// Brings the box the refused send named into view, on the next frame (the footer says the sentence and the box's own copy is hidden, so on a long
  /// sheet the person would read it with no box to fix in sight). No copy is changed.
  void _showHeldBox(String id) {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      final BuildContext? at = _boxKeys[id]?.currentContext;
      if (at == null || !at.mounted) return;
      Scrollable.ensureVisible(at, alignment: 0.25, duration: const Duration(milliseconds: 250), curve: Curves.easeOut);
    });
  }

  /// The sentence under [box], live from the first key that makes it a problem; none while the footer says it (one sentence in view for one box)
  /// and none for a blank or readable box (an empty offer total is valid).
  Widget _amountSentence(_AmountBox box) {
    final String? sentence = amountBoxSentence(_readBox(box.controller).state, zeroValid: box.zeroValid);
    if (sentence == null) return const SizedBox.shrink();
    if (_gated(box)) return const SizedBox.shrink();
    return Padding(
      padding: EdgeInsets.only(top: 4.h, right: 4.w),
      child: Text(
        sentence,
        key: ValueKey<String>('quote-amount-sentence-${box.id}'),
        textAlign: TextAlign.right,
        style: TextStyle(fontSize: 10.5.r, color: Colors.red.shade700, height: 1.4),
      ),
    );
  }

  /// The sheet as it stands.
  QuoteSheetValues get _values => QuoteSheetValues(
        message: _message.text,
        total: _amountOf(_total),
        mode: _mode,
        lines: <QuotePriceLine>[
          for (final _LineRow r in _lines) QuotePriceLine(label: r.label.text, amount: _amountOf(r.amount)),
        ],
        startsOn: _startsOn,
        endsOn: _endsOn,
        stages: <ProposedStage>[
          for (final _StageRow r in _stages)
            ProposedStage(
              id: r.stage.id,
              title: r.title.text.trim(),
              amount: _amountOf(r.amount),
              durationDays: r.stage.durationDays,
              note: r.stage.note,
              endsOn: r.stage.endsOn,
            ),
        ],
        warranty: _warranty.text.trim(),
        named: _namedTexts,
      );

  /// The text of every box that holds what it cannot read, on screen or not (see [QuoteNamedTexts]).
  QuoteNamedTexts get _namedTexts => QuoteNamedTexts(
        total: _holds(_total) ? _total.text : null,
        lines: <int, String>{
          for (int i = 0; i < _lines.length; i++)
            if (_holds(_lines[i].amount)) i: _lines[i].amount.text,
        },
        stages: <String, String>{
          for (final _StageRow r in _stages)
            if (_holds(r.amount)) r.stage.id: r.amount.text,
        },
      );

  void _changed() => _edit(() {});

  void _pickMode(QuotePriceMode mode) {
    if (mode == _mode) return;
    _edit(() {
      // PARTS → TOTAL: the lines' sum becomes the total only where none was typed (§14.11: a typed total is never overwritten, and
      // a total that holds a text the box cannot read is a typed one: it is kept, named). Nor is a sum that leaves out a part the box cannot
      // read written over it.
      if (mode == QuotePriceMode.total && _totalIsBlank && !_partsHeld) {
        final num sum = _values.linesTotal;
        if (sum > 0) _total.text = quoteAmountText(sum);
      }
      _mode = mode;
    });
  }

  void _addLine([String label = '']) {
    if (_lines.length >= kMaxPriceLines) return;
    _edit(() => _lines.add(_LineRow('l${++_lineIds}', label, 0)));
  }

  void _removeLine(_LineRow row) {
    _edit(() {
      _lines.remove(row);
      row.dispose();
    });
  }

  Future<String?> _pickDay({required String initial, required String first, required String last, required String help}) async {
    String start = initial;
    if (start.compareTo(first) < 0) start = first;
    if (start.compareTo(last) > 0) start = last;
    // A day is not more typing: closing the picker hands the focus back to the field that held it, and that field's keyboard
    // rose again over the sheet (seen on the device, the offer walk, 22 Nov 2026).
    FocusManager.instance.primaryFocus?.unfocus();
    final DateTime? d = await showDatePicker(
      context: context,
      initialDate: DateTime(quoteDate(start).year, quoteDate(start).month, quoteDate(start).day),
      firstDate: DateTime(quoteDate(first).year, quoteDate(first).month, quoteDate(first).day),
      lastDate: DateTime(quoteDate(last).year, quoteDate(last).month, quoteDate(last).day),
      helpText: help,
      cancelText: 'إلغاء',
      confirmText: 'تم',
    );
    if (d == null || !mounted) return null;
    return quoteDayOf(DateTime.utc(d.year, d.month, d.day));
  }

  Future<void> _pickStart() async {
    final String today = widget.today;
    final String? day = await _pickDay(
        initial: _startsOn.isEmpty ? today : _startsOn, first: today, last: quoteDayPlus(today, 365), help: 'تاريخ البدء');
    if (day == null) return;
    _edit(() {
      _startsOn = day;
      // An end before the new start is no end; one past the longest period is none either.
      if (_endsOn.isNotEmpty &&
          (_endsOn.compareTo(day) < 0 || quotePeriodDays(day, _endsOn) > kMaxQuoteDurationDays)) {
        _endsOn = '';
      }
      _layoutEnds();
    });
  }

  Future<void> _pickEnd() async {
    final String from = _startsOn.isEmpty ? widget.today : _startsOn;
    final String? day = await _pickDay(
        initial: _endsOn.isEmpty ? from : _endsOn, first: from, last: quoteDayPlus(from, kMaxQuoteDurationDays - 1),
        help: 'تاريخ الانتهاء');
    if (day == null) return;
    _edit(() {
      _endsOn = day;
      _layoutEnds();
    });
  }

  /// An offer from before the period has milestones with lengths and no end days: once both days are picked they start from their
  /// own lengths (a suggestion; each end is still the contractor's to change). Only where this sheet gives the dates.
  void _layoutEnds() {
    if (!_setting || !_needs.period) return;
    final List<ProposedStage> laid = layoutStageEnds(<ProposedStage>[for (final _StageRow r in _stages) r.stage],
        startsOn: _startsOn, endsOn: _endsOn);
    for (int i = 0; i < _stages.length; i++) {
      _stages[i].stage = laid[i];
    }
    final List<ProposedStage> order = stagesByEnd(laid);
    _stages.sort((_StageRow a, _StageRow b) => order.indexOf(a.stage).compareTo(order.indexOf(b.stage)));
  }

  void _clearPeriod() => _edit(() {
        _startsOn = '';
        _endsOn = '';
      });

  bool get _canStage => _values.price > 0 && _startsOn.isNotEmpty && _endsOn.isNotEmpty;

  void _addStage() {
    if (!_canStage || _stages.length >= kMaxProposedStages) return;
    // No end date until one is picked (§14.9); its picker opens on the day after the milestone before it ends.
    _edit(() => _stages.add(_StageRow(ProposedStage(id: nextStageId(_values.stages), title: ''))));
  }

  void _removeStage(_StageRow row) {
    _edit(() {
      _stages.remove(row);
      row.dispose();
    });
  }

  Future<void> _pickStageEnd(_StageRow row) async {
    if (_startsOn.isEmpty || _endsOn.isEmpty) return;
    final int at = _stages.indexOf(row);
    String opensOn = _startsOn;
    for (int i = at - 1; i >= 0; i--) {
      if (_stages[i].stage.hasEnd) {
        opensOn = quoteDayPlus(_stages[i].stage.endsOn, 1);
        break;
      }
    }
    final String? day = await _pickDay(
        initial: row.stage.hasEnd ? row.stage.endsOn : opensOn, first: _startsOn, last: _endsOn, help: 'تاريخ انتهاء المرحلة');
    if (day == null) return;
    _edit(() {
      final ProposedStage s = row.stage;
      row.stage = ProposedStage(
          id: s.id, title: s.title, amount: s.amount, durationDays: s.durationDays, note: s.note, endsOn: day);
      // Kept in end-date order (§1.3), each row keeping its own fields.
      final List<ProposedStage> order = stagesByEnd(<ProposedStage>[for (final _StageRow r in _stages) r.stage]);
      _stages.sort((_StageRow a, _StageRow b) => order.indexOf(a.stage).compareTo(order.indexOf(b.stage)));
    });
  }

  /// The confirm before «تحديد السعر» / «تحديد المواعيد»: what is SET (the price, in figures and in words, where the price is owed; the period
  /// and its length where the dates are), the parts' question where they do not add up to the price, and that nothing is taken back.
  /// «تعديل» keeps the sheet as it is and sends nothing.
  Future<bool> _confirmSetting(QuoteSheetValues v, {required bool partsGap}) async {
    final TextStyle body = MyStyles.textsmall.copyWith(color: Colors.black87);
    final bool? yes = await showDialog<bool>(
      context: context,
      builder: (BuildContext ctx) => Directionality(
        textDirection: TextDirection.rtl,
        child: AlertDialog(
          key: const ValueKey<String>('setPriceConfirm'),
          scrollable: true,
          title: Text(_needs.sendLabel, style: MyStyles.textsmall.copyWith(color: MyStyles.c2, fontWeight: FontWeight.bold)),
          content: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: <Widget>[
            if (_needs.price) ...<Widget>[
              Text(priceLabelOf(v.price), key: const ValueKey<String>('setPriceConfirmFigure'), style: body.copyWith(fontWeight: FontWeight.bold)),
              SizedBox(height: 4.h),
              Text(riyalsInWords(v.price), key: const ValueKey<String>('setPriceConfirmWords'), style: body),
            ],
            if (_needs.period) ...<Widget>[
              if (_needs.price) SizedBox(height: 8.h),
              Text('${quotePeriodLabel(v.startsOn, v.endsOn, today: widget.today)} · ${quoteDaysLabel(quotePeriodDays(v.startsOn, v.endsOn))}',
                  key: const ValueKey<String>('setPriceConfirmPeriod'), style: body.copyWith(fontWeight: FontWeight.bold)),
            ],
            if (partsGap) ...<Widget>[
              SizedBox(height: 8.h),
              Text(kBreakdownMismatchTitle,
                  key: const ValueKey<String>('setPriceConfirmPartsTitle'), style: MyStyles.textsmall.copyWith(color: kOfferSheetAmber, fontWeight: FontWeight.bold)),
              Text(breakdownMismatchText(v.linesTotal, v.total), key: const ValueKey<String>('setPriceConfirmParts'), style: body),
            ],
            SizedBox(height: 8.h),
            Text(_needs.price ? kPriceConfirmNoTakeBack : kScheduleConfirmNoTakeBack, style: MyStyles.textsmall.copyWith(color: Colors.black54)),
          ]),
          actions: <Widget>[
            TextButton(key: const ValueKey<String>('setPriceConfirmEdit'), onPressed: () => Navigator.of(ctx).pop(false), child: const Text(kBreakdownEdit)),
            TextButton(
                key: const ValueKey<String>('setPriceConfirmSend'),
                onPressed: () => Navigator.of(ctx).pop(true),
                child: Text(partsGap ? kBreakdownSendAnyway : kPriceConfirmSend)),
          ],
        ),
      ),
    );
    return yes == true;
  }

  Future<void> _submit() async {
    // A box that holds what it cannot read refuses the send FIRST, by name: its number is 0, so the checks below would say «اكتب السعر الإجمالي»
    // (or, with the total left blank, send the offer priceless), and the person would never learn that the text they typed was not read.
    final ({_AmountBox box, String sentence})? held = _firstHeld();
    if (held != null) {
      setState(() {
        _error = held.sentence;
        _gate = (id: held.box.id, sentence: held.sentence);
      });
      _showHeldBox(held.box.id);
      return;
    }
    final QuoteSheetValues v = _values;
    final bool datesChanged = v.startsOn != widget.initial.startsOn || v.endsOn != widget.initial.endsOn;
    final String? problem = quoteSheetProblem(v,
        today: widget.today,
        datesChanged: datesChanged,
        setting: _setting ? _needs : null,
        standingPrice: _setting ? widget.offer!.price : 0);
    if (problem != null) {
      setState(() => _error = problem);
      return;
    }
    // Lines that do not add up to a typed total are asked about once, not refused (§1.1).
    final bool partsGap = _priceEditable && v.mode == QuotePriceMode.total && breakdownDisagrees(v.linesTotal, v.total);
    if (_setting) {
      // «تحديد السعر» / «تحديد المواعيد» cannot be taken back, as a new price and a new schedule cannot: one confirm first, which also asks
      // the parts' question, as the price talk's does (the walk of 7 Dec 2026, step 12: the sheet sent on the first press; N2).
      if (!await _confirmSetting(v, partsGap: partsGap) || !mounted) return;
    } else if (partsGap) {
      final bool send = await showConfirmDialog(
        context,
        title: kBreakdownMismatchTitle,
        message: breakdownMismatchText(v.linesTotal, v.total),
        confirmText: kBreakdownSendAnyway,
        cancelText: kBreakdownEdit,
        confirmColor: MyStyles.c2,
      );
      if (!send || !mounted) return;
    }
    // Kept as it goes: an offer the server refuses, or a send the network drops, still has every field on the phone.
    _keepDraftNow();
    setState(() {
      _sending = true;
      _error = null;
    });
    try {
      await widget.onSend(v);
      if (!mounted) return;
      // The circle turns into a ✓ with «تم إرسال عرضك», held long enough to be read, and then the sheet closes (the owner,
      // 15 Nov 2026).
      setState(() => _sent = true);
      await Future<void>.delayed(kQuoteSentHold);
      if (!mounted) return;
      Navigator.of(context).pop();
    } on QuoteSendRefused catch (e) {
      // The door's own answer (plan §13.1 items 6-8): an offer that MOVED closes the sheet after its sentence (the opener reads
      // once), any other refusal says it here, and a 429 makes the send wait.
      if (!mounted) return;
      if (e.closeSheet) {
        sayOfferLine(context, e.sentence, duration: e.duration);
        Navigator.of(context).pop();
        return;
      }
      setState(() {
        _sending = false;
        _error = e.sentence;
      });
      if (e.wait) startMeterWait();
    } on StateError catch (e) {
      // Already the sentence to show (the API's refusal by name, api_messages.dart), never dressed up as a retry.
      if (mounted) {
        setState(() {
          _sending = false;
          _error = e.message;
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          _sending = false;
          _error = 'تعذر إرسال عرضك، حاول مرة أخرى';
        });
      }
    }
  }

  // -------------------------------------------------------------------------------------------------------------- build

  @override
  Widget build(BuildContext context) {
    final QuoteSheetValues v = _values;
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Material(
        color: _ground,
        borderRadius: BorderRadius.vertical(top: Radius.circular(24.r)),
        clipBehavior: Clip.antiAlias,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            _header(context),
            Flexible(
              child: SingleChildScrollView(
                padding: EdgeInsets.fromLTRB(14.w, 14.h, 14.w, 4.h),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: <Widget>[
                    if (_fromDraft) _draftBanner(),
                    _priceSection(v),
                    _periodSection(v),
                    _stagesSection(v),
                    // «الضمان» and «رسالتك للعميل» belong to the first send alone: a later change of either is «تحديث التفاصيل».
                    if (!_setting) ...<Widget>[
                      _section(
                        icon: Icons.verified_outlined,
                        title: 'الضمان (اختياري)',
                        children: <Widget>[
                          _textField(
                            key: const ValueKey<String>('quote-warranty'),
                            controller: _warranty,
                            hint: 'مثال: سنتان على العزل، وسنة على السباكة',
                            maxLength: kMaxWarrantyLength,
                            maxLines: 1,
                          ),
                        ],
                      ),
                      _section(
                        icon: Icons.chat_bubble_outline,
                        title: 'رسالتك للعميل',
                        children: <Widget>[
                          _textField(
                            key: const ValueKey<String>('quote-message'),
                            controller: _message,
                            hint: 'خبرتك، وكيف ستنفذ المشروع، وما يشمله السعر وما لا يشمله',
                            formatters: const <TextInputFormatter>[QuoteMessageLimit()],
                            maxLines: 4,
                          ),
                          QuoteMessageCounter(controller: _message),
                        ],
                      ),
                    ],
                  ],
                ),
              ),
            ),
            _footer(context, v),
          ],
        ),
      ),
    );
  }

  Widget _priceSection(QuoteSheetValues v) {
    if (!_priceEditable) return _standingPrice();
    final bool parts = !_totalDrawn;
    final bool locked = _busy;
    return _section(
      icon: Icons.payments_outlined,
      title: 'السعر',
      children: <Widget>[
        _choiceRow<QuotePriceMode>(
          options: QuotePriceMode.values,
          selected: _mode,
          label: (QuotePriceMode m) => m == QuotePriceMode.total ? 'سعر إجمالي' : 'سعر بالبنود',
          onPick: locked ? null : _pickMode,
        ),
        SizedBox(height: 12.h),
        if (!_setting && widget.history != null && widget.history!.isUseful) ...<Widget>[
          _historyHint(),
          SizedBox(height: 8.h),
        ],
        _totalLabel(),
        SizedBox(height: 6.h),
        if (parts)
          _lockedTotal(v.linesTotal, held: _partsHeld)
        else ...<Widget>[
          _amountField(
            key: const ValueKey<String>('quote-total'),
            box: _totalBox,
            controller: _total,
            hint: _setting ? 'اكتب السعر الذي تحدده' : 'اتركه فارغًا إذا كان السعر بعد المعاينة',
            prominent: true,
            enabled: !locked,
          ),
          _amountSentence(_totalBox),
        ],
        // What the customer will read beside this price on the offer's card, worked out as it is typed; not while the price is a text the box
        // cannot read (a partial sum or 0 is not the price).
        if (widget.project != null && !_priceHeld)
          if (budgetVerdictOf(widget.project!, v.price) case final BudgetVerdictWords verdict) ...<Widget>[
            SizedBox(height: 8.h),
            Align(
              alignment: AlignmentDirectional.centerStart,
              child: BudgetVerdictPill(key: const ValueKey<String>('quote-budget-verdict'), verdict: verdict),
            ),
          ],
        SizedBox(height: 12.h),
        _label(parts ? 'البنود' : 'تفصيل السعر (اختياري)'),
        SizedBox(height: 6.h),
        for (int i = 0; i < _lines.length; i++) _lineRow(i, _lines[i], locked),
        if (_lines.length < kMaxPriceLines) ...<Widget>[
          _addButton('أضف بندًا', onTap: _busy ? null : () => _addLine(), key: const ValueKey<String>('quote-add-line')),
          _quickNames(),
        ],
        if (!parts && v.linesTotal > 0 && !_partsHeld)
          _caption('مجموع البنود ${formatRiyals(v.linesTotal)}'),
        // «وزّع تلقائيًا» under the parts of a total (§6.5d): the parts laid out so they add up to it. Off while a part holds what the box cannot
        // read: that row would weigh 0 and be typed over.
        if (_setting && !parts && v.total > 0 && _lines.any((_LineRow r) => r.label.text.trim().isNotEmpty))
          _autoButton(const ValueKey<String>('setPriceAutoParts'), _busy || _partsHeld ? null : _autoParts),
      ],
    );
  }

  /// «السعر» of an offer that already has one: what it is, as it was sent, and that it is not typed over here (`already_priced`).
  Widget _standingPrice() {
    final ServiceApplication offer = widget.offer!;
    final List<QuotePriceLine> lines = offer.shownPriceLines;
    return _section(
      icon: Icons.payments_outlined,
      title: 'السعر',
      children: <Widget>[
        Text(
          priceLabelOf(offer.price),
          key: const ValueKey<String>('setPriceStandingPrice'),
          textAlign: TextAlign.right,
          style: TextStyle(fontSize: 18.r, fontWeight: FontWeight.bold, color: Colors.black87),
        ),
        for (final QuotePriceLine l in lines)
          Padding(
            padding: EdgeInsets.only(top: 4.h),
            child: Row(children: <Widget>[
              Expanded(child: Text(l.label, style: TextStyle(fontSize: 12.r, color: Colors.black54))),
              Text(priceLabelOf(l.amount), style: TextStyle(fontSize: 12.r, color: Colors.black87, fontWeight: FontWeight.w600)),
            ]),
          ),
        _caption(quoteStandingPriceCaption(newPriceOpen: offer.canCounter)),
      ],
    );
  }

  Widget _autoButton(Key key, VoidCallback? onTap) => Align(
        alignment: AlignmentDirectional.centerStart,
        child: TextButton.icon(
          key: key,
          onPressed: onTap,
          icon: Icon(Icons.auto_fix_high_outlined, size: 16.r),
          label: Text('وزّع تلقائيًا', style: TextStyle(fontSize: 12.r)),
        ),
      );

  /// The parts laid out so they add up to the typed total.
  void _autoParts() {
    final List<_LineRow> rows = <_LineRow>[for (final _LineRow r in _lines) if (r.label.text.trim().isNotEmpty) r];
    final List<num>? split = suggestSplit(<num>[for (final _LineRow r in rows) _amountOf(r.amount)], _amountOf(_total));
    if (split == null) {
      setState(() => _error = 'لا يمكن توزيع هذا السعر على كل البنود، عدّل المبالغ يدويًا');
      return;
    }
    _edit(() {
      for (int i = 0; i < rows.length; i++) {
        rows[i].amount.text = quoteAmountText(split[i]);
      }
    });
  }

  /// The milestones laid out so they add up to the price.
  void _autoStages() {
    final num price = _priceOf(_values);
    final List<num>? split = suggestSplit(<num>[for (final _StageRow r in _stages) _amountOf(r.amount)], price);
    if (split == null) {
      setState(() => _error = kCannotSplitLine);
      return;
    }
    _edit(() {
      for (int i = 0; i < _stages.length; i++) {
        _stages[i].amount.text = quoteAmountText(split[i]);
      }
    });
  }

  Widget _quickNames() {
    final Set<String> used = <String>{for (final _LineRow r in _lines) r.label.text.trim()};
    final List<String> left = kQuickLineNames.where((String n) => !used.contains(n)).toList();
    if (left.isEmpty) return const SizedBox.shrink();
    return Padding(
      padding: EdgeInsets.only(top: 6.h),
      child: Wrap(
        spacing: 6.w,
        runSpacing: 6.h,
        children: <Widget>[
          for (final String name in left)
            ActionChip(
              key: ValueKey<String>('quote-quick-$name'),
              label: Text(name, style: TextStyle(fontSize: 11.r, color: MyStyles.c2)),
              backgroundColor: _tint,
              side: BorderSide.none,
              visualDensity: VisualDensity.compact,
              onPressed: _busy ? null : () => _addLine(name),
            ),
        ],
      ),
    );
  }

  Widget _lineRow(int i, _LineRow row, bool locked) {
    return Padding(
      key: ValueKey<String>('quote-line-${row.id}'),
      padding: EdgeInsets.only(bottom: 6.h),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          LayoutBuilder(builder: (BuildContext context, BoxConstraints constraints) {
            final Widget name = _plainField(
              key: ValueKey<String>('quote-line-label-$i'),
              controller: row.label,
              hint: 'اسم البند',
              maxLength: QuotePriceLine.maxLabelLength,
              enabled: !_busy,
            );
            final Widget amount = _amountField(
              key: ValueKey<String>('quote-line-amount-$i'),
              box: _lineBox(row),
              controller: row.amount,
              hint: 'المبلغ',
              enabled: !locked,
            );
            final Widget remove = IconButton(
              key: ValueKey<String>('quote-line-remove-$i'),
              tooltip: 'حذف البند',
              visualDensity: VisualDensity.compact,
              onPressed: locked ? null : () => _removeLine(row),
              icon: Icon(Icons.close_rounded, size: 18.r, color: Colors.black45),
            );
            // The amount takes 4/9 of the row beside its name. Where even the smallest size its digits may take (the size text x1.0 draws) cannot
            // hold «100,000,000» there, the amount goes on its own line under the name, the whole row's width (offrw NUMBER-BOX-FIT): at text x2.0 the
            // suffix «ريال» alone grows by 14 px and the ceiling was cut by up to 7 px. At text x1.0 no phone stacks it.
            if (!_lineAmountNeedsItsOwnLine(context, constraints.maxWidth)) {
              return Row(children: <Widget>[Expanded(flex: 5, child: name), SizedBox(width: 6.w), Expanded(flex: 4, child: amount), remove]);
            }
            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                Row(children: <Widget>[Expanded(child: name), remove]),
                SizedBox(height: 6.h),
                amount,
              ],
            );
          }),
          // Under the whole row, not under the narrow box: the sentence is a line of words.
          _amountSentence(_lineBox(row)),
        ],
      ),
    );
  }

  /// «السعر الإجمالي», and at the line's end the customer's budget, in the project page's words («ميزانية العميل: من 20,000 إلى
  /// 40,000 ريال»), where one was stated. Where the two do not fit on one line (a narrow phone, large text) the budget goes under.
  Widget _totalLabel() {
    final String? budget = widget.project == null ? null : projectPriceSentence(widget.project!);
    if (budget == null) return _label('السعر الإجمالي');
    return Wrap(
      alignment: WrapAlignment.spaceBetween,
      crossAxisAlignment: WrapCrossAlignment.center,
      spacing: 8.w,
      runSpacing: 2.h,
      children: <Widget>[
        _label('السعر الإجمالي'),
        Text(
          'ميزانية العميل: $budget',
          key: const ValueKey<String>('quote-budget'),
          textAlign: TextAlign.right,
          textDirection: TextDirection.rtl,
          style: TextStyle(fontSize: 11.r, color: AppTheme.accent, fontWeight: FontWeight.w700),
        ),
      ],
    );
  }

  /// «سعر بالبنود»'s total: the lines added up, live, and not typed. The caption under it, never beside it: on a small phone a
  /// caption in the row left the sum no room.
  Widget _lockedTotal(num sum, {required bool held}) => Container(
        padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 10.h),
        decoration: BoxDecoration(color: _tint, borderRadius: BorderRadius.circular(12.r)),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            Row(
              children: <Widget>[
                Icon(Icons.functions_rounded, size: 18.r, color: AppTheme.accent),
                SizedBox(width: 8.w),
                Expanded(
                  child: Text(
                    sum > 0 && !held ? formatRiyals(sum) : '—',
                    key: const ValueKey<String>('quote-parts-total'),
                    textAlign: TextAlign.right,
                    style: TextStyle(fontSize: 18.r, fontWeight: FontWeight.bold, color: Colors.black87),
                  ),
                ),
              ],
            ),
            SizedBox(height: 4.h),
            Text('يُحسب تلقائيًا من مجموع البنود',
                textAlign: TextAlign.right, style: TextStyle(fontSize: 10.5.r, color: Colors.black45)),
          ],
        ),
      );

  /// «مدة التنفيذ» of an offer that already has its days: drawn, not typed over.
  Widget _standingPeriod() {
    final ServiceApplication offer = widget.offer!;
    return _section(
      icon: Icons.event_outlined,
      title: 'مدة التنفيذ',
      children: <Widget>[
        Text(
          quotePeriodWithDays(offer, today: widget.today),
          key: const ValueKey<String>('setPriceStandingPeriod'),
          textAlign: TextAlign.right,
          style: TextStyle(fontSize: 13.r, color: Colors.black87, fontWeight: FontWeight.w600),
        ),
      ],
    );
  }

  Widget _periodSection(QuoteSheetValues v) {
    if (!_periodEditable) return _standingPeriod();
    final String today = widget.today;
    final String? asked = widget.project == null ? null : projectStartWindow(widget.project!);
    return _section(
      icon: Icons.event_outlined,
      title: 'مدة التنفيذ',
      children: <Widget>[
        // When the customer wants the work to start, as they chose it on the project, read before the days are picked.
        if (asked != null) ...<Widget>[
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Padding(
                padding: EdgeInsets.only(top: 1.h),
                child: Icon(Icons.schedule_outlined, size: 14.r, color: AppTheme.accent),
              ),
              SizedBox(width: 6.w),
              Expanded(
                child: Text(
                  'موعد البدء الذي طلبه العميل: $asked',
                  key: const ValueKey<String>('quote-start-window'),
                  textAlign: TextAlign.right,
                  style: TextStyle(fontSize: 11.r, color: AppTheme.accent, fontWeight: FontWeight.w700, height: 1.4),
                ),
              ),
            ],
          ),
          SizedBox(height: 8.h),
        ],
        Row(
          children: <Widget>[
            Expanded(
              child: _dayButton(
                key: const ValueKey<String>('quote-starts-on'),
                label: 'تاريخ البدء',
                day: _startsOn,
                onTap: _busy ? null : _pickStart,
              ),
            ),
            SizedBox(width: 8.w),
            Expanded(
              child: _dayButton(
                key: const ValueKey<String>('quote-ends-on'),
                label: 'تاريخ الانتهاء',
                day: _endsOn,
                onTap: _busy ? null : _pickEnd,
              ),
            ),
          ],
        ),
        if (v.hasPeriod && v.endsOn.compareTo(v.startsOn) >= 0)
          Padding(
            padding: EdgeInsets.only(top: 8.h),
            child: Row(
              children: <Widget>[
                Expanded(
                  child: Text(
                    'المدة: ${quoteDaysLabel(quotePeriodDays(v.startsOn, v.endsOn))}',
                    key: const ValueKey<String>('quote-period-days'),
                    textAlign: TextAlign.right,
                    style: TextStyle(fontSize: 12.5.r, color: Colors.black87, fontWeight: FontWeight.w600),
                  ),
                ),
                TextButton(onPressed: _busy ? null : _clearPeriod, child: Text('مسح', style: TextStyle(fontSize: 11.r))),
              ],
            ),
          ),
        if (!_setting)
          _caption('اتركها فارغة إذا كانت المدة بعد المعاينة')
        else if (_needs.lengthOnly)
          // An offer from before the period: its length is what it said, and the milestones are laid out from their own.
          _caption(offerLengthLine(widget.offer!.durationDays), key: const ValueKey<String>('setPriceLength')),
        if (v.hasPeriod && widget.initial.startsOn == v.startsOn && v.startsOn.compareTo(today) < 0)
          _caption('بدأت المدة في ${quoteDayLabel(v.startsOn, today: today)}'),
      ],
    );
  }

  Widget _stagesSection(QuoteSheetValues v) {
    // Over an offer whose price stands and that has no milestones there is nothing to give them (`stages_changed`).
    if (!_priceEditable && _stages.isEmpty) return const SizedBox.shrink();
    final bool locked = _busy;
    final num sum = stagesTotal(v.stages);
    final num left = v.price - sum;
    return _section(
      icon: Icons.flag_outlined,
      title: _priceEditable ? 'المراحل (اختياري)' : 'المراحل',
      children: <Widget>[
        if (_priceEditable) ...<Widget>[
          _caption('مجموع أسعار المراحل يجب أن يساوي السعر الإجمالي'),
          _caption('يمكنك ترك المراحل الآن وإضافتها بعد قبول العرض من المحادثة'),
        ] else
          _caption('أسماء المراحل ومبالغها محددة من قبل، واختر تاريخ انتهاء كل مرحلة داخل مدة التنفيذ'),
        SizedBox(height: 8.h),
        for (int i = 0; i < _stages.length; i++) _stageRow(i, _stages[i], locked),
        if (_priceEditable && _stages.isNotEmpty && v.price > 0 && !_priceHeld && !_stagesHeld)
          Padding(
            padding: EdgeInsets.only(bottom: 6.h),
            child: Text(
              'مجموع المراحل ${formatAmount(sum)} من ${formatAmount(v.price)} · المتبقي ${formatRiyals(left)}',
              key: const ValueKey<String>('quote-stages-sum'),
              textAlign: TextAlign.right,
              style: TextStyle(
                  fontSize: 11.5.r, fontWeight: FontWeight.w600, color: left == 0 ? _green : Colors.red.shade700),
            ),
          ),
        if (_priceEditable && _stages.isNotEmpty && v.price > 0)
          _autoButton(const ValueKey<String>('setPriceAutoStages'), _busy || _priceHeld || _stagesHeld ? null : _autoStages),
        if (!_priceEditable)
          const SizedBox.shrink()
        else if (_stages.length >= kMaxProposedStages)
          _caption('يمكنك إضافة المزيد بعد قبول العرض من المحادثة')
        else if (!_canStage) ...<Widget>[
          _addButton('أضف مرحلة', onTap: null, key: const ValueKey<String>('quote-add-stage')),
          _caption('حدد السعر والمدة أولًا لتقسيمهما على مراحل'),
        ] else
          _addButton('أضف مرحلة', onTap: _busy ? null : _addStage, key: const ValueKey<String>('quote-add-stage')),
      ],
    );
  }

  Widget _stageRow(int i, _StageRow row, bool locked) {
    final ProposedStage s = row.stage;
    final String today = widget.today;
    // Each starts the day after the one before it ends, the first on the period's start (0503 lays them so at the hire).
    String? from;
    if (s.hasEnd && _startsOn.isNotEmpty) {
      from = _startsOn;
      for (int j = i - 1; j >= 0; j--) {
        if (_stages[j].stage.hasEnd) {
          from = quoteDayPlus(_stages[j].stage.endsOn, 1);
          break;
        }
      }
    }
    final bool outside = s.hasEnd &&
        _startsOn.isNotEmpty &&
        _endsOn.isNotEmpty &&
        (s.endsOn.compareTo(_startsOn) < 0 || s.endsOn.compareTo(_endsOn) > 0);
    return Container(
      key: ValueKey<String>('quote-stage-${s.id}'),
      margin: EdgeInsets.only(bottom: 8.h),
      padding: EdgeInsets.all(10.r),
      decoration: BoxDecoration(
        color: _fill,
        borderRadius: BorderRadius.circular(12.r),
        border: outside ? Border.all(color: Colors.red.shade300) : null,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Row(
            children: <Widget>[
              Expanded(
                child: _priceEditable
                    ? _plainField(
                        key: ValueKey<String>('stage-title-$i'),
                        controller: row.title,
                        hint: 'اسم المرحلة',
                        maxLength: ProposedStage.maxTitleLength,
                        enabled: !_busy,
                        white: true,
                      )
                    // The offer's own milestone: its name is drawn, not typed over (the body names it as it is).
                    : Text(s.title,
                        key: ValueKey<String>('setPriceStageTitle-$i'),
                        textAlign: TextAlign.right,
                        style: TextStyle(fontSize: 13.r, fontWeight: FontWeight.w700, color: Colors.black87)),
              ),
              if (_priceEditable)
                IconButton(
                  tooltip: 'حذف المرحلة',
                  visualDensity: VisualDensity.compact,
                  onPressed: locked ? null : () => _removeStage(row),
                  icon: Icon(Icons.close_rounded, size: 18.r, color: Colors.black45),
                ),
            ],
          ),
          SizedBox(height: 6.h),
          Row(
            children: <Widget>[
              Expanded(
                child: _rowsDrawn
                    ? _amountField(
                        key: ValueKey<String>('stage-amount-$i'),
                        box: _stageBox(row),
                        controller: row.amount,
                        hint: 'السعر',
                        enabled: !locked,
                        white: true,
                      )
                    : Text(s.amount > 0 ? priceLabelOf(s.amount) : '—',
                        key: ValueKey<String>('setPriceStageAmount-$i'),
                        textAlign: TextAlign.right,
                        style: TextStyle(fontSize: 12.5.r, color: Colors.black87, fontWeight: FontWeight.w600)),
              ),
              SizedBox(width: 6.w),
              Expanded(
                child: _dayButton(
                  key: ValueKey<String>('stage-ends-$i'),
                  label: 'تاريخ الانتهاء',
                  day: s.endsOn,
                  white: true,
                  onTap: _busy || _startsOn.isEmpty || _endsOn.isEmpty ? null : () => _pickStageEnd(row),
                ),
              ),
            ],
          ),
          if (_rowsDrawn) _amountSentence(_stageBox(row)),
          if (from != null && !outside)
            _caption('من ${quoteDayLabel(from, today: today)} إلى ${quoteDayLabel(s.endsOn, today: today)}'),
          if (!s.hasEnd && s.durationDays > 0) _caption('كانت ${quoteDaysLabel(s.durationDays)} · اختر تاريخ الانتهاء'),
          if (outside) _caption('تاريخ الانتهاء خارج مدة التنفيذ', red: true),
        ],
      ),
    );
  }

  // ------------------------------------------------------------------------------------------------------- parts

  Widget _header(BuildContext context) {
    return Container(
      decoration: const BoxDecoration(color: Colors.white, border: Border(bottom: BorderSide(color: _line))),
      padding: EdgeInsets.fromLTRB(6.w, 8.h, 6.w, 12.h),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Container(
            width: 40.w,
            height: 4.h,
            decoration: BoxDecoration(color: Colors.black12, borderRadius: BorderRadius.circular(4.r)),
          ),
          SizedBox(height: 4.h),
          Row(
            children: <Widget>[
              IconButton(
                tooltip: 'إغلاق',
                onPressed: () => Navigator.of(context).maybePop(),
                icon: Icon(Icons.close_rounded, size: 22.r, color: Colors.black54),
              ),
              Expanded(
                child: Text(
                  _setting ? _needs.title : 'تقديم عرض سعر',
                  key: const ValueKey<String>('quote-sheet-title'),
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 16.r, color: MyStyles.c2, fontWeight: FontWeight.bold),
                ),
              ),
              // The ✕'s width on the other side, so the title sits in the middle of the sheet.
              SizedBox(width: 48.r),
            ],
          ),
          // Folded away while the keyboard is up: on a short phone its two lines are the room the field being typed needs.
          if (MediaQuery.viewInsetsOf(context).bottom == 0)
            Padding(
              padding: EdgeInsets.symmetric(horizontal: 16.w),
              child: Text(
                _setting ? (_needs.datesOnly ? kSetDatesNotifies : kSetPriceNotifies) : 'العروض التي تحمل سعرًا ومدة تصل للعميل مرتبة وقابلة للمقارنة.',
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 11.r, color: Colors.black54, height: 1.4),
              ),
            ),
        ],
      ),
    );
  }

  /// One line of what is being sent, then what is wrong with the form, then «إرسال العرض»: pinned under the sections, over the
  /// keyboard (§1.4b item 6).
  Widget _footer(BuildContext context, QuoteSheetValues v) {
    final double gesture = MediaQuery.paddingOf(context).bottom;
    final String today = widget.today;
    final num shown = _priceOf(v);
    // A price that is a text the box cannot read is not «السعر بعد المعاينة» and not a partial sum: «—», the symbol the locked total already uses.
    final bool unknown = _priceHeld;
    final String summary = <String>[
      unknown ? '—' : (shown > 0 ? priceLabelOf(shown) : 'السعر بعد المعاينة'),
      if (v.hasPeriod && v.endsOn.compareTo(v.startsOn) >= 0)
        'من ${quoteDayLabel(v.startsOn, today: today)} إلى ${quoteDayLabel(v.endsOn, today: today)}',
    ].join(' · ');
    return Container(
      decoration: const BoxDecoration(
        color: Colors.white,
        border: Border(top: BorderSide(color: _line)),
        boxShadow: <BoxShadow>[BoxShadow(color: Color(0x0F000000), blurRadius: 12, offset: Offset(0, -2))],
      ),
      padding: EdgeInsets.fromLTRB(16.w, 10.h, 16.w, 10.h + gesture),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Text(
            summary,
            key: const ValueKey<String>('quote-summary'),
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: 12.r, color: Colors.black54, fontWeight: FontWeight.w600),
          ),
          // Before the send, and still there under the ✓: how the offer is changed once it has gone. The first send's alone.
          if (!_setting)
            Padding(
              padding: EdgeInsets.only(top: 2.h),
              child: Text(
                shown > 0 || unknown ? kQuoteSendOnceNote : kQuoteSendOnceNotePriceless,
                key: const ValueKey<String>('quote-send-once-note'),
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 11.r, color: Colors.black54, height: 1.4),
              ),
            ),
          SizedBox(height: 8.h),
          if (_stuck) ...<Widget>[
            Text(kStuckLine,
                key: const ValueKey<String>('offerStuckLine'),
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 12.r, color: Colors.red.shade700)),
            SizedBox(height: 8.h),
          ],
          if (_error != null) ...<Widget>[
            Container(
              padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 8.h),
              decoration: BoxDecoration(color: const Color(0xFFFDECEA), borderRadius: BorderRadius.circular(10.r)),
              child: Row(
                children: <Widget>[
                  Icon(Icons.error_outline, size: 16.r, color: Colors.red.shade700),
                  SizedBox(width: 6.w),
                  Expanded(
                    child: Text(_error!,
                        textAlign: TextAlign.right, style: TextStyle(fontSize: 12.r, color: Colors.red.shade700)),
                  ),
                ],
              ),
            ),
            SizedBox(height: 8.h),
          ],
          _sendButton(),
          // Under the ✓, once the offer went: what the circle means, in words.
          AnimatedSize(
            duration: const Duration(milliseconds: 220),
            curve: Curves.easeOut,
            child: _sent
                ? Padding(
                    padding: EdgeInsets.only(top: 8.h),
                    child: TweenAnimationBuilder<double>(
                      tween: Tween<double>(begin: 0, end: 1),
                      duration: const Duration(milliseconds: 260),
                      builder: (BuildContext _, double t, Widget? child) => Opacity(
                        opacity: t,
                        child: Transform.translate(offset: Offset(0, 6 * (1 - t)), child: child),
                      ),
                      child: Text(_setting ? _needs.doneLine : 'تم إرسال عرضك',
                          textAlign: TextAlign.center,
                          style: TextStyle(fontSize: 14.r, color: MyStyles.c2, fontWeight: FontWeight.bold)),
                    ),
                  )
                : const SizedBox(width: double.infinity),
          ),
        ],
      ),
    );
  }

  /// «إرسال العرض», which shrinks to a circle with a spinner as the offer goes and turns into a ✓ once it went (the owner,
  /// 15 Nov 2026).
  /// The very send this door was just refused, over the very same project (APP-RE-STUCK): not offered again.
  /// Never while a box on screen holds what it cannot read: the values it would be asked about are not what was typed, and the box's own sentence
  /// is what the person must read, not this line beside it.
  bool get _stuck => _firstHeld() == null && (widget.refusedAlready?.call(_values) ?? false);

  Widget _sendButton() {
    final double height = 50.h;
    final bool round = _sending || _sent;
    // A send that waits after a 429, or that would be the one just refused, cannot be pressed.
    final bool blocked = metered || _stuck;
    return LayoutBuilder(
      builder: (BuildContext _, BoxConstraints box) => Center(
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 320),
          curve: Curves.easeInOutCubic,
          width: round ? height : box.maxWidth,
          height: height,
          decoration: BoxDecoration(
            color: blocked ? MyStyles.c2.withAlpha(120) : MyStyles.c2,
            borderRadius: BorderRadius.circular(round ? height / 2 : 14.r),
            boxShadow: <BoxShadow>[
              BoxShadow(color: MyStyles.c2.withAlpha(_sent ? 90 : 50), blurRadius: _sent ? 16 : 8, offset: const Offset(0, 3)),
            ],
          ),
          child: Material(
            type: MaterialType.transparency,
            child: InkWell(
              borderRadius: BorderRadius.circular(round ? height / 2 : 14.r),
              onTap: round || blocked ? null : _submit,
              child: Center(
                child: AnimatedSwitcher(
                  duration: const Duration(milliseconds: 240),
                  switchInCurve: Curves.easeOutBack,
                  transitionBuilder: (Widget child, Animation<double> a) =>
                      FadeTransition(opacity: a, child: ScaleTransition(scale: a, child: child)),
                  child: _sent
                      ? Icon(Icons.check_rounded, key: const ValueKey<String>('quote-sent'), size: 28.r, color: Colors.white)
                      : _sending
                          ? SizedBox(
                              key: const ValueKey<String>('quote-sending'),
                              height: 22.r,
                              width: 22.r,
                              child: const CircularProgressIndicator(strokeWidth: 2.4, color: Colors.white),
                            )
                          : FittedBox(
                              key: const ValueKey<String>('quote-send'),
                              fit: BoxFit.scaleDown,
                              child: Row(
                                mainAxisSize: MainAxisSize.min,
                                children: <Widget>[
                                  Text(_setting ? _needs.sendLabel : 'إرسال العرض',
                                      style: TextStyle(fontSize: 15.r, color: Colors.white, fontWeight: FontWeight.bold)),
                                  SizedBox(width: 8.w),
                                  Icon(Icons.send_rounded, size: 18.r, color: Colors.white),
                                ],
                              ),
                            ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  /// A white card on the sheet's ground: an icon in a green disc, the title, then the fields.
  Widget _section({required IconData icon, required String title, required List<Widget> children}) {
    return Container(
      margin: EdgeInsets.only(bottom: 12.h),
      padding: EdgeInsets.all(14.r),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16.r),
        border: Border.all(color: _line),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Row(
            children: <Widget>[
              Container(
                width: 30.r,
                height: 30.r,
                decoration: const BoxDecoration(color: _tint, shape: BoxShape.circle),
                child: Icon(icon, size: 16.r, color: MyStyles.c2),
              ),
              SizedBox(width: 10.w),
              Expanded(
                child: Text(title,
                    textAlign: TextAlign.right,
                    style: TextStyle(fontSize: 13.5.r, color: Colors.black87, fontWeight: FontWeight.bold)),
              ),
            ],
          ),
          SizedBox(height: 12.h),
          ...children,
        ],
      ),
    );
  }

  /// One look for a choice: a grey track and the picked answer as a green pill.
  Widget _choiceRow<T>({
    required List<T> options,
    required T selected,
    required String Function(T) label,
    required ValueChanged<T>? onPick,
  }) {
    return Container(
      padding: EdgeInsets.all(4.r),
      decoration: BoxDecoration(color: _fill, borderRadius: BorderRadius.circular(12.r)),
      child: Row(
        children: <Widget>[
          for (final T option in options)
            Expanded(
              child: GestureDetector(
                behavior: HitTestBehavior.opaque,
                onTap: onPick == null ? null : () => onPick(option),
                child: AnimatedContainer(
                  duration: const Duration(milliseconds: 180),
                  curve: Curves.easeOut,
                  padding: EdgeInsets.symmetric(vertical: 10.h, horizontal: 4.w),
                  decoration: BoxDecoration(
                    color: option == selected ? MyStyles.c2 : Colors.transparent,
                    borderRadius: BorderRadius.circular(9.r),
                    boxShadow: option == selected
                        ? const <BoxShadow>[BoxShadow(color: Color(0x22000000), blurRadius: 6, offset: Offset(0, 2))]
                        : null,
                  ),
                  child: Text(
                    label(option),
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      fontSize: 12.5.r,
                      fontWeight: FontWeight.bold,
                      color: option == selected ? Colors.white : Colors.black54,
                    ),
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }

  Widget _addButton(String text, {required VoidCallback? onTap, Key? key}) => Align(
        alignment: AlignmentDirectional.centerStart,
        child: TextButton.icon(
          key: key,
          onPressed: onTap,
          icon: Icon(Icons.add_rounded, size: 18.r),
          label: Text(text, style: TextStyle(fontSize: 12.5.r, fontWeight: FontWeight.bold)),
          style: TextButton.styleFrom(foregroundColor: MyStyles.c2),
        ),
      );

  Widget _dayButton({required Key key, required String label, required String day, VoidCallback? onTap, bool white = false}) {
    return InkWell(
      key: key,
      borderRadius: BorderRadius.circular(12.r),
      onTap: onTap,
      child: Container(
        padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 10.h),
        decoration: BoxDecoration(color: white ? Colors.white : _fill, borderRadius: BorderRadius.circular(12.r)),
        child: Row(
          children: <Widget>[
            Icon(Icons.calendar_today_outlined, size: 15.r, color: onTap == null ? Colors.black26 : AppTheme.accent),
            SizedBox(width: 6.w),
            Expanded(
              child: Text(
                day.isEmpty ? label : quoteDayLabel(day, today: widget.today),
                textAlign: TextAlign.right,
                style: TextStyle(
                  fontSize: 12.r,
                  color: day.isEmpty ? Colors.black38 : Colors.black87,
                  fontWeight: day.isEmpty ? FontWeight.normal : FontWeight.w600,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  /// Over a sheet opened on its kept draft: what it is, and «تجاهل», which goes back to the offer as it is (the request form's
  /// words and look).
  Widget _draftBanner() => Container(
        key: const ValueKey<String>('quote-draft-restored'),
        margin: EdgeInsets.only(bottom: 12.h),
        padding: EdgeInsets.fromLTRB(12.w, 4.h, 4.w, 4.h),
        decoration: BoxDecoration(
          color: const Color(0xFFEFF6EE),
          borderRadius: BorderRadius.circular(12.r),
          border: Border.all(color: const Color(0xFFC7DFC4)),
        ),
        child: Row(
          children: <Widget>[
            Icon(Icons.history, size: 18.r, color: const Color(0xFF2E6B33)),
            SizedBox(width: 8.w),
            Expanded(
              child: Text(kQuoteDraftRestored,
                  textAlign: TextAlign.right, style: TextStyle(fontSize: 12.r, height: 1.5, color: const Color(0xFF2E6B33))),
            ),
            TextButton(
              key: const ValueKey<String>('quote-draft-discard'),
              onPressed: _busy ? null : _discardDraft,
              child: Text(kQuoteDraftDiscard, style: TextStyle(fontSize: 12.r)),
            ),
          ],
        ),
      );

  Widget _historyHint() {
    final BidHistory h = widget.history!;
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 8.h),
      decoration: BoxDecoration(color: _tint, borderRadius: BorderRadius.circular(10.r)),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Icon(Icons.history, size: 14.r, color: AppTheme.accent),
          SizedBox(width: 8.w),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                Text(
                  'عروضك السابقة: من ${priceFigureOf(h.lowest)} إلى ${priceLabelOf(h.highest)}',
                  textAlign: TextAlign.right,
                  textDirection: TextDirection.rtl,
                  style: TextStyle(fontSize: 10.r, color: Colors.black87),
                ),
                if (h.hasWon) ...<Widget>[
                  SizedBox(height: 2.h),
                  Text(
                    h.wonLowest == h.wonHighest
                        ? 'المقبولة منها: ${priceLabelOf(h.wonLowest)}'
                        : 'المقبولة منها: من ${priceFigureOf(h.wonLowest)} إلى ${priceLabelOf(h.wonHighest)}',
                    textAlign: TextAlign.right,
                    textDirection: TextDirection.rtl,
                    style: TextStyle(fontSize: 10.r, color: Colors.black54),
                  ),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }

  /// The small grey line under a field that says what it is for.
  Widget _caption(String text, {bool red = false, Key? key}) => Padding(
        padding: EdgeInsets.only(top: 5.h, right: 4.w),
        child: Text(
          text,
          key: key,
          textAlign: TextAlign.right,
          style: TextStyle(fontSize: 10.5.r, color: red ? Colors.red.shade700 : Colors.black45, height: 1.4),
        ),
      );

  Widget _label(String text) => Text(
        text,
        textAlign: TextAlign.right,
        style: TextStyle(fontSize: 12.r, color: Colors.black54, fontWeight: FontWeight.w600),
      );

  /// A number of riyals: any digits the keyboard sends (١٢٣ and ۱۲۳ too), shown grouped as they are typed (150,000), so a missing or
  /// an extra zero is seen before it is sent (§1.4b items 1 and 2). A text it cannot read cleanly (a fraction, a comma that is no grouping, a
  /// letter, more than a price can be) is kept as typed and named under the box by [_amountSentence]: nothing is turned into another number and
  /// nothing is refused at the key (offrw MONEY B1a).
  Widget _amountField({
    required Key key,
    required _AmountBox box,
    required TextEditingController controller,
    required String hint,
    bool prominent = false,
    bool enabled = true,
    bool white = false,
  }) {
    return Container(
      key: _boxKey(box.id),
      padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: prominent ? 6.h : 3.h),
      decoration: BoxDecoration(
        color: white ? Colors.white : _fill,
        borderRadius: BorderRadius.circular(12.r),
        // The box the refused send named (the footer says its sentence, so its own copy is hidden): a red outline says WHICH box it is.
        border: _gated(box) ? Border.all(color: Colors.red.shade700, width: 1.4) : null,
      ),
      // A LINE or a STAGE amount shares its row (a line's name and its delete button; a stage's end date), and at the phone's large text its digits
      // outgrew it: at text x1.3 a line's «100,000,000» was cut, and at x2.0 on a 360 dp phone even «25,000» was. A box never overflows, it scrolls, and
      // it keeps the caret's end in sight, so the FRONT digits went and the number read as another (offrw NUMBER-BOX-FIT, 6 Dec 2026, measured through
      // this sheet). Its digits are sized now so the widest whole amount it may hold, «100,000,000» (kMaxQuotePrice), fits: 14.r wherever it fits, so a
      // phone at text x1.0 draws exactly what it drew, and never smaller than the size x1.0 draws (goods' NumberBoxFit, E13). The room for the digits is
      // the field's width less the «ريال» suffix and the caret: with no border and a dense decorator there is no other gap (measured: 0.0 px at every
      // scale). The total keeps its 18.r: it has the sheet's width and room to spare at x2.0.
      child: prominent
          ? _amountInput(key: key, controller: controller, hint: hint, enabled: enabled, prominent: true, fontSize: 18.r)
          : NumberBoxFit(
              wholeText: widestLegalNumberText(places: 0, max: kMaxQuotePrice),
              base: 14.r,
              reserved: _amountReserved,
              builder: (BuildContext context, double fontSize) =>
                  _amountInput(key: key, controller: controller, hint: hint, enabled: enabled, prominent: false, fontSize: fontSize),
            ),
    );
  }

  /// The suffix «ريال» of an amount box, as the box draws it (and as [NumberBoxFit] takes it from the box's room).
  TextStyle get _amountSuffixStyle => TextStyle(fontSize: 11.r, color: Colors.black54);

  /// What an amount box's width spends on anything but its digits, inside its padding: the suffix «ريال» at the user's text size, and the caret.
  double _amountReserved(BuildContext context) =>
      numberBoxTextWidth(context, 'ريال', Theme.of(context).textTheme.bodyLarge!.merge(_amountSuffixStyle)) + kNumberBoxCaret;

  /// The width of a line's remove button: an IconButton at VisualDensity.compact (48 less 8).
  static const double _lineRemoveWidth = 40;

  /// Whether a line's amount, in its 4/9 of a row [rowWidth] wide, cannot hold the widest whole amount even at the smallest size its digits may
  /// take (the floor: the size text x1.0 draws). Then it goes on its own line.
  bool _lineAmountNeedsItsOwnLine(BuildContext context, double rowWidth) {
    if (!rowWidth.isFinite) return false;
    final double share = (rowWidth - 6.w - _lineRemoveWidth) * 4 / 9;
    final double room = share - 2 * 10.w - _amountReserved(context);
    final double base = 14.r;
    final String widest = widestOfItsShape(context, widestLegalNumberText(places: 0, max: kMaxQuotePrice), numberBoxInputStyle(context, base));
    return numberBoxTextWidth(context, widest, numberBoxInputStyle(context, numberBoxFloor(context, base))) > room;
  }

  Widget _amountInput({
    required Key key,
    required TextEditingController controller,
    required String hint,
    required bool enabled,
    required bool prominent,
    required double fontSize,
  }) {
    return TextField(
      key: key,
      controller: controller,
      enabled: enabled,
      onChanged: (_) => _changed(),
      keyboardType: TextInputType.number,
      inputFormatters: const <TextInputFormatter>[RiyalAmountFormatter()],
      // Digits stay left-to-right inside the RTL sheet.
      textDirection: TextDirection.ltr,
      textAlign: TextAlign.right,
      style: TextStyle(
        fontSize: fontSize,
        color: Colors.black87,
        fontWeight: prominent ? FontWeight.bold : FontWeight.normal,
      ),
      decoration: InputDecoration(
        isDense: true,
        border: InputBorder.none,
        hintText: hint,
        hintStyle: TextStyle(fontSize: 11.r, color: Colors.black38),
        suffixText: 'ريال',
        suffixStyle: _amountSuffixStyle,
      ),
    );
  }

  Widget _plainField({
    required Key key,
    required TextEditingController controller,
    required String hint,
    required int maxLength,
    bool enabled = true,
    bool white = false,
  }) {
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 3.h),
      decoration: BoxDecoration(color: white ? Colors.white : _fill, borderRadius: BorderRadius.circular(12.r)),
      child: TextField(
        key: key,
        controller: controller,
        enabled: enabled,
        onChanged: (_) => _changed(),
        maxLength: maxLength,
        textAlign: TextAlign.right,
        style: TextStyle(fontSize: 13.r, color: Colors.black87),
        decoration: InputDecoration(
          isDense: true,
          counterText: '',
          border: InputBorder.none,
          hintText: hint,
          hintStyle: TextStyle(fontSize: 11.r, color: Colors.black38),
        ),
      ),
    );
  }

  Widget _textField({
    required Key key,
    required TextEditingController controller,
    required String hint,
    int? maxLength,
    List<TextInputFormatter>? formatters,
    required int maxLines,
  }) {
    return TextField(
      key: key,
      controller: controller,
      enabled: !_busy,
      onChanged: (_) => _changed(),
      maxLines: maxLines,
      // The message is bounded in code points by [formatters] and counted under the field; the others by the field's own count.
      maxLength: maxLength,
      inputFormatters: formatters,
      textAlign: TextAlign.right,
      style: TextStyle(fontSize: 13.r, color: Colors.black87, height: 1.5),
      decoration: InputDecoration(
        hintText: hint,
        hintStyle: TextStyle(fontSize: 12.r, color: Colors.black38),
        counterStyle: TextStyle(fontSize: 10.r, color: Colors.black38),
        filled: true,
        fillColor: _fill,
        contentPadding: EdgeInsets.all(12.r),
        border: OutlineInputBorder(borderRadius: BorderRadius.circular(12.r), borderSide: BorderSide.none),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12.r),
          borderSide: BorderSide(color: MyStyles.c2, width: 1.2),
        ),
      ),
    );
  }
}
