// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// A price talk's three sheets (the owner, 18 Nov 2026, first-hand: «when the user suggest another price they have to attach
// a message with it and the contractor can 1-accept 2-reject 3-or send another price to the user with a message that the
// user can accept reject or modify with a message too … and so on till one agrees»; on the milestones: «they should see
// modify the milestones prices so they edit then accept»). The server's rules (0489) are asked here first, in its units:
//   «سعر جديد» — a price above zero, not the one on the table, and a message that is not blank, at most 280 CODE POINTS;
//                on the contractor's staged offer, the milestones re-split to add up to it, sent with the round. No days: a
//                round is about the price (the offer plan, §6: a period is two dates, and a round moves none of them);
//   «رفض السعر» — an optional reason, at most 280 code points;
//   «عدّل مبالغ المراحل» — the contractor accepting a price their milestones do not add up to: re-split, then accept, in
//                one write.
// Each sheet files its round through the cubit, says a refusal inside itself and stays open, and pops `true` once filed.
// Every amount is typed as the offer's own sheet types it: any digits the keyboard sends (١٢٣ too), grouped as typed (§14.10).
// A re-split milestone keeps its name and its end date, shown beside its amount: a round moves only the amounts (§14.4; the
// door keeps each end date by its key, and refuses a dated offer's milestones sent undated, `stages_undated`).
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/asked_service_model.dart';
import '../../../data/models/service_application_model.dart';
import '../../../data/text_cut.dart';
import '../../../logic/users_cubit/user_cubit.dart';
import '../../../styles/my_style.dart';
import '../home/profile_section.dart';
import '../project_plan/plan_widgets.dart' show formatAmount, formatRiyals;
import '../properties/board_filters_sheet.dart' show GroupedDigitsFormatter;
import 'quote_form.dart' show quoteAmountOf, quoteAmountText;
import 'quote_terms.dart' show riyadhToday, stageEndLabel;

const String kNewPriceTitle = 'سعر جديد';
const String kNewPriceSend = 'إرسال السعر';
const String kNewPriceField = 'السعر الجديد';
const String kNewPriceMessageField = 'رسالتك';
const String kSamePriceLine = 'هذا هو السعر الحالي، اكتب سعرًا مختلفًا';
const String kMessageRequiredLine = 'اكتب رسالة مع السعر';
const String kMessageTooLongLine = 'الرسالة أطول من 280 حرفًا';
const String kStagesMustMatchLine = 'عدّل مبالغ المراحل لتساوي السعر الجديد';
const String kDeclinePriceLabel = 'رفض السعر';
const String kDeclineReasonField = 'سبب الرفض (اختياري)';
const String kStagesSheetTitle = 'عدّل مبالغ المراحل';
const String kStagesSheetSave = 'حفظ وقبول السعر';

/// The acceptance's button, naming the price it accepts: «قبول السعر 38,000 ريال».
String acceptPriceLabel(num price) => 'قبول السعر ${formatRiyals(price)}';

/// «المجموع 30,000 من 38,000 ريال».
String stagesSumLine(num sum, num price) => 'المجموع ${formatAmount(sum)} من ${formatRiyals(price)}';

/// «سعر جديد» for either side. [asContractor]: the contractor's own sheet, which carries the milestones of a staged offer.
Future<bool> showNewPriceSheet(
  BuildContext context, {
  required UsersCubit usersCubit,
  required AskedService askedService,
  required ServiceApplication application,
  required bool asContractor,
}) async =>
    await _sheet(
      context,
      (BuildContext _) => _NewPriceSheet(
        usersCubit: usersCubit,
        askedService: askedService,
        application: application,
        asContractor: asContractor,
      ),
    );

/// «رفض السعر»: the other side's latest price, refused with an optional reason.
Future<bool> showDeclinePriceSheet(
  BuildContext context, {
  required UsersCubit usersCubit,
  required AskedService askedService,
  required ServiceApplication application,
}) async =>
    await _sheet(
      context,
      (BuildContext _) =>
          _DeclineSheet(usersCubit: usersCubit, askedService: askedService, application: application),
    );

/// «عدّل مبالغ المراحل»: the contractor accepting the customer's price on a staged offer whose milestones do not add up to it.
Future<bool> showStagesToAcceptSheet(
  BuildContext context, {
  required UsersCubit usersCubit,
  required AskedService askedService,
  required ServiceApplication application,
}) async =>
    await _sheet(
      context,
      (BuildContext _) =>
          _StagesToAcceptSheet(usersCubit: usersCubit, askedService: askedService, application: application),
    );

Future<bool> _sheet(BuildContext context, WidgetBuilder builder) async {
  // Each sheet owns its fields and disposes them itself, once its route is gone (rev22, API-ONLY O-2).
  final bool? filed = await showModalBottomSheet<bool>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * 0.9),
    backgroundColor: Colors.transparent,
    builder: builder,
  );
  return filed ?? false;
}

/// An amount of riyals as the offer's sheet types one: any digits, grouped as typed («38,000»), at most nine of them.
List<TextInputFormatter> get _amountFormatters => <TextInputFormatter>[GroupedDigitsFormatter(9)];

InputDecoration _field(String hint, {String? suffix}) => InputDecoration(
      labelText: hint,
      suffixText: suffix,
      filled: true,
      fillColor: Colors.white,
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(10.r), borderSide: BorderSide.none),
    );

const Color _errorRed = Color(0xFFB3261E);

/// A sheet's frame: its title, a line under it, its fields, a refusal, and its button.
Widget _frame(
  BuildContext context, {
  required String title,
  String? line,
  required List<Widget> children,
  String? error,
  required Widget button,
}) {
  return Padding(
    padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom),
    child: Directionality(
      textDirection: TextDirection.rtl,
      child: Container(
        decoration: BoxDecoration(
          color: MyStyles.c1,
          borderRadius: BorderRadius.vertical(top: Radius.circular(20.r)),
        ),
        child: SingleChildScrollView(
          padding: EdgeInsets.all(16.r),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              Text(title, style: TextStyle(fontSize: 15.r, fontWeight: FontWeight.bold)),
              if (line != null) ...<Widget>[
                SizedBox(height: 4.h),
                Text(line, key: const ValueKey<String>('priceSheetLine'), style: TextStyle(fontSize: 11.5.r, color: Colors.black54)),
              ],
              SizedBox(height: 12.h),
              ...children,
              if (error != null) ...<Widget>[
                SizedBox(height: 6.h),
                Text(error, key: const ValueKey<String>('priceSheetError'), style: TextStyle(fontSize: 11.5.r, color: _errorRed)),
              ],
              SizedBox(height: 10.h),
              button,
            ],
          ),
        ),
      ),
    ),
  );
}

/// A message's field with its count in CODE POINTS — what the server counts (0489's `round_note_long`, Ajv's maxLength),
/// not what a field's own `maxLength` counts (a letter with its marks as one): «280 / 280» is the most the door takes.
class _MessageField extends StatelessWidget {
  const _MessageField({required this.controller, required this.hint, required this.onChanged});

  final TextEditingController controller;
  final String hint;
  final VoidCallback onChanged;

  @override
  Widget build(BuildContext context) {
    final int n = codePointCount(controller.text);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        TextField(
          key: const ValueKey<String>('priceSheetMessage'),
          controller: controller,
          minLines: 2,
          maxLines: 4,
          onChanged: (_) => onChanged(),
          decoration: _field(hint),
        ),
        Align(
          alignment: AlignmentDirectional.centerEnd,
          child: Text(
            '$n / ${QuoteRound.maxNoteLength}',
            key: const ValueKey<String>('priceSheetCount'),
            textDirection: TextDirection.ltr,
            style: TextStyle(fontSize: 10.5.r, color: n > QuoteRound.maxNoteLength ? _errorRed : Colors.black45),
          ),
        ),
      ],
    );
  }
}

/// The milestones' amounts, each editable beside its name and its end date, and their running sum against [price].
class _StageAmounts {
  _StageAmounts(List<ProposedStage> stages)
      : stages = <ProposedStage>[...stages],
        controllers = <TextEditingController>[
          for (final ProposedStage s in stages) TextEditingController(text: quoteAmountText(s.amount)),
        ];

  final List<ProposedStage> stages;
  final List<TextEditingController> controllers;

  num amountAt(int i) => quoteAmountOf(controllers[i].text);

  num get sum {
    num total = 0;
    for (int i = 0; i < stages.length; i++) {
      total += amountAt(i);
    }
    return total;
  }

  /// The milestones as typed: each keeps its key, title, days, words and end date (0501: a round moves no date); only its
  /// amount moves.
  List<ProposedStage> get typed => <ProposedStage>[
        for (int i = 0; i < stages.length; i++)
          ProposedStage(
            id: stages[i].id,
            title: stages[i].title,
            amount: amountAt(i),
            durationDays: stages[i].durationDays,
            note: stages[i].note,
            endsOn: stages[i].endsOn,
          ),
      ];

  void dispose() {
    for (final TextEditingController c in controllers) {
      c.dispose();
    }
  }

  /// Each milestone: its name, when it ends as the offer's cards say it («حتى 15 ديسمبر»; an older offer's, its days), and
  /// under them its amount across the sheet's width, as the offer's sheet lays a milestone's price under its name. Beside
  /// the name, two fifths of a 360-wide phone cut «1,250,000» short, and at text ×1.3 ran every amount into «ريال» (drawn in
  /// the phone's own face, 21 Nov 2026). [today] is the Riyadh day the end is said against.
  List<Widget> rows({required num price, required VoidCallback onChanged, required String today}) => <Widget>[
        for (int i = 0; i < stages.length; i++)
          Padding(
            padding: EdgeInsets.only(bottom: 10.h),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                Text(stages[i].title,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(fontSize: 12.5.r, fontWeight: FontWeight.w700)),
                if (stageEndLabel(stages[i], today: today) case final String end when end.isNotEmpty)
                  Text(end,
                      key: ValueKey<String>('priceSheetStageEnd-${stages[i].id}'),
                      style: TextStyle(fontSize: 11.5.r, color: Colors.black54)),
                SizedBox(height: 6.h),
                TextField(
                  key: ValueKey<String>('priceSheetStage-${stages[i].id}'),
                  controller: controllers[i],
                  keyboardType: TextInputType.number,
                  inputFormatters: _amountFormatters,
                  // Digits stay left-to-right inside the RTL sheet, as the offer's sheet keeps them.
                  textDirection: TextDirection.ltr,
                  textAlign: TextAlign.right,
                  onChanged: (_) => onChanged(),
                  // «المبلغ» says itself inside an empty box and never floats: the milestone's name over the box is its
                  // label, and a floating one sat on the «حتى» line above it.
                  decoration: _field('المبلغ', suffix: 'ريال').copyWith(floatingLabelBehavior: FloatingLabelBehavior.never),
                ),
              ],
            ),
          ),
        Text(
          stagesSumLine(sum, price),
          key: const ValueKey<String>('priceSheetStagesSum'),
          style: TextStyle(
            fontSize: 12.r,
            fontWeight: FontWeight.w700,
            color: sum == price ? MyStyles.c2 : _errorRed,
          ),
        ),
      ];
}

class _NewPriceSheet extends StatefulWidget {
  const _NewPriceSheet({
    required this.usersCubit,
    required this.askedService,
    required this.application,
    required this.asContractor,
  });

  final UsersCubit usersCubit;
  final AskedService askedService;
  final ServiceApplication application;
  final bool asContractor;

  @override
  State<_NewPriceSheet> createState() => _NewPriceSheetState();
}

class _NewPriceSheetState extends State<_NewPriceSheet> {
  final TextEditingController _price = TextEditingController();
  final TextEditingController _note = TextEditingController();
  // The contractor's own sheet on an offer whose milestones carry amounts: they are re-split with the price (0489).
  late final _StageAmounts? _stages =
      widget.asContractor && widget.application.stagesPriced ? _StageAmounts(widget.application.proposedStages) : null;
  String? _error;
  bool _sending = false;

  @override
  void dispose() {
    _price.dispose();
    _note.dispose();
    _stages?.dispose();
    super.dispose();
  }

  num get _typedPrice => quoteAmountOf(_price.text);

  Future<void> _send() async {
    final num price = _typedPrice;
    if (price <= 0 || price > kMaxQuotePrice) {
      setState(() => _error = 'اكتب سعرًا صحيحًا بالأرقام');
      return;
    }
    if (price == widget.application.standingPrice) {
      setState(() => _error = kSamePriceLine);
      return;
    }
    if (_note.text.trim().isEmpty) {
      setState(() => _error = kMessageRequiredLine);
      return;
    }
    if (codePointCount(_note.text) > QuoteRound.maxNoteLength) {
      setState(() => _error = kMessageTooLongLine);
      return;
    }
    final _StageAmounts? stages = _stages;
    if (stages != null && stages.sum != price) {
      setState(() => _error = kStagesMustMatchLine);
      return;
    }
    setState(() {
      _sending = true;
      _error = null;
    });
    final QuoteRound? filed = await widget.usersCubit.fileQuoteRound(
      askedService: widget.askedService,
      application: widget.application,
      kind: RoundKind.counter,
      price: price,
      note: _note.text,
      stages: stages?.typed,
    );
    if (!mounted) return;
    if (filed == null) {
      setState(() {
        _sending = false;
        _error = widget.usersCubit.lastQuoteFailure ?? 'تعذر إرسال السعر، حاول مرة أخرى';
      });
      return;
    }
    Navigator.of(context).pop(true);
  }

  @override
  Widget build(BuildContext context) {
    final num standing = widget.application.standingPrice;
    return _frame(
      context,
      title: kNewPriceTitle,
      line: standing > 0 ? 'السعر الحالي ${formatRiyals(standing)}' : null,
      error: _error,
      children: <Widget>[
        TextField(
          key: const ValueKey<String>('priceSheetPrice'),
          controller: _price,
          keyboardType: TextInputType.number,
          inputFormatters: _amountFormatters,
          textDirection: TextDirection.ltr,
          textAlign: TextAlign.right,
          onChanged: (_) => setState(() {}),
          decoration: _field(kNewPriceField, suffix: 'ريال'),
        ),
        SizedBox(height: 10.h),
        _MessageField(controller: _note, hint: kNewPriceMessageField, onChanged: () => setState(() {})),
        if (_stages case final _StageAmounts stages) ...<Widget>[
          SizedBox(height: 10.h),
          Text(kStagesMustMatchLine, style: TextStyle(fontSize: 12.r, fontWeight: FontWeight.bold)),
          SizedBox(height: 8.h),
          ...stages.rows(price: _typedPrice, onChanged: () => setState(() {}), today: riyadhToday()),
        ],
      ],
      button: ProfileActionButton(
        key: const ValueKey<String>('priceSheetSend'),
        text: kNewPriceSend,
        icon: Icons.send,
        busy: _sending,
        onTap: _send,
      ),
    );
  }
}

class _DeclineSheet extends StatefulWidget {
  const _DeclineSheet({required this.usersCubit, required this.askedService, required this.application});

  final UsersCubit usersCubit;
  final AskedService askedService;
  final ServiceApplication application;

  @override
  State<_DeclineSheet> createState() => _DeclineSheetState();
}

class _DeclineSheetState extends State<_DeclineSheet> {
  final TextEditingController _note = TextEditingController();
  String? _error;
  bool _sending = false;

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    if (codePointCount(_note.text) > QuoteRound.maxNoteLength) {
      setState(() => _error = kMessageTooLongLine);
      return;
    }
    setState(() {
      _sending = true;
      _error = null;
    });
    final QuoteRound? filed = await widget.usersCubit.fileQuoteRound(
      askedService: widget.askedService,
      application: widget.application,
      kind: RoundKind.declined,
      note: _note.text,
    );
    if (!mounted) return;
    if (filed == null) {
      setState(() {
        _sending = false;
        _error = widget.usersCubit.lastQuoteFailure ?? 'تعذر إرسال ردك، حاول مرة أخرى';
      });
      return;
    }
    Navigator.of(context).pop(true);
  }

  @override
  Widget build(BuildContext context) {
    return _frame(
      context,
      title: kDeclinePriceLabel,
      line: 'رفض السعر المقترح ${formatRiyals(widget.application.standingPrice)}',
      error: _error,
      children: <Widget>[
        _MessageField(controller: _note, hint: kDeclineReasonField, onChanged: () => setState(() {})),
      ],
      button: ProfileActionButton(
        key: const ValueKey<String>('declineSheetSend'),
        text: kDeclinePriceLabel,
        icon: Icons.close,
        color: _errorRed,
        busy: _sending,
        onTap: _send,
      ),
    );
  }
}

class _StagesToAcceptSheet extends StatefulWidget {
  const _StagesToAcceptSheet({required this.usersCubit, required this.askedService, required this.application});

  final UsersCubit usersCubit;
  final AskedService askedService;
  final ServiceApplication application;

  @override
  State<_StagesToAcceptSheet> createState() => _StagesToAcceptSheetState();
}

class _StagesToAcceptSheetState extends State<_StagesToAcceptSheet> {
  late final _StageAmounts _stages = _StageAmounts(widget.application.proposedStages);
  String? _error;
  bool _sending = false;

  num get _price => widget.application.standingPrice;

  @override
  void dispose() {
    _stages.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (_stages.sum != _price) return;
    setState(() {
      _sending = true;
      _error = null;
    });
    final QuoteRound? filed = await widget.usersCubit.fileQuoteRound(
      askedService: widget.askedService,
      application: widget.application,
      kind: RoundKind.accepted,
      price: _price,
      stages: _stages.typed,
    );
    if (!mounted) return;
    if (filed == null) {
      setState(() {
        _sending = false;
        _error = widget.usersCubit.lastQuoteFailure ?? 'تعذر إرسال ردك، حاول مرة أخرى';
      });
      return;
    }
    Navigator.of(context).pop(true);
  }

  @override
  Widget build(BuildContext context) {
    final bool matches = _stages.sum == _price;
    return _frame(
      context,
      title: kStagesSheetTitle,
      line: 'عدّل مبالغ المراحل لتطابق السعر الجديد: ${formatRiyals(_price)}',
      error: _error,
      children: _stages.rows(price: _price, onChanged: () => setState(() {}), today: riyadhToday()),
      button: SizedBox(
        height: 42.h,
        child: ElevatedButton(
          key: const ValueKey<String>('stagesSheetSave'),
          style: ElevatedButton.styleFrom(
            backgroundColor: MyStyles.c2,
            foregroundColor: Colors.white,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10.r)),
          ),
          onPressed: matches && !_sending ? _save : null,
          child: _sending
              ? SizedBox(width: 18.r, height: 18.r, child: const CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
              : Text(kStagesSheetSave, style: TextStyle(fontSize: 13.r, fontWeight: FontWeight.bold)),
        ),
      ),
    );
  }
}
