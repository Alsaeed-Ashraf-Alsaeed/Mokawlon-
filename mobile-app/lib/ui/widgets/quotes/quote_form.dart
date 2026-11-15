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

/// How long the ✓ and «تم إرسال عرضك» stay on the sheet before it closes.
const Duration kQuoteSentHold = Duration(milliseconds: 1300);

/// What a staged bid costs: its milestones' prices added up.
///
/// The sheet's total while «عرض على مراحل» is picked, and the price the offer is filed with — the
/// owner, 15 Nov 2026: «they add milestones with prices and the total price is calculated
/// automatically as the sum». One function for the number drawn and the number sent, so the two
/// cannot drift.
num stagesTotal(List<ProposedStage> stages) =>
    stages.fold<num>(0, (num n, ProposedStage s) => n + s.amount);

/// How long a staged bid takes: its milestones' days added up. The sheet's «مدة التنفيذ» while
/// «عرض على مراحل» is picked, and the duration the offer is filed with (the owner, 15 Nov 2026,
/// asked whether the days should be summed: «yes it has to be summed»).
int stagesDays(List<ProposedStage> stages) =>
    stages.fold<int>(0, (int n, ProposedStage s) => n + s.durationDays);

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
    this.sent = false,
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

  /// The offer went: the send button, already shrunk to a circle while it was sending, turns into a
  /// ✓ with «تم إرسال عرضك» under it, and the caller closes the sheet a moment later (the owner,
  /// 15 Nov 2026: «collapsed to a circle load, then a true icon appears with your request is sent»).
  final bool sent;
  final String? error;

  /// The contractor's own recent quotes, when enough of them are loaded to say
  /// anything. Reference only — nothing here pre-fills the price.
  final BidHistory? history;

  /// The sheet's ground: a pale grey-green the white section cards stand on.
  static const Color _ground = Color(0xFFF4F7F5);

  /// The hairline round every card and under the header.
  static const Color _line = Color(0xFFE3E9E5);

  /// An input's fill and a choice row's track, inside a white card.
  static const Color _fill = Color(0xFFF1F4F2);

  /// The brand green, washed: a section's icon disc and the history hint.
  static const Color _tint = Color(0xFFE6F0E9);

  /// Sending, or sent: nothing on the sheet takes a tap or a keystroke until it closes.
  bool get _busy => sending || sent;

  num _parse(TextEditingController c) => num.tryParse(c.text.trim().replaceAll(',', '')) ?? 0;

  /// «تفصيل التكلفة» added up.
  num _linesTotal() =>
      _parse(labourController) + _parse(materialsCostController) + _parse(equipmentController) + _parse(otherCostController);

  /// A line of «تفصيل التكلفة» typed: the total takes the lines' sum (the owner, 15 Nov 2026: «the
  /// total price should be filled automatically when the user adds price details»). Still a field
  /// the contractor may round afterwards, and the red line and the question at «إرسال العرض» say
  /// so when they do. A staged bid's total is its milestones', so the lines do not touch it; and
  /// lines cleared to nothing leave the price alone rather than wiping a number typed by hand.
  void _fillTotalFromLines(String _) {
    if (stages.isNotEmpty) return;
    final num sum = _linesTotal();
    if (sum > 0) priceController.text = '${sum.round()}';
  }

  /// Every change to the milestones goes through here, so the price and the duration the sheet
  /// holds are always their sums: «عرض إجمالي» picked after them opens on those numbers, not on
  /// ones from before.
  void _setStages(List<ProposedStage> next) {
    if (next.isNotEmpty) {
      final num total = stagesTotal(next);
      priceController.text = total > 0 ? '${total.round()}' : '';
      final int days = stagesDays(next);
      durationController.text = days > 0 ? '$days' : '';
    }
    onStagesChanged(next);
  }

  // Layout (owner, 14 Nov 2026: the sheet was «too high» and asked to look far better): the header
  // (handle, title, ✕) and the footer («إرسال العرض» and the error) stay put, and only the sections
  // between them scroll, so the send button and what is wrong with the form are never off screen —
  // the error used to sit at the bottom of the scroll, under the keyboard. The caller caps the height
  // and keeps the status bar clear (`useSafeArea`), so the project page shows above the sheet.
  @override
  Widget build(BuildContext context) {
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
                    _section(
                      icon: Icons.payments_outlined,
                      title: 'السعر والمدة',
                      children: <Widget>[
                        _label('السعر الإجمالي'),
                        SizedBox(height: 6.h),
                        if (history != null && history!.isUseful) ...<Widget>[
                          _historyHint(),
                          SizedBox(height: 8.h),
                        ],
                        if (stages.isNotEmpty)
                          _stagedTotal()
                        else ...<Widget>[
                          _field(
                            controller: priceController,
                            hint: 'اتركه فارغًا إذا كان السعر بعد المعاينة',
                            suffix: 'ريال',
                            icon: Icons.payments_outlined,
                            maxLength: 9,
                            prominent: true,
                            enabled: !_busy,
                          ),
                          _caption('يُملأ تلقائيًا من تفصيل التكلفة، ويمكنك تعديله'),
                        ],
                        SizedBox(height: 12.h),
                        _label('مدة التنفيذ'),
                        SizedBox(height: 6.h),
                        if (stages.isNotEmpty)
                          _stagedDays()
                        else
                          _field(
                            controller: durationController,
                            hint: 'اختياري',
                            suffix: 'يوم',
                            icon: Icons.schedule,
                            maxLength: 4,
                            enabled: !_busy,
                          ),
                        SizedBox(height: 12.h),
                        _label('السعر ساري لمدة'),
                        SizedBox(height: 6.h),
                        _field(
                          controller: validityController,
                          hint: 'اختياري — اتركه فارغًا لسعر غير محدد المدة',
                          suffix: 'يوم',
                          icon: Icons.event_available_outlined,
                          maxLength: 4,
                        ),
                      ],
                    ),
                    _section(
                      icon: Icons.fact_check_outlined,
                      title: 'شروط السعر',
                      children: <Widget>[
                        _label('المواد'),
                        SizedBox(height: 6.h),
                        _materialsSelector(),
                        SizedBox(height: 12.h),
                        _label('الضريبة'),
                        SizedBox(height: 6.h),
                        _vatSelector(),
                      ],
                    ),
                    _section(
                      icon: Icons.receipt_long_outlined,
                      title: 'تفصيل التكلفة (اختياري)',
                      note: 'العميل يقارن رقمك برقم غيرك. التفصيل يشرح الفرق بدل أن يخمّنه',
                      children: <Widget>[
                        // Two by two: four full-width rows were the tallest part of the sheet.
                        Row(
                          children: <Widget>[
                            Expanded(
                              child: _field(
                                controller: labourController,
                                hint: 'المصنعية',
                                suffix: 'ريال',
                                icon: Icons.engineering_outlined,
                                maxLength: 9,
                                compact: true,
                                enabled: !_busy,
                                onChanged: _fillTotalFromLines,
                              ),
                            ),
                            SizedBox(width: 8.w),
                            Expanded(
                              child: _field(
                                controller: materialsCostController,
                                hint: 'المواد',
                                suffix: 'ريال',
                                icon: Icons.inventory_2_outlined,
                                maxLength: 9,
                                compact: true,
                                enabled: !_busy,
                                onChanged: _fillTotalFromLines,
                              ),
                            ),
                          ],
                        ),
                        SizedBox(height: 8.h),
                        Row(
                          children: <Widget>[
                            Expanded(
                              child: _field(
                                controller: equipmentController,
                                hint: 'المعدات',
                                suffix: 'ريال',
                                icon: Icons.precision_manufacturing_outlined,
                                maxLength: 9,
                                compact: true,
                                enabled: !_busy,
                                onChanged: _fillTotalFromLines,
                              ),
                            ),
                            SizedBox(width: 8.w),
                            Expanded(
                              child: _field(
                                controller: otherCostController,
                                hint: 'أخرى (نقل، تصاريح)',
                                suffix: 'ريال',
                                icon: Icons.more_horiz,
                                maxLength: 9,
                                compact: true,
                                enabled: !_busy,
                                onChanged: _fillTotalFromLines,
                              ),
                            ),
                          ],
                        ),
                        _breakdownTotalRow(),
                      ],
                    ),
                    _section(
                      icon: Icons.view_timeline_outlined,
                      title: 'طريقة العرض',
                      children: <Widget>[
                        _stagedToggle(),
                        if (stages.isNotEmpty)
                          _stagesEditor()
                        else ...<Widget>[
                          // The owner, 15 Nov 2026: «they pick by project, then below it the whole
                          // project price — this should be the same total price on top». The same
                          // controller as the field at the top, so the two are one number.
                          SizedBox(height: 12.h),
                          _label('سعر المشروع كاملًا'),
                          SizedBox(height: 6.h),
                          _field(
                            controller: priceController,
                            hint: 'اكتب سعر المشروع كاملًا',
                            suffix: 'ريال',
                            icon: Icons.home_work_outlined,
                            maxLength: 9,
                            enabled: !_busy,
                          ),
                          _caption('هو نفسه السعر الإجمالي في الأعلى'),
                        ],
                      ],
                    ),
                    _section(
                      icon: Icons.chat_bubble_outline,
                      title: 'رسالتك للعميل',
                      children: <Widget>[
                        TextField(
                          controller: messageController,
                          enabled: !_busy,
                          maxLines: 4,
                          maxLength: 500,
                          textAlign: TextAlign.right,
                          style: TextStyle(fontSize: 13.r, color: Colors.black87, height: 1.5),
                          decoration: InputDecoration(
                            hintText: 'خبرتك، وكيف ستنفذ المشروع، وما يشمله السعر',
                            hintStyle: TextStyle(fontSize: 12.r, color: Colors.black38),
                            counterStyle: TextStyle(fontSize: 10.r, color: Colors.black38),
                            filled: true,
                            fillColor: _fill,
                            contentPadding: EdgeInsets.all(12.r),
                            border: OutlineInputBorder(
                              borderRadius: BorderRadius.circular(12.r),
                              borderSide: BorderSide.none,
                            ),
                            focusedBorder: OutlineInputBorder(
                              borderRadius: BorderRadius.circular(12.r),
                              borderSide: BorderSide(color: MyStyles.c2, width: 1.2),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
            _footer(context),
          ],
        ),
      ),
    );
  }

  /// The handle, the title with its ✕, and the one line that says why a price and a duration help.
  Widget _header(BuildContext context) {
    return Container(
      decoration: const BoxDecoration(
        color: Colors.white,
        border: Border(bottom: BorderSide(color: _line)),
      ),
      padding: EdgeInsets.fromLTRB(6.w, 8.h, 6.w, 12.h),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Container(
            width: 40.w,
            height: 4.h,
            decoration: BoxDecoration(
              color: Colors.black12,
              borderRadius: BorderRadius.circular(4.r),
            ),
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
                  isEditing ? 'تعديل عرضك' : 'تقديم عرض سعر',
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontSize: 16.r,
                    color: MyStyles.c2,
                    fontWeight: FontWeight.bold,
                  ),
                ),
              ),
              // The ✕'s width on the other side, so the title sits in the middle of the sheet.
              SizedBox(width: 48.r),
            ],
          ),
          // Folded away while the keyboard is up: on a short phone its two lines are the room the
          // field being typed needs.
          if (MediaQuery.viewInsetsOf(context).bottom == 0)
            Padding(
            padding: EdgeInsets.symmetric(horizontal: 16.w),
            child: Text(
              'العروض التي تحمل سعرًا ومدة تصل للعميل مرتبة وقابلة للمقارنة.',
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 11.r, color: Colors.black54, height: 1.4),
            ),
          ),
        ],
      ),
    );
  }

  /// What is wrong with the form, then «إرسال العرض»: pinned under the sections, over the keyboard.
  Widget _footer(BuildContext context) {
    final double gesture = MediaQuery.paddingOf(context).bottom;
    return Container(
      decoration: const BoxDecoration(
        color: Colors.white,
        border: Border(top: BorderSide(color: _line)),
        boxShadow: <BoxShadow>[
          BoxShadow(color: Color(0x0F000000), blurRadius: 12, offset: Offset(0, -2)),
        ],
      ),
      padding: EdgeInsets.fromLTRB(16.w, 10.h, 16.w, 10.h + gesture),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          if (error != null) ...<Widget>[
            Container(
              padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 8.h),
              decoration: BoxDecoration(
                color: const Color(0xFFFDECEA),
                borderRadius: BorderRadius.circular(10.r),
              ),
              child: Row(
                children: <Widget>[
                  Icon(Icons.error_outline, size: 16.r, color: Colors.red.shade700),
                  SizedBox(width: 6.w),
                  Expanded(
                    child: Text(
                      error!,
                      textAlign: TextAlign.right,
                      style: TextStyle(fontSize: 12.r, color: Colors.red.shade700),
                    ),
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
            child: sent
                ? Padding(
                    padding: EdgeInsets.only(top: 8.h),
                    child: TweenAnimationBuilder<double>(
                      tween: Tween<double>(begin: 0, end: 1),
                      duration: const Duration(milliseconds: 260),
                      builder: (BuildContext _, double t, Widget? child) => Opacity(
                        opacity: t,
                        child: Transform.translate(offset: Offset(0, 6 * (1 - t)), child: child),
                      ),
                      child: Text(
                        'تم إرسال عرضك',
                        textAlign: TextAlign.center,
                        style: TextStyle(fontSize: 14.r, color: MyStyles.c2, fontWeight: FontWeight.bold),
                      ),
                    ),
                  )
                : const SizedBox(width: double.infinity),
          ),
        ],
      ),
    );
  }

  /// «إرسال العرض», which shrinks to a circle with a spinner as the offer goes and turns into a ✓
  /// once it went (the owner, 15 Nov 2026). The width is animated from the footer's own, so the
  /// circle closes in from both sides onto the middle.
  Widget _sendButton() {
    final double height = 50.h;
    final bool round = sending || sent;
    return LayoutBuilder(
      builder: (BuildContext _, BoxConstraints box) => Center(
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 320),
          curve: Curves.easeInOutCubic,
          width: round ? height : box.maxWidth,
          height: height,
          decoration: BoxDecoration(
            color: MyStyles.c2,
            borderRadius: BorderRadius.circular(round ? height / 2 : 14.r),
            boxShadow: <BoxShadow>[
              BoxShadow(
                color: MyStyles.c2.withAlpha(sent ? 90 : 50),
                blurRadius: sent ? 16 : 8,
                offset: const Offset(0, 3),
              ),
            ],
          ),
          child: Material(
            type: MaterialType.transparency,
            child: InkWell(
              borderRadius: BorderRadius.circular(round ? height / 2 : 14.r),
              onTap: round ? null : onSubmit,
              child: Center(
                child: AnimatedSwitcher(
                  duration: const Duration(milliseconds: 240),
                  switchInCurve: Curves.easeOutBack,
                  transitionBuilder: (Widget child, Animation<double> a) => FadeTransition(
                    opacity: a,
                    child: ScaleTransition(scale: a, child: child),
                  ),
                  child: sent
                      ? Icon(Icons.check_rounded,
                          key: const ValueKey<String>('quote-sent'), size: 28.r, color: Colors.white)
                      : sending
                          ? SizedBox(
                              key: const ValueKey<String>('quote-sending'),
                              height: 22.r,
                              width: 22.r,
                              child: const CircularProgressIndicator(strokeWidth: 2.4, color: Colors.white),
                            )
                          // Scaled down rather than clipped while the button narrows under it: the
                          // label fades out as the width closes, and must never overflow on the way.
                          : FittedBox(
                              key: const ValueKey<String>('quote-send'),
                              fit: BoxFit.scaleDown,
                              child: Row(
                                mainAxisSize: MainAxisSize.min,
                                children: <Widget>[
                                  Text(
                                    'إرسال العرض',
                                    style: TextStyle(
                                      fontSize: 15.r,
                                      color: Colors.white,
                                      fontWeight: FontWeight.bold,
                                    ),
                                  ),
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

  /// A white card on the sheet's ground: an icon in a green disc, the title, an optional note, then
  /// the fields.
  Widget _section({
    required IconData icon,
    required String title,
    String? note,
    required List<Widget> children,
  }) {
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
                child: Text(
                  title,
                  textAlign: TextAlign.right,
                  style: TextStyle(
                    fontSize: 13.5.r,
                    color: Colors.black87,
                    fontWeight: FontWeight.bold,
                  ),
                ),
              ),
            ],
          ),
          if (note != null) ...<Widget>[
            SizedBox(height: 6.h),
            Text(
              note,
              textAlign: TextAlign.right,
              style: TextStyle(fontSize: 11.r, color: Colors.black54, height: 1.4),
            ),
          ],
          SizedBox(height: 12.h),
          ...children,
        ],
      ),
    );
  }

  /// One look for the three choices (materials, VAT, lump sum or stages): a grey track and the
  /// picked answer as a green pill. Each of them used to draw its own row, and the materials row
  /// sat out of line with the VAT row under it.
  Widget _choiceRow<T>({
    required List<T> options,
    required T selected,
    required String Function(T) label,
    required ValueChanged<T>? onPick,
  }) {
    return Container(
      padding: EdgeInsets.all(4.r),
      decoration: BoxDecoration(
        color: _fill,
        borderRadius: BorderRadius.circular(12.r),
      ),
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
                        ? const <BoxShadow>[
                            BoxShadow(color: Color(0x22000000), blurRadius: 6, offset: Offset(0, 2)),
                          ]
                        : null,
                  ),
                  child: Text(
                    label(option),
                    textAlign: TextAlign.center,
                    style: TextStyle(
                      fontSize: 11.5.r,
                      fontWeight: option == selected ? FontWeight.bold : FontWeight.w600,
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
  Widget _vatSelector() => _choiceRow<QuoteVat>(
        options: QuoteVat.values,
        selected: vat,
        label: (QuoteVat option) => option == QuoteVat.unspecified ? 'لم يحدد' : option.label,
        onPick: _busy ? null : onVatChanged,
      );

  /// Lump sum, or milestones.
  ///
  /// Two genuinely different bids, not a presentation choice. A lump sum
  /// answers «كم؟»; a staged bid answers «كم، ومتى، وعلى ماذا» — and a customer
  /// holding two lump sums for a villa is comparing two guesses about what is
  /// included. It is also the schedule the payment plan opens on if this offer
  /// wins, so a contractor who writes it here does not write it twice.
  Widget _stagedToggle() {
    final bool staged = stages.isNotEmpty;
    return _choiceRow<bool>(
      options: const <bool>[false, true],
      selected: staged,
      label: (bool option) => option ? 'عرض على مراحل' : 'عرض إجمالي',
      // Tapping the answer already picked changes nothing: «عرض على مراحل» tapped again used to
      // replace every milestone typed with one blank row.
      onPick: _busy
          ? null
          : (bool option) {
              if (option == staged) return;
              if (!option) {
                onStagesChanged(<ProposedStage>[]);
                return;
              }
              // The price and the days already typed become the first milestone's, so switching
              // loses neither: the totals stay what they were until the contractor splits them.
              final num typed = _parse(priceController);
              final num typedDays = _parse(durationController);
              _setStages(<ProposedStage>[
                ProposedStage(
                  id: nextStageId(const <ProposedStage>[]),
                  title: '',
                  amount: typed > 0 && typed <= kMaxQuotePrice ? typed : 0,
                  durationDays:
                      typedDays > 0 && typedDays <= kMaxQuoteDurationDays ? typedDays.toInt() : 0,
                ),
              ]);
            },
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
    final num total = stagesTotal(stages);
    int days = 0;
    for (final ProposedStage s in stages) {
      days += s.durationDays;
    }

    void replace(int i, ProposedStage next) {
      final List<ProposedStage> out = <ProposedStage>[...stages];
      out[i] = next;
      _setStages(out);
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        for (int i = 0; i < stages.length; i++)
          Container(
            margin: EdgeInsets.only(top: 10.h),
            padding: EdgeInsets.all(10.r),
            decoration: BoxDecoration(
              color: _ground,
              borderRadius: BorderRadius.circular(12.r),
              border: Border.all(color: _line),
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
                        onTap: _busy
                            ? null
                            : () => _setStages(<ProposedStage>[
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
                  enabled: !_busy,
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
                        enabled: !_busy,
                        keyboardType: TextInputType.number,
                        inputFormatters: <TextInputFormatter>[
                          FilteringTextInputFormatter.digitsOnly,
                        ],
                        decoration: _stageField('السعر', suffix: 'ريال'),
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
                        key: ValueKey<String>('stage-days-$i'),
                        initialValue: stages[i].durationDays > 0
                            ? '${stages[i].durationDays}'
                            : '',
                        enabled: !_busy,
                        keyboardType: TextInputType.number,
                        inputFormatters: <TextInputFormatter>[
                          FilteringTextInputFormatter.digitsOnly,
                        ],
                        decoration: _stageField('المدة بالأيام', suffix: 'يوم'),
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
                  enabled: !_busy,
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
                onPressed: _busy
                    ? null
                    : () => _setStages(<ProposedStage>[
                          ...stages,
                          _blankStage(stages),
                        ]),
                icon: Icon(Icons.add, size: 16.r),
                label: Text('أضف مرحلة', style: TextStyle(fontSize: 12.r)),
              ),
            SizedBox(width: 8.w),
            // Takes what «أضف مرحلة» leaves and wraps there: a sum in the millions with its days
            // ran past the card's edge beside the button.
            Expanded(
              child: total > 0 || days > 0
                  ? Text(
                      <String>[
                        if (total > 0) 'المجموع ${formatRiyals(total)}',
                        if (days > 0) '$days يوم',
                      ].join(' · '),
                      textAlign: TextAlign.left,
                      style: TextStyle(fontSize: 11.5.r, color: Colors.black54),
                    )
                  : const SizedBox.shrink(),
            ),
          ],
        ),
      ],
    );
  }

  /// [suffix] says what a milestone's number is once it is typed and the hint is gone: «30000»
  /// beside «10» read as two prices, or two durations.
  InputDecoration _stageField(String hint, {String? suffix}) => InputDecoration(
        hintText: hint,
        suffixText: suffix,
        suffixStyle: TextStyle(fontSize: 10.5.r, color: Colors.black45),
        hintStyle: TextStyle(fontSize: 11.r, color: Colors.black38),
        isDense: true,
        counterText: '',
        filled: true,
        // White on the milestone's grey card, which sits inside the white «طريقة العرض» card: a
        // field the colour of the card it is on has no visible edge at all (two passes on a device
        // found that when the card was white and the fields grey; the cards are now the other way
        // round, so the fields are too).
        fillColor: Colors.white,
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
        color: _tint,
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

  /// The small grey line under a field that says where its number comes from.
  Widget _caption(String text) => Padding(
        padding: EdgeInsets.only(top: 5.h, right: 4.w),
        child: Text(
          text,
          textAlign: TextAlign.right,
          style: TextStyle(fontSize: 10.5.r, color: Colors.black45, height: 1.4),
        ),
      );

  /// The total of a staged bid, where the price field stands for a lump sum: the milestones'
  /// prices added up, live, and not typed — a number typed here would be a second total beside
  /// the one the milestones already state.
  Widget _stagedTotal() {
    final num total = stagesTotal(stages);
    return _lockedSum(
      key: const ValueKey<String>('quote-total-from-stages'),
      icon: Icons.functions_rounded,
      value: total > 0 ? formatRiyals(total) : null,
      empty: 'يظهر هنا مجموع أسعار المراحل',
      caption: 'يُحسب تلقائيًا من مجموع أسعار المراحل',
      large: true,
    );
  }

  /// «مدة التنفيذ» of a staged bid: the milestones' days added up, the same way.
  Widget _stagedDays() {
    final int days = stagesDays(stages);
    return _lockedSum(
      key: const ValueKey<String>('quote-days-from-stages'),
      icon: Icons.schedule,
      value: days > 0 ? '$days يوم' : null,
      empty: 'يظهر هنا مجموع أيام المراحل',
      caption: 'يُحسب تلقائيًا من مجموع أيام المراحل',
      large: false,
    );
  }

  /// A number the sheet works out rather than asks for: drawn in the green wash with a lock, and
  /// a line under it naming where it comes from.
  Widget _lockedSum({
    required Key key,
    required IconData icon,
    required String? value,
    required String empty,
    required String caption,
    required bool large,
  }) {
    return Column(
      key: key,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        Container(
          padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: large ? 12.h : 10.h),
          decoration: BoxDecoration(
            color: _tint,
            borderRadius: BorderRadius.circular(12.r),
          ),
          child: Row(
            children: <Widget>[
              Icon(icon, size: 18.r, color: MyStyles.c2),
              SizedBox(width: 8.w),
              Expanded(
                child: Text(
                  value ?? empty,
                  textAlign: TextAlign.right,
                  textDirection: TextDirection.rtl,
                  style: value != null
                      ? TextStyle(
                          fontSize: large ? 18.r : 14.r, fontWeight: FontWeight.bold, color: MyStyles.c2)
                      : TextStyle(fontSize: 12.r, color: Colors.black45),
                ),
              ),
              Icon(Icons.lock_outline_rounded, size: 14.r, color: Colors.black38),
            ],
          ),
        ),
        _caption(caption),
      ],
    );
  }

  Widget _label(String text) => Text(
        text,
        textAlign: TextAlign.right,
        style: TextStyle(
          fontSize: 12.r,
          color: Colors.black54,
          fontWeight: FontWeight.w600,
        ),
      );

  Widget _field({
    required TextEditingController controller,
    required String hint,
    required String suffix,
    required IconData icon,
    required int maxLength,
    // The total price: larger digits, the one number the customer compares first.
    bool prominent = false,
    // A half-width cell of the cost grid: a smaller icon, so the hint keeps its room.
    bool compact = false,
    bool enabled = true,
    ValueChanged<String>? onChanged,
  }) {
    return Container(
      padding: EdgeInsets.symmetric(horizontal: compact ? 10.w : 12.w, vertical: prominent ? 6.h : 3.h),
      decoration: BoxDecoration(
        color: _fill,
        borderRadius: BorderRadius.circular(12.r),
      ),
      child: Row(
        children: <Widget>[
          Icon(icon, size: compact ? 15.r : 18.r, color: AppTheme.accent),
          SizedBox(width: compact ? 6.w : 8.w),
          Expanded(
            child: TextField(
              controller: controller,
              enabled: enabled,
              onChanged: onChanged,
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
              style: TextStyle(
                fontSize: prominent ? 18.r : 14.r,
                color: Colors.black87,
                fontWeight: prominent ? FontWeight.bold : FontWeight.normal,
              ),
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
  Widget _materialsSelector() => _choiceRow<QuoteMaterials>(
        options: QuoteMaterials.values,
        selected: materials,
        label: (QuoteMaterials option) => option.label,
        onPick: _busy ? null : onMaterialsChanged,
      );
}
