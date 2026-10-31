// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/models/asked_service_model.dart';
import '../../logic/users_cubit/user_cubit.dart';
import '../../logic/users_cubit/users_states.dart';
import '../../shared.dart';
import '../../styles/app_theme.dart';
import '../widgets/empty_state.dart';
import '../widgets/list_footer.dart';
import '../widgets/project_card.dart';
import 'full_asked_service_page.dart';

/// Preset refusal reasons for a project.
///
/// The property queue has [kPropertyRejectReasons] drawn from the REGA
/// advertising regulation; a project is not an advertisement and has no
/// equivalent law behind it, so these are the four things that actually get a
/// project turned down. Presets rather than free text alone because the reason
/// is shown verbatim to the customer, and a moderator writing the same sentence
/// forty times writes it differently the fortieth.
const List<String> kProjectRejectReasons = <String>[
  'الوصف غير كافٍ — اشرح العمل المطلوب بتفصيل أوضح',
  'الصور لا تخص المشروع أو غير واضحة',
  'يحتوي على أرقام تواصل أو روابط داخل النص',
  'الطلب مكرر — لديك مشروع منشور بنفس التفاصيل',
  'محتوى مخالف أو غير مرتبط بأعمال المقاولات',
];

/// The admin review queue for المشاريع.
///
/// ## Why projects are reviewed at all
///
/// A project is free text, photos, a budget and a phone number, published to
/// every contractor in the Kingdom. That is the same exposure a property
/// listing has, and property listings have been reviewed before publication
/// since they existed. This is that rule applied to the other half of the
/// marketplace — the half where the platform's own users are the ones being
/// broadcast to.
///
/// ## The three verbs, and the one that is missing
///
/// Approve, refuse with a reason, and switch between the two buckets. There is
/// deliberately no edit: `firestore.rules` refuses a moderator write that
/// touches anything but the four decision fields, so the fix for a bad
/// description is a refusal that says what to change — the customer rewrites
/// it, and it comes back.
class ProjectsAdminPage extends StatefulWidget {
  const ProjectsAdminPage({super.key});

  @override
  State<ProjectsAdminPage> createState() => _ProjectsAdminPageState();
}

class _ProjectsAdminPageState extends State<ProjectsAdminPage> {
  final ScrollController _scroll = ScrollController();

  /// Per-row busy, not a global flag — deciding on one project must not lock
  /// the whole queue.
  final Set<String> _busy = <String>{};

  @override
  void initState() {
    super.initState();
    final UsersCubit cubit = context.read<UsersCubit>();
    cubit.loadProjectsForReview(status: AskedServiceStatus.pending);
    _scroll.addListener(() {
      if (_scroll.position.pixels >
          _scroll.position.maxScrollExtent - 300.h) {
        cubit.loadProjectsForReview(more: true);
      }
    });
  }

  @override
  void dispose() {
    _scroll.dispose();
    super.dispose();
  }

  String _keyOf(AskedService p) => '${p.customerPhone}|${p.date}';

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.surface,
      appBar: AppTheme.appBar(context, 'مراجعة المشاريع'),
      body: BlocBuilder<UsersCubit, UserStates>(
        buildWhen: (UserStates previous, UserStates current) =>
            current is ProjectsForReview,
        builder: (BuildContext context, UserStates state) {
          final UsersCubit cubit = context.read<UsersCubit>();
          final ProjectsForReview? queue =
              state is ProjectsForReview ? state : null;
          return Column(
            children: <Widget>[
              _filterBar(cubit, queue?.status ?? AskedServiceStatus.pending),
              Expanded(
                child: RefreshIndicator(
                  onRefresh: () => cubit.loadProjectsForReview(reset: true),
                  child: queue == null || (queue.loading && queue.isEmpty)
                      ? ListView(
                          physics: const AlwaysScrollableScrollPhysics(),
                          children: <Widget>[
                            Padding(
                              padding: EdgeInsets.symmetric(vertical: 80.h),
                              child:
                                  const Center(child: CircularProgressIndicator()),
                            ),
                          ],
                        )
                      : queue.isEmpty
                          ? ListView(
                              physics: const AlwaysScrollableScrollPhysics(),
                              children: <Widget>[
                                SizedBox(height: 60.h),
                                AppEmptyState(
                                  icon: Icons.fact_check_outlined,
                                  title: queue.hasError
                                      ? 'تعذر تحميل القائمة'
                                      : queue.status ==
                                              AskedServiceStatus.pending
                                          ? 'لا توجد مشاريع بانتظار المراجعة'
                                          : 'لا توجد مشاريع مرفوضة',
                                  message: queue.hasError
                                      ? 'تحقق من الاتصال ثم اسحب للتحديث'
                                      : 'كل ما وصل تمت مراجعته.',
                                ),
                              ],
                            )
                          : ListView.builder(
                              controller: _scroll,
                              physics: const AlwaysScrollableScrollPhysics(),
                              padding: EdgeInsets.only(top: 4.h, bottom: 30.h),
                              itemCount: queue.projects.length + 1,
                              itemBuilder: (BuildContext ctx, int index) {
                                if (index == queue.projects.length) {
                                  return ListEndFooter(
                                    loading: queue.loadingMore,
                                    completed: queue.completed,
                                    error: queue.error == null
                                        ? null
                                        : 'تعذر تحميل المزيد من المشاريع',
                                    endLabel: 'نهاية القائمة',
                                    onLoadMore: () =>
                                        cubit.loadProjectsForReview(more: true),
                                    onRetry: () =>
                                        cubit.loadProjectsForReview(more: true),
                                  );
                                }
                                return _row(cubit, queue.projects[index]);
                              },
                            ),
                ),
              ),
            ],
          );
        },
      ),
    );
  }

  Widget _filterBar(UsersCubit cubit, AskedServiceStatus current) {
    Widget chip(AskedServiceStatus status, String label) {
      final bool on = current == status;
      return Padding(
        padding: EdgeInsets.only(left: 8.w),
        child: ChoiceChip(
          selected: on,
          label: Text(label, style: TextStyle(fontSize: 12.r)),
          selectedColor: AppTheme.accent,
          labelStyle: TextStyle(
            color: on ? Colors.white : AppTheme.textPrimary,
            fontSize: 12.r,
          ),
          onSelected: (_) => cubit.loadProjectsForReview(status: status),
        ),
      );
    }

    return Padding(
      padding: EdgeInsets.fromLTRB(16.w, 10.h, 16.w, 4.h),
      child: Row(
        children: <Widget>[
          chip(AskedServiceStatus.pending, 'قيد المراجعة'),
          chip(AskedServiceStatus.rejected, 'المرفوضة'),
        ],
      ),
    );
  }

  Widget _row(UsersCubit cubit, AskedService project) {
    final bool busy = _busy.contains(_keyOf(project));
    return Padding(
      padding: EdgeInsets.fromLTRB(14.w, 6.h, 14.w, 0),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          // The card the contractor would see, so the decision is taken on the
          // thing being decided rather than on a summary of it.
          ProjectCard(
            askedService: project,
            // Opens the full project — the description, every photo, the
            // budget — because a decision taken on a card is a decision taken
            // on a summary of the thing being decided.
            onTap: () {
              Navigator.of(context).push(
                MaterialPageRoute<void>(
                  builder: (BuildContext ctx) => BlocProvider<UsersCubit>.value(
                    value: cubit,
                    child: FullAskedServcePoge(askedService: project),
                  ),
                ),
              );
            },
          ),
          if (project.reviewNote.trim().isNotEmpty)
            Padding(
              padding: EdgeInsets.only(top: 6.h),
              child: Text(
                'سبب الرفض السابق: ${project.reviewNote}',
                textAlign: TextAlign.right,
                style: TextStyle(
                    fontSize: 11.r, color: const Color(0xFF7A1F1A)),
              ),
            ),
          Padding(
            padding: EdgeInsets.only(top: 6.h, bottom: 4.h),
            child: Row(
              children: <Widget>[
                Text(
                  '${project.customerName} — ${project.customerPhone}',
                  style: TextStyle(fontSize: 11.r, color: AppTheme.textFaint),
                ),
                const Spacer(),
                if (busy)
                  SizedBox(
                    width: 18.r,
                    height: 18.r,
                    child: const CircularProgressIndicator(strokeWidth: 2),
                  )
                else ...<Widget>[
                  if (project.status != AskedServiceStatus.rejected) ...<Widget>[
                    OutlinedButton(
                      onPressed: () => _reject(cubit, project),
                      style: OutlinedButton.styleFrom(
                        side: const BorderSide(color: Color(0xFFB3261E)),
                        visualDensity: VisualDensity.compact,
                      ),
                      child: Text(
                        'رفض',
                        style: TextStyle(
                            fontSize: 11.5.r, color: const Color(0xFFB3261E)),
                      ),
                    ),
                    SizedBox(width: 8.w),
                  ],
                  ElevatedButton(
                    onPressed: () => _approve(cubit, project),
                    style: ElevatedButton.styleFrom(
                      elevation: 0,
                      backgroundColor: AppTheme.accent,
                      visualDensity: VisualDensity.compact,
                    ),
                    child: Text(
                      'اعتماد ونشر',
                      style: TextStyle(fontSize: 11.5.r, color: Colors.white),
                    ),
                  ),
                ],
              ],
            ),
          ),
          Divider(height: 18.h, color: AppTheme.divider),
        ],
      ),
    );
  }

  Future<void> _decide(
    UsersCubit cubit,
    AskedService project,
    AskedServiceStatus status,
    String note,
  ) async {
    final String key = _keyOf(project);
    setState(() => _busy.add(key));
    final bool ok = await cubit.reviewProject(
      project: project,
      status: status,
      reviewNote: note,
    );
    if (!mounted) return;
    setState(() => _busy.remove(key));
    if (ok) {
      showDoneToast(
        status == AskedServiceStatus.open ? 'تم نشر المشروع' : 'تم رفض المشروع',
        context,
      );
    } else {
      showAlertToast('تعذر حفظ القرار، حاول مرة أخرى', context);
    }
  }

  Future<void> _approve(UsersCubit cubit, AskedService project) =>
      // The note is cleared with the approval: a rejection reason left standing
      // beside a published project is a note about a version that no longer
      // exists.
      _decide(cubit, project, AskedServiceStatus.open, '');

  Future<void> _reject(UsersCubit cubit, AskedService project) async {
    final String? reason = await _askForReason(context);
    if (reason == null || reason.trim().isEmpty || !mounted) return;
    await _decide(cubit, project, AskedServiceStatus.rejected, reason.trim());
  }

  /// The refusal dialog: presets as one-tap chips, plus free text. Tapping a
  /// chip fills the field rather than sending, so the moderator can append
  /// specifics before it goes.
  Future<String?> _askForReason(BuildContext context) {
    final TextEditingController controller = TextEditingController();
    return showDialog<String>(
      context: context,
      builder: (BuildContext ctx) => AlertDialog(
        backgroundColor: AppTheme.surface,
        title: Text('سبب الرفض', style: TextStyle(fontSize: 15.r)),
        content: SizedBox(
          width: double.maxFinite,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: <Widget>[
              Wrap(
                spacing: 6.w,
                runSpacing: 6.h,
                children: <Widget>[
                  for (final String reason in kProjectRejectReasons)
                    ActionChip(
                      label: Text(reason, style: TextStyle(fontSize: 10.5.r)),
                      onPressed: () => controller.text = reason,
                    ),
                ],
              ),
              SizedBox(height: 10.h),
              TextField(
                controller: controller,
                maxLength: 300,
                maxLines: 3,
                style: TextStyle(fontSize: 13.r),
                decoration: InputDecoration(
                  hintText: 'يصل هذا النص لصاحب المشروع — اشرح ما يجب تعديله',
                  hintStyle:
                      TextStyle(fontSize: 11.5.r, color: AppTheme.textFaint),
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(12.r),
                  ),
                ),
              ),
            ],
          ),
        ),
        actions: <Widget>[
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(),
            child: Text('إلغاء', style: TextStyle(fontSize: 13.r)),
          ),
          ElevatedButton(
            onPressed: () => Navigator.of(ctx).pop(controller.text.trim()),
            style: ElevatedButton.styleFrom(
              elevation: 0,
              backgroundColor: const Color(0xFFB3261E),
            ),
            child: Text(
              'رفض المشروع',
              style: TextStyle(fontSize: 13.r, color: Colors.white),
            ),
          ),
        ],
      ),
    );
  }
}
