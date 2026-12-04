// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/models/project_plan_model.dart';
import '../../styles/app_theme.dart';
import '../../styles/motion.dart';
import '../widgets/home/animations.dart';
import '../widgets/auth/auth_widgets.dart' show LatinDigitsFormatter;
import '../widgets/project_plan/plan_widgets.dart';

/// Where the customer writes down what the stages are and what each is worth.
///
/// A full route rather than a bottom sheet: five stages is ten text fields, and
/// a sheet fighting the keyboard for that much input is how a form gets
/// abandoned half-filled.
///
/// Pops with the edited [ProjectStage] list, or `null` if the customer backed
/// out. It writes nothing itself — the caller owns the write, so
/// there is exactly one place that can report success.
class ProjectPlanEditorPage extends StatefulWidget {
  const ProjectPlanEditorPage({Key? key, required this.initialStages, this.maxStageAmount})
      : super(key: key);

  /// Existing stages when editing; [ProjectPlan.defaultStages] when starting
  /// from the template.
  final List<ProjectStage> initialStages;

  /// The largest amount one milestone may carry on the schedule's store, or
  /// `null` for none (`PlanStore.maxStageAmount`): the API's 100,000,000.
  final num? maxStageAmount;

  @override
  State<ProjectPlanEditorPage> createState() => _ProjectPlanEditorPageState();
}

/// One editable row. Owns its two controllers so they can be disposed
/// individually when the customer deletes just that stage — a single shared
/// list of controllers indexed by position leaks the tail of the list on every
/// removal.
class _StageDraft {
  _StageDraft({
    required this.id,
    required String title,
    required num amount,
    this.dueAt = '',
    List<String>? photos,
  })  : titleController = TextEditingController(text: title),
        amountController = TextEditingController(
            text: amount > 0 ? amount.round().toString() : ''),
        photos = <String>[...?photos];

  final String id;
  final TextEditingController titleController;
  final TextEditingController amountController;

  /// Editable, but not through a controller: it comes from a date picker, and
  /// a free-text date field is a field people put "بعد رمضان" into.
  String dueAt;

  /// Carried through the editor untouched. The contractor attaches these when
  /// they submit; an amount edit must not drop them.
  final List<String> photos;

  void dispose() {
    titleController.dispose();
    amountController.dispose();
  }
}

class _ProjectPlanEditorPageState extends State<ProjectPlanEditorPage> {
  final List<_StageDraft> _drafts = <_StageDraft>[];

  /// Monotonic, so a stage added then removed then re-added never reuses an id
  /// that a status is already attached to on the server.
  int _nextId = 0;

  String? _error;

  @override
  void initState() {
    super.initState();
    for (final ProjectStage stage in widget.initialStages) {
      _drafts.add(_StageDraft(
        id: stage.id,
        title: stage.title,
        amount: stage.amount,
        dueAt: stage.dueAt,
        photos: stage.photos,
      ));
    }
    _nextId = _drafts.length;
  }

  @override
  void dispose() {
    for (final _StageDraft draft in _drafts) {
      draft.dispose();
    }
    super.dispose();
  }

  num get _total {
    num total = 0;
    for (final _StageDraft draft in _drafts) {
      total += num.tryParse(draft.amountController.text.trim()) ?? 0;
    }
    return total;
  }

  void _addStage() {
    if (_drafts.length >= ProjectPlan.maxStages) {
      setState(() => _error = 'يمكن تقسيم الخطة إلى ${ProjectPlan.maxStages} مرحلة كحد أقصى');
      return;
    }
    setState(() {
      _nextId++;
      _drafts.add(_StageDraft(
        id: 's$_nextId${DateTime.now().millisecondsSinceEpoch}',
        title: '',
        amount: 0,
      ));
    });
  }

  void _removeStage(int index) {
    setState(() {
      _drafts.removeAt(index).dispose();
    });
  }

  /// Validates, then hands the stages back to the caller.
  void _submit() {
    final List<ProjectStage> stages = <ProjectStage>[];

    for (final _StageDraft draft in _drafts) {
      final String title = draft.titleController.text.trim();
      final num amount =
          num.tryParse(draft.amountController.text.trim()) ?? -1;

      if (title.isEmpty) {
        setState(() => _error = 'اكتب اسمًا لكل مرحلة');
        return;
      }
      if (amount < 0) {
        setState(() => _error = 'اكتب مبلغًا صحيحًا لكل مرحلة');
        return;
      }
      final num? cap = widget.maxStageAmount;
      if (cap != null && amount > cap) {
        setState(() => _error = kPlanStageAmountTooLarge);
        return;
      }
      stages.add(ProjectStage(
        id: draft.id,
        title: title,
        amount: amount,
        dueAt: draft.dueAt,
        photos: draft.photos,
      ));
    }

    if (stages.isEmpty) {
      setState(() => _error = 'أضف مرحلة واحدة على الأقل');
      return;
    }
    if (stages.length > ProjectPlan.maxStages) {
      setState(() => _error = kPlanTooManyStages);
      return;
    }
    if (_total <= 0) {
      setState(() => _error = 'إجمالي الخطة لا يمكن أن يكون صفرًا');
      return;
    }

    // Statuses are deliberately NOT carried over here. The caller merges them:
    // this page only knows about titles and amounts.
    Navigator.of(context).pop(stages);
  }

  @override
  Widget build(BuildContext context) {
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Scaffold(
        backgroundColor: AppTheme.surface,
        appBar: AppTheme.appBar(context, 'تحرير خطة الدفعات'),
        body: ListView(
          padding: EdgeInsets.only(bottom: 120.h),
          children: <Widget>[
            Padding(
              padding: EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 0),
              child: Text(
                'قسّم المشروع إلى مراحل، وحدّد المبلغ المستحق عند إنجاز كل مرحلة. '
                'سيرى المقاول الخطة ويوافق عليها قبل بدء العمل.',
                textAlign: TextAlign.right,
                style: AppTheme.caption.copyWith(height: 1.6),
              ),
            ),
            SizedBox(height: 6.h),
            for (int i = 0; i < _drafts.length; i++)
              EntranceAnimation(
                index: i,
                horizontal: false,
                // Keyed by identity, not position: without this Flutter reuses
                // the element at a given index, so deleting a middle stage
                // re-runs the entrance on every row below it.
                key: ValueKey<Object>(_drafts[i]),
                child: _stageRow(i),
              ),
            Padding(
              padding: EdgeInsets.fromLTRB(16.w, 14.h, 16.w, 0),
              child: SizedBox(
                height: 44.h,
                child: OutlinedButton.icon(
                  style: OutlinedButton.styleFrom(
                    side: BorderSide(color: AppTheme.accent),
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12.r),
                    ),
                  ),
                  onPressed: _addStage,
                  icon: Icon(Icons.add, size: 18.r, color: AppTheme.accent),
                  label: Text(
                    'إضافة مرحلة',
                    style: TextStyle(fontSize: 14.r, color: AppTheme.accent),
                  ),
                ),
              ),
            ),
            // Grows in rather than shoving the button up the instant a
            // validation message appears.
            AnimatedSize(
              duration: AppMotion.medium,
              curve: AppMotion.emphasized,
              alignment: Alignment.topCenter,
              child: _error == null
                  ? const SizedBox(width: double.infinity)
                  : FadeSlideIn(
                      child: Padding(
                        padding: EdgeInsets.fromLTRB(16.w, 14.h, 16.w, 0),
                        child: Text(
                          _error!,
                          textAlign: TextAlign.right,
                          style: TextStyle(
                              fontSize: 13.r, color: Colors.red.shade700),
                        ),
                      ),
                    ),
            ),
          ],
        ),
        bottomNavigationBar: _totalBar(),
      ),
    );
  }

  Widget _stageRow(int index) {
    final _StageDraft draft = _drafts[index];

    return Container(
      margin: EdgeInsets.fromLTRB(16.w, 10.h, 16.w, 0),
      padding: EdgeInsets.all(12.r),
      decoration: AppTheme.outlinedCard,
      child: Column(
        children: <Widget>[
          Row(
            children: <Widget>[
              Container(
                width: 26.r,
                height: 26.r,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: AppTheme.tint,
                  borderRadius: BorderRadius.circular(8.r),
                ),
                child: Text(
                  '${index + 1}',
                  style: TextStyle(
                    fontSize: 12.r,
                    fontWeight: FontWeight.bold,
                    color: AppTheme.accent,
                  ),
                ),
              ),
              SizedBox(width: 10.w),
              Expanded(
                child: TextField(
                  controller: draft.titleController,
                  textAlign: TextAlign.right,
                  maxLength: 80,
                  style: AppTheme.body,
                  decoration: InputDecoration(
                    isDense: true,
                    counterText: '',
                    hintText: 'اسم المرحلة',
                    hintStyle: AppTheme.caption,
                    border: InputBorder.none,
                  ),
                ),
              ),
              IconButton(
                tooltip: 'حذف المرحلة',
                onPressed: _drafts.length > 1 ? () => _removeStage(index) : null,
                icon: Icon(
                  Icons.close,
                  size: 18.r,
                  color: _drafts.length > 1
                      ? AppTheme.textFaint
                      : AppTheme.border,
                ),
              ),
            ],
          ),
          Divider(color: AppTheme.divider, height: 14.h),
          Row(
            children: <Widget>[
              Icon(Icons.payments_outlined,
                  size: 16.r, color: AppTheme.textSecondary),
              SizedBox(width: 8.w),
              Expanded(
                child: TextField(
                  controller: draft.amountController,
                  textAlign: TextAlign.right,
                  keyboardType: TextInputType.number,
                  inputFormatters: <TextInputFormatter>[
                    const LatinDigitsFormatter(),
                    FilteringTextInputFormatter.digitsOnly,
                  ],
                  // Digits stay left-to-right even inside the RTL page.
                  textDirection: TextDirection.ltr,
                  maxLength: 9,
                  style: AppTheme.body,
                  onChanged: (_) => setState(() {}),
                  decoration: InputDecoration(
                    isDense: true,
                    counterText: '',
                    hintText: '0',
                    hintStyle: AppTheme.caption,
                    suffixText: 'ريال',
                    suffixStyle: AppTheme.caption,
                    border: InputBorder.none,
                  ),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _totalBar() {
    return Container(
      padding: EdgeInsets.fromLTRB(16.w, 12.h, 16.w, 16.h),
      decoration: BoxDecoration(
        color: AppTheme.card,
        border: Border(top: BorderSide(color: AppTheme.border)),
      ),
      child: SafeArea(
        top: false,
        child: Row(
          children: <Widget>[
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: <Widget>[
                  Text('الإجمالي', style: AppTheme.caption),
                  SizedBox(height: 2.h),
                  // Rolls as stages are added, removed or re-priced: this is
                  // the figure both parties are agreeing to, and it changed
                  // silently on every keystroke.
                  AnimatedCount(
                    value: _total.toDouble(),
                    duration: AppMotion.medium,
                    builder: (BuildContext context, double value) => Text(
                      formatRiyals(value),
                      style: TextStyle(
                        fontSize: 16.r,
                        fontWeight: FontWeight.bold,
                        color: AppTheme.textPrimary,
                      ),
                    ),
                  ),
                ],
              ),
            ),
            SizedBox(
              width: 150.w,
              height: 46.h,
              child: ElevatedButton(
                style: ElevatedButton.styleFrom(
                  backgroundColor: AppTheme.accent,
                  elevation: 0,
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(12.r),
                  ),
                ),
                onPressed: _submit,
                child: Text(
                  'حفظ الخطة',
                  style: TextStyle(fontSize: 14.r, color: Colors.white),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
