// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../../data/models/my_offer.dart';
import '../../../data/models/service_application_model.dart';
import '../project_plan/plan_widgets.dart';
import '../../../styles/app_theme.dart';
import '../../../styles/my_style.dart';

/// What is wrong with a staged bid's milestones, as the sentence the sheet shows — or null.
///
/// A milestone with no name is a row the contractor started and did not finish, and it would reach
/// the customer as «مرحلة». Its amount and its duration are held where the whole quote's own are
/// (`kMaxQuotePrice`, `kMaxQuoteDurationDays`): past them the API refuses the WHOLE save with a
/// sentence that names no field, and one extra zero typed on one stage loses the quote (rev,
/// H5-1b-3a). Said here, by name, before anything is sent.
String? stageProblem(List<ProposedStage> stages) {
  for (final ProposedStage stage in stages) {
    if (stage.title.trim().isEmpty) return 'اكتب اسمًا لكل مرحلة في عرضك';
    if (stage.amount < 0 || stage.amount > kMaxQuotePrice) return 'اكتب مبلغًا صحيحًا لكل مرحلة';
    if (stage.durationDays < 0 || stage.durationDays > kMaxQuoteDurationDays) {
      return 'اكتب مدة صحيحة بالأيام لكل مرحلة';
    }
  }
  return null;
}

/// A new milestone's id: one no milestone on the list carries.
///
/// Minted from the largest `p<n>` in use, never from the list's length — after «p2» is removed
/// from p1, p2, p3 the length says «p3», which is still there. Two milestones with one id are one
/// key twice, and the API refuses the whole save for it (0303 `duplicate_stage`) with a sentence
/// the contractor could not act on: the ids are never shown. An id of another shape (one a quote
/// was filed with elsewhere) never matches `p<n>`, so it cannot collide with the next one.
String nextStageId(List<ProposedStage> stages) {
  int top = 0;
  for (final ProposedStage s in stages) {
    final Match? m = RegExp(r'^p(\d+)$').firstMatch(s.id);
    final int n = m == null ? 0 : int.parse(m.group(1)!);
    if (n > top) top = n;
  }
  return 'p${top + 1}';
}

/// The form a contractor fills in to bid on a project.
///
/// Presentational on purpose: it owns no controllers, does no validation and
/// writes nothing. The caller owns all three, which is what keeps a single
/// place able to report "تم إرسال عرضك" only after a completed write.
///
/// ## Why the price is optional
///
/// Everything here except the message may be left blank, and the form says so
/// rather than hiding it behind a rejected submit. A general contractor cannot
/// price a villa from a paragraph of text — "السعر بعد معاينة الموقع" is the
/// honest professional answer, and a form that refuses it just collects
/// invented numbers, which is worse than collecting none. The comparison view
/// the customer sees is built to handle an unpriced offer as a first-class
/// case, not as missing data.
/// Whether «تفصيل التكلفة» and the stated price disagree by more than a riyal: the red line under
/// the lines, and the question «إرسال العرض» asks before such an offer goes. One rule for both.
bool breakdownDisagrees(num parts, num stated) => parts > 0 && stated > 0 && (parts - stated).abs() > 1;

/// The question asked before an offer whose lines do not add up to its price is sent — asked,
/// not refused: a round price over an itemised estimate is an honest offer. The site's
/// OfferFormLive asks the same words.
const String kBreakdownMismatchTitle = 'مجموع البنود لا يساوي المبلغ المعلن';
const String kBreakdownSendAnyway = 'إرسال كما هو';
const String kBreakdownEdit = 'تعديل';
String breakdownMismatchText(num parts, num stated) =>
    'مجموع البنود ${formatAmount(parts)} ريال، والمبلغ المعلن ${formatAmount(stated)} ريال. سيرى العميل هذا الفرق في عرضك.';

class QuoteFormSheet extends StatelessWidget {
  const QuoteFormSheet({
    Key? key,
    required this.isEditing,
    required this.messageController,
    required this.priceController,
    required this.durationController,
    required this.validityController,
    required this.materials,
    required this.onMaterialsChanged,
    required this.labourController,
    required this.materialsCostController,
    required this.equipmentController,
    required this.otherCostController,
    required this.vat,
    required this.onVatChanged,
    required this.stages,
    required this.onStagesChanged,
    required this.onSubmit,
    required this.sending,
    this.error,
    this.history,
  }) : super(key: key);

  final bool isEditing;
  final TextEditingController messageController;
  final TextEditingController priceController;
  final TextEditingController durationController;

  /// Days the quoted price is held for. Optional — see
  /// [ServiceApplication.validDays] for why the trade needs it at all.
  final TextEditingController validityController;

  final QuoteMaterials materials;
  final ValueChanged<QuoteMaterials> onMaterialsChanged;

  /// The four lines of «تفصيل التكلفة». Optional: an offer without them is the
  /// offer this app has always accepted, and the section stays collapsed until
  /// the contractor opens it.
  final TextEditingController labourController;
  final TextEditingController materialsCostController;
  final TextEditingController equipmentController;
  final TextEditingController otherCostController;

  /// Whether the stated price includes VAT. The reason the breakdown is worth
  /// asking for at all: two totals are only comparable once VAT is on the same
  /// side of both.
  final QuoteVat vat;
  final ValueChanged<QuoteVat> onVatChanged;

  /// The milestones this bid offers to work in, or empty for a lump sum.
  ///
  /// Held by the caller, like every other field here — this sheet is rebuilt by
  /// a `StatefulBuilder` on every keystroke and owns nothing.
  final List<ProposedStage> stages;
  final ValueChanged<List<ProposedStage>> onStagesChanged;
  final VoidCallback onSubmit;
  final bool sending;
  final String? error;

  /// The contractor's own recent quotes, when enough of them are loaded to say
  /// anything. Reference only — nothing here pre-fills the price.
  final BidHistory? history;

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Container(
        padding: EdgeInsets.all(16.r),
        decoration: BoxDecoration(
          color: MyStyles.c1,
          borderRadius: BorderRadius.vertical(top: Radius.circular(20.r)),
        ),
        // The sheet is taller than the old message-only one and shares the
        // screen with the keyboard, so it scrolls rather than overflowing.
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              Text(
                isEditing ? 'تعديل عرضك' : 'تقديم عرض سعر',
                textAlign: TextAlign.center,
                style: MyStyles.textsmall
                    .copyWith(color: MyStyles.c2, fontWeight: FontWeight.bold),
              ),
              SizedBox(height: 4.h),
              Text(
                'العروض التي تحمل سعرًا ومدة تصل للعميل مرتبة وقابلة للمقارنة.',
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 11.r, color: Colors.black54),
              ),
              SizedBox(height: 14.h),

              _label('السعر الإجمالي'),
              SizedBox(height: 6.h),
              if (history != null && history!.isUseful) ...<Widget>[
                _historyHint(),
                SizedBox(height: 8.h),
              ],
              _field(
                controller: priceController,
                hint: 'اتركه فارغًا إذا كان السعر بعد المعاينة',
                suffix: 'ريال',
                icon: Icons.payments_outlined,
                maxLength: 9,
              ),

              SizedBox(height: 14.h),
              _label('مدة التنفيذ'),
              SizedBox(height: 6.h),
              _field(
                controller: durationController,
                hint: 'اختياري',
                suffix: 'يوم',
                icon: Icons.schedule,
                maxLength: 4,
              ),

              SizedBox(height: 14.h),
              _label('السعر ساري لمدة'),
              SizedBox(height: 6.h),
              _field(
                controller: validityController,
                hint: 'اختياري — اتركه فارغًا لسعر غير محدد المدة',
                suffix: 'يوم',
                icon: Icons.event_available_outlined,
                maxLength: 4,
              ),

              SizedBox(height: 14.h),
              _label('المواد'),
              SizedBox(height: 6.h),
              _materialsSelector(),

              SizedBox(height: 14.h),
              _label('الضريبة'),
              SizedBox(height: 6.h),
              _vatSelector(),

              SizedBox(height: 14.h),
              _label('تفصيل التكلفة (اختياري)'),
              SizedBox(height: 2.h),
              Text(
                'العميل يقارن رقمك برقم غيرك. التفصيل يشرح الفرق بدل أن يخمّنه',
                textAlign: TextAlign.right,
                style: TextStyle(fontSize: 11.r, color: Colors.black45),
              ),
              SizedBox(height: 8.h),
              _field(
                controller: labourController,
                hint: 'المصنعية',
                suffix: 'ريال',
                icon: Icons.engineering_outlined,
                maxLength: 9,
              ),
              SizedBox(height: 8.h),
              _field(
                controller: materialsCostController,
                hint: 'المواد',
                suffix: 'ريال',
                icon: Icons.inventory_2_outlined,
                maxLength: 9,
              ),
              SizedBox(height: 8.h),
              _field(
                controller: equipmentController,
                hint: 'المعدات',
                suffix: 'ريال',
                icon: Icons.precision_manufacturing_outlined,
                maxLength: 9,
              ),
              SizedBox(height: 8.h),
              _field(
                controller: otherCostController,
                hint: 'أخرى (نقل، تصاريح)',
                suffix: 'ريال',
                icon: Icons.more_horiz,
                maxLength: 9,
              ),
              _breakdownTotalRow(),

              SizedBox(height: 18.h),
              _label('طريقة العرض'),
              SizedBox(height: 6.h),
              _stagedToggle(),
              if (stages.isNotEmpty) _stagesEditor(),

              SizedBox(height: 14.h),
              _label('رسالتك للعميل'),
              SizedBox(height: 6.h),
              TextField(
                controller: messageController,
                maxLines: 4,
                maxLength: 500,
                textAlign: TextAlign.right,
                decoration: InputDecoration(
                  hintText: 'خبرتك، وكيف ستنفذ المشروع، وما يشمله السعر',
                  hintStyle: TextStyle(fontSize: 12.r, color: Colors.black38),
                  filled: true,
                  fillColor: Colors.white,
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(10.r),
                    borderSide: BorderSide.none,
                  ),
                ),
              ),

              if (error != null) ...<Widget>[
                SizedBox(height: 4.h),
                Text(
                  error!,
                  textAlign: TextAlign.right,
                  style: TextStyle(fontSize: 12.r, color: Colors.red.shade700),
                ),
                SizedBox(height: 8.h),
              ],

              SizedBox(
                height: 46.h,
                child: ElevatedButton(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: MyStyles.c2,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12.r),
                    ),
                  ),
                  onPressed: sending ? null : onSubmit,
                  child: sending
                      ? SizedBox(
                          height: 18.r,
                          width: 18.r,
                          child: const CircularProgressIndicator(
                              strokeWidth: 2, color: Colors.white),
                        )
                      : Text('إرسال العرض', style: MyStyles.textsmall),
                ),
              ),
              SizedBox(height: 8.h),
            ],
          ),
        ),
      ),
    );
  }

  /// The contractor's own range, sat directly above the price field.
  ///
  /// Their data, not a market average — this app is in no position to compute
  /// one honestly, and pretending otherwise would anchor people on a number it
  /// made up.
  /// The lines added up, live, beside the total the contractor typed.
  ///
  /// Shown rather than enforced. A contractor may legitimately quote a round
  /// number that is not the sum of their own estimate, and refusing the write
  /// over a rounding difference would be a form nobody can submit; saying the
  /// two disagree is the honest move, and the card says the same thing to the
  /// customer. «إرسال العرض» asks once more before such an offer goes
  /// ([kBreakdownMismatchTitle]): the walk on 9 Nov sent 910,000 of lines under
  /// 950,000 with the red line unread.
  ///
  /// It listens to the five fields itself. The sheet is rebuilt by its host's
  /// `StatefulBuilder` only when something calls it, and typing does not: the
  /// line used to move only when the keyboard's height did, so it could show
  /// the total from before the last field was typed.
  Widget _breakdownTotalRow() => AnimatedBuilder(
        animation: Listenable.merge(<Listenable>[
          labourController, materialsCostController, equipmentController, otherCostController, priceController,
        ]),
        builder: (BuildContext _, Widget? __) => _breakdownTotalLine(),
      );

  Widget _breakdownTotalLine() {
    num parse(TextEditingController c) =>
        num.tryParse(c.text.trim().replaceAll(',', '')) ?? 0;
    final num sum = parse(labourController) +
        parse(materialsCostController) +
        parse(equipmentController) +
        parse(otherCostController);
    if (sum <= 0) return const SizedBox.shrink();

    final num stated = parse(priceController);
    final bool disagrees = breakdownDisagrees(sum, stated);

    return Padding(
      padding: EdgeInsets.only(top: 8.h),
      child: Row(
        children: <Widget>[
          Icon(disagrees ? Icons.error_outline : Icons.functions,
              size: 15.r,
              color: disagrees ? const Color(0xFFB3261E) : Colors.black45),
          SizedBox(width: 6.w),
          Expanded(
            child: Text(
              disagrees
                  ? 'مجموع البنود ${formatAmount(sum)} ريال، والمبلغ المعلن '
                      '${formatAmount(stated)} ريال'
                  : 'مجموع البنود ${formatAmount(sum)} ريال',
              textAlign: TextAlign.right,
              style: TextStyle(
                fontSize: 11.5.r,
                color: disagrees ? const Color(0xFFB3261E) : Colors.black54,
              ),
            ),
          ),
        ],
      ),
    );
  }

  /// Three states, like the materials selector beside it, and for the same
  /// reason: «لم يحدد» has to stay distinguishable from «غير شامل الضريبة»,
  /// because one is silence and the other is a claim.
  Widget _vatSelector() {
    return Row(
      children: <Widget>[
        for (final QuoteVat option in QuoteVat.values) ...<Widget>[
          Expanded(
            child: GestureDetector(
              onTap: sending ? null : () => onVatChanged(option),
              child: Container(
                padding: EdgeInsets.symmetric(vertical: 9.h, horizontal: 4.w),
                decoration: BoxDecoration(
                  color: option == vat ? MyStyles.c2 : Colors.white,
                  borderRadius: BorderRadius.circular(10.r),
                ),
                child: Text(
                  option == QuoteVat.unspecified ? 'لم يحدد' : option.label,
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontSize: 11.r,
                    fontWeight: FontWeight.w600,
                    color: option == vat ? Colors.white : Colors.black54,
                  ),
                ),
              ),
            ),
          ),
          if (option != QuoteVat.values.last) SizedBox(width: 6.w),
        ],
      ],
    );
  }

  /// Lump sum, or milestones.
  ///
  /// Two genuinely different bids, not a presentation choice. A lump sum
  /// answers «كم؟»; a staged bid answers «كم، ومتى، وعلى ماذا» — and a customer
  /// holding two lump sums for a villa is comparing two guesses about what is
  /// included. It is also the schedule the payment plan opens on if this offer
  /// wins, so a contractor who writes it here does not write it twice.
  Widget _stagedToggle() {
    final bool staged = stages.isNotEmpty;
    return Row(
      children: <Widget>[
        for (final bool option in <bool>[false, true]) ...<Widget>[
          Expanded(
            child: GestureDetector(
              onTap: sending
                  ? null
                  : () => onStagesChanged(option
                      ? <ProposedStage>[_blankStage(const <ProposedStage>[])]
                      : <ProposedStage>[]),
              child: Container(
                padding: EdgeInsets.symmetric(vertical: 9.h),
                decoration: BoxDecoration(
                  color: staged == option ? MyStyles.c2 : Colors.white,
                  borderRadius: BorderRadius.circular(10.r),
                ),
                child: Text(
                  option ? 'عرض على مراحل' : 'عرض إجمالي',
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontSize: 11.5.r,
                    fontWeight: FontWeight.w600,
                    color: staged == option ? Colors.white : Colors.black54,
                  ),
                ),
              ),
            ),
          ),
          if (!option) SizedBox(width: 6.w),
        ],
      ],
    );
  }

  static ProposedStage _blankStage(List<ProposedStage> stages) => ProposedStage(
        id: nextStageId(stages),
        title: '',
      );

  /// One row per milestone: what it is, what it costs, how long it takes, and
  /// what it covers. The description is the field that makes two staged bids
  /// comparable — «الأساسات» against «الأساسات» tells the customer nothing.
  Widget _stagesEditor() {
    num total = 0;
    int days = 0;
    for (final ProposedStage s in stages) {
      total += s.amount;
      days += s.durationDays;
    }

    void replace(int i, ProposedStage next) {
      final List<ProposedStage> out = <ProposedStage>[...stages];
      out[i] = next;
      onStagesChanged(out);
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        for (int i = 0; i < stages.length; i++)
          Container(
            margin: EdgeInsets.only(top: 10.h),
            padding: EdgeInsets.all(10.r),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(10.r),
              border: Border.all(color: Colors.black12),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                Row(
                  children: <Widget>[
                    Text('المرحلة ${i + 1}',
                        style: TextStyle(
                            fontSize: 11.5.r,
                            fontWeight: FontWeight.bold,
                            color: Colors.black54)),
                    const Spacer(),
                    if (stages.length > 1)
                      GestureDetector(
                        onTap: sending
                            ? null
                            : () => onStagesChanged(<ProposedStage>[
                                  for (int j = 0; j < stages.length; j++)
                                    if (j != i) stages[j],
                                ]),
                        child: Icon(Icons.close,
                            size: 16.r, color: Colors.black38),
                      ),
                  ],
                ),
                SizedBox(height: 6.h),
                TextFormField(
                  initialValue: stages[i].title,
                  enabled: !sending,
                  // The API's and the column's limit (0040: 1–120), so a long name is stopped
                  // here rather than refused as a whole save.
                  maxLength: ProposedStage.maxTitleLength,
                  textAlign: TextAlign.right,
                  decoration: _stageField('اسم المرحلة'),
                  onChanged: (String v) => replace(
                      i,
                      ProposedStage(
                          id: stages[i].id,
                          title: v,
                          amount: stages[i].amount,
                          durationDays: stages[i].durationDays,
                          note: stages[i].note)),
                ),
                SizedBox(height: 6.h),
                Row(
                  children: <Widget>[
                    Expanded(
                      child: TextFormField(
                        // By position in the list, so a test names this field rather than
                        // counting the fields that share its hint (rev, H5-1b-3a).
                        key: ValueKey<String>('stage-amount-$i'),
                        initialValue:
                            stages[i].amount > 0 ? '${stages[i].amount.round()}' : '',
                        enabled: !sending,
                        keyboardType: TextInputType.number,
                        inputFormatters: <TextInputFormatter>[
                          FilteringTextInputFormatter.digitsOnly,
                        ],
                        decoration: _stageField('السعر'),
                        onChanged: (String v) => replace(
                            i,
                            ProposedStage(
                                id: stages[i].id,
                                title: stages[i].title,
                                amount: num.tryParse(v) ?? 0,
                                durationDays: stages[i].durationDays,
                                note: stages[i].note)),
                      ),
                    ),
                    SizedBox(width: 6.w),
                    Expanded(
                      child: TextFormField(
                        initialValue: stages[i].durationDays > 0
                            ? '${stages[i].durationDays}'
                            : '',
                        enabled: !sending,
                        keyboardType: TextInputType.number,
                        inputFormatters: <TextInputFormatter>[
                          FilteringTextInputFormatter.digitsOnly,
                        ],
                        decoration: _stageField('المدة بالأيام'),
                        onChanged: (String v) => replace(
                            i,
                            ProposedStage(
                                id: stages[i].id,
                                title: stages[i].title,
                                amount: stages[i].amount,
                                durationDays: int.tryParse(v) ?? 0,
                                note: stages[i].note)),
                      ),
                    ),
                  ],
                ),
                SizedBox(height: 6.h),
                TextFormField(
                  initialValue: stages[i].note,
                  enabled: !sending,
                  maxLines: 2,
                  maxLength: ProposedStage.maxNoteLength,
                  textAlign: TextAlign.right,
                  decoration: _stageField('ماذا تشمل هذه المرحلة؟'),
                  onChanged: (String v) => replace(
                      i,
                      ProposedStage(
                          id: stages[i].id,
                          title: stages[i].title,
                          amount: stages[i].amount,
                          durationDays: stages[i].durationDays,
                          note: v)),
                ),
              ],
            ),
          ),
        SizedBox(height: 8.h),
        Row(
          children: <Widget>[
            if (stages.length < kMaxProposedStages)
              TextButton.icon(
                onPressed: sending
                    ? null
                    : () => onStagesChanged(<ProposedStage>[
                          ...stages,
                          _blankStage(stages),
                        ]),
                icon: Icon(Icons.add, size: 16.r),
                label: Text('أضف مرحلة', style: TextStyle(fontSize: 12.r)),
              ),
            const Spacer(),
            if (total > 0)
              Text(
                'المجموع ${total.round()} ريال'
                '${days > 0 ? ' · $days يوم' : ''}',
                style: TextStyle(fontSize: 11.5.r, color: Colors.black54),
              ),
          ],
        ),
      ],
    );
  }

  InputDecoration _stageField(String hint) => InputDecoration(
        hintText: hint,
        hintStyle: TextStyle(fontSize: 11.r, color: Colors.black38),
        isDense: true,
        counterText: '',
        filled: true,
        // A light grey, and it took two passes on a device to get right. The
        // sheet's own ground is `MyStyles.c1`, so filling these with that made
        // them read as tinted blocks rather than inputs; filling them white put
        // white fields on the white milestone card, which had no visible edge
        // at all. The card stays white and the fields sit on it in grey, which
        // is the only combination where both read as what they are.
        fillColor: const Color(0xFFF1F3F1),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(8.r),
          borderSide: BorderSide.none,
        ),
      );

  Widget _historyHint() {
    final BidHistory h = history!;
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 8.h),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(10.r),
      ),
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
                  'عروضك السابقة: من ${formatAmount(h.lowest)} '
                  'إلى ${formatRiyals(h.highest)}',
                  textAlign: TextAlign.right,
                  textDirection: TextDirection.rtl,
                  style: TextStyle(fontSize: 10.r, color: Colors.black87),
                ),
                if (h.hasWon) ...<Widget>[
                  SizedBox(height: 2.h),
                  Text(
                    h.wonLowest == h.wonHighest
                        ? 'المقبولة منها: ${formatRiyals(h.wonLowest)}'
                        : 'المقبولة منها: من ${formatAmount(h.wonLowest)} '
                            'إلى ${formatRiyals(h.wonHighest)}',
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

  Widget _label(String text) => Text(
        text,
        textAlign: TextAlign.right,
        style: TextStyle(
          fontSize: 12.r,
          color: Colors.black87,
          fontWeight: FontWeight.bold,
        ),
      );

  Widget _field({
    required TextEditingController controller,
    required String hint,
    required String suffix,
    required IconData icon,
    required int maxLength,
  }) {
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 12.w),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(10.r),
      ),
      child: Row(
        children: <Widget>[
          Icon(icon, size: 17.r, color: AppTheme.accent),
          SizedBox(width: 8.w),
          Expanded(
            child: TextField(
              controller: controller,
              keyboardType: TextInputType.number,
              // Rejects at the keystroke rather than at submit. A price is the
              // one field here that other people make decisions with, so it
              // never gets the chance to hold '١٢٠٠٠' or '12,000 ريال' and be
              // parsed into something else.
              inputFormatters: <TextInputFormatter>[
                FilteringTextInputFormatter.digitsOnly,
              ],
              // Digits stay left-to-right inside the RTL sheet.
              textDirection: TextDirection.ltr,
              textAlign: TextAlign.right,
              maxLength: maxLength,
              style: TextStyle(fontSize: 14.r, color: Colors.black87),
              decoration: InputDecoration(
                isDense: true,
                counterText: '',
                border: InputBorder.none,
                hintText: hint,
                hintStyle: TextStyle(fontSize: 11.r, color: Colors.black38),
                suffixText: suffix,
                suffixStyle: TextStyle(fontSize: 11.r, color: Colors.black54),
              ),
            ),
          ),
        ],
      ),
    );
  }

  /// Three exclusive answers rather than a checkbox, because "not stated" has
  /// to stay distinguishable from "materials not included" — they are opposite
  /// news to a customer reading a price.
  Widget _materialsSelector() {
    return Row(
      children: <Widget>[
        for (final QuoteMaterials option in QuoteMaterials.values)
          Expanded(
            child: Padding(
              padding: EdgeInsets.only(left: 6.w),
              child: GestureDetector(
                onTap: () => onMaterialsChanged(option),
                child: Container(
                  height: 38.h,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: option == materials ? MyStyles.c2 : Colors.white,
                    borderRadius: BorderRadius.circular(10.r),
                  ),
                  child: Text(
                    option.label,
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      fontSize: 11.r,
                      fontWeight: FontWeight.bold,
                      color:
                          option == materials ? Colors.white : Colors.black54,
                    ),
                  ),
                ),
              ),
            ),
          ),
      ],
    );
  }
}
