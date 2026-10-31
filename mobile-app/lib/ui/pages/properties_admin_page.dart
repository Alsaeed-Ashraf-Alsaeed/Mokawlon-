// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';

import '../../data/models/property_model.dart';
import '../../data/properties/property_schema.dart';
import '../../logic/properties_cubit/properties_cubit.dart';
import '../../logic/properties_cubit/properties_states.dart';
import '../../shared.dart';
import '../../styles/app_theme.dart';
import '../widgets/home/home_dialogs.dart';
import '../widgets/list_footer.dart';
import '../widgets/properties/property_card.dart';
import '../widgets/properties/property_strip.dart';

/// The admin review queue for قسم العقارات.
///
/// Same three verbs as the sponsored queue — approve, refuse with a reason,
/// delete — with one addition: the refusal dialog offers the preset reasons
/// derived from Art. 7 of the REGA advertising regulation
/// ([kPropertyRejectReasons]), because most refusals here ARE those reasons
/// and a moderator should not have to re-type the law.
///
/// What an admin checks before approving is written at the top of the queue:
/// the licence number present and unexpired, photos that match the text, a
/// contact route that matches the advertiser. The admin may never edit the
/// listing itself — `firestore.rules` refuses it — so the fix for bad copy
/// is a refusal that says what to change.
class PropertiesAdminPage extends StatefulWidget {
  const PropertiesAdminPage({super.key});

  @override
  State<PropertiesAdminPage> createState() => _PropertiesAdminPageState();
}

class _PropertiesAdminPageState extends State<PropertiesAdminPage> {
  final ScrollController _scroll = ScrollController();

  /// Per-row busy, not a global flag — deciding on one listing must not lock
  /// the whole queue.
  final Set<String> _busyIds = <String>{};

  @override
  void initState() {
    super.initState();
    final PropertiesCubit cubit = context.read<PropertiesCubit>();
    cubit.loadAdmin();
    _scroll.addListener(() {
      if (_scroll.position.pixels >
          _scroll.position.maxScrollExtent - 300.h) {
        cubit.loadAdmin(more: true);
      }
    });
  }

  @override
  void dispose() {
    _scroll.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppTheme.surface,
      appBar: AppTheme.appBar(context, 'مراجعة العقارات'),
      body: BlocBuilder<PropertiesCubit, PropertiesStates>(
        buildWhen: (PropertiesStates previous, PropertiesStates current) =>
            current is PropertiesAdminState,
        builder: (BuildContext context, PropertiesStates state) {
          final PropertiesCubit cubit = context.read<PropertiesCubit>();
          final PropertiesAdminState? admin =
              state is PropertiesAdminState ? state : null;
          return Column(
            children: <Widget>[
              _filterBar(cubit),
              Expanded(
                child: RefreshIndicator(
                  onRefresh: () => cubit.loadAdmin(reset: true),
                  child: admin == null
                      ? ListView(children: <Widget>[
                          Padding(
                            padding: EdgeInsets.symmetric(vertical: 80.h),
                            child: const Center(
                                child: CircularProgressIndicator()),
                          ),
                        ])
                      : admin.isEmpty
                          ? ListView(
                              physics: const AlwaysScrollableScrollPhysics(),
                              children: <Widget>[
                                PropertiesEmptyState(
                                  icon: Icons.fact_check_outlined,
                                  message: admin.hasError
                                      ? 'تعذر تحميل القائمة، تحقق من الاتصال'
                                      : admin.filter == PropertyFilter.pending
                                          ? 'لا توجد إعلانات بانتظار المراجعة'
                                          : 'لا توجد إعلانات في هذا التصنيف',
                                ),
                              ],
                            )
                          // `.builder` — see `my_properties_page.dart`.
                          : ListView.builder(
                              controller: _scroll,
                              physics: const AlwaysScrollableScrollPhysics(),
                              padding:
                                  EdgeInsets.only(top: 4.h, bottom: 30.h),
                              itemCount: admin.properties.length + 1,
                              itemBuilder: (BuildContext ctx, int index) {
                                if (index == admin.properties.length) {
                                  return ListEndFooter(
                                    loading: admin.loadingMore,
                                    completed: admin.completed,
                                    error: admin.error == null
                                        ? null
                                        : 'تعذر تحميل المزيد من العقارات',
                                    endLabel: 'نهاية القائمة',
                                    onLoadMore: () =>
                                        cubit.loadAdmin(more: true),
                                    onRetry: () =>
                                        cubit.loadAdmin(more: true),
                                  );
                                }
                                final Property property =
                                    admin.properties[index];
                                return PropertyListTile(
                                  property: property,
                                  onTap: () =>
                                      openPropertyPage(context, property),
                                  trailing: _reviewFooter(property),
                                );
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

  Widget _filterBar(PropertiesCubit cubit) {
    return SizedBox(
      height: 48.h,
      child: ListView(
        scrollDirection: Axis.horizontal,
        // RTL: the first chip belongs at the right edge.
        reverse: true,
        padding: EdgeInsets.symmetric(horizontal: 16.w, vertical: 8.h),
        children: <Widget>[
          for (final PropertyFilter filter in PropertyFilter.values.reversed)
            Padding(
              padding: EdgeInsets.only(right: 8.w),
              child: ChoiceChip(
                label: Text(filter.label, style: TextStyle(fontSize: 12.r)),
                selected: cubit.adminFilter == filter,
                selectedColor: AppTheme.tint,
                labelStyle: TextStyle(
                  fontSize: 12.r,
                  fontWeight: cubit.adminFilter == filter
                      ? FontWeight.bold
                      : FontWeight.normal,
                  color: cubit.adminFilter == filter
                      ? AppTheme.accent
                      : AppTheme.textSecondary,
                ),
                onSelected: (_) => cubit.loadAdmin(filter: filter),
              ),
            ),
        ],
      ),
    );
  }

  Widget _reviewFooter(Property property) {
    final bool busy = _busyIds.contains(property.id);
    final bool licenceProblem = property.isLicenceExpired &&
        property.offerGroup != PropertyOfferGroup.wanted;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        // The compliance facts an approval is supposed to have checked,
        // surfaced instead of remembered.
        Container(
          margin: EdgeInsets.only(bottom: 8.h),
          padding: EdgeInsets.all(10.r),
          decoration: BoxDecoration(
            color: licenceProblem
                ? const Color(0xFFFDEDED)
                : AppTheme.tint.withValues(alpha: .4),
            borderRadius: BorderRadius.circular(12.r),
          ),
          child: Text(
            <String>[
              'المعلن: ${property.ownerName} (${property.advertiserRole.label}) — ${property.ownerPhone}',
              if (property.offerGroup != PropertyOfferGroup.wanted)
                licenceProblem
                    ? '⚠ ترخيص الإعلان منتهٍ أو غير قابل للقراءة'
                    : 'الترخيص: ${property.adLicenseNumber} حتى ${property.adLicenseExpiry.split(' ').first}',
              if (property.falLicenseNumber.trim().isNotEmpty)
                'فال: ${property.falLicenseNumber}',
              if (property.hasDisputes)
                '⚠ أفصح عن نزاع: ${property.rightsNotes}',
            ].join('\n'),
            style: TextStyle(
              fontSize: 11.r,
              height: 1.7,
              color: licenceProblem
                  ? const Color(0xFF7A1F1A)
                  : AppTheme.textSecondary,
            ),
          ),
        ),
        Row(
          children: <Widget>[
            PropertyStatusPill(property: property),
            const Spacer(),
            if (busy)
              SizedBox(
                width: 18.r,
                height: 18.r,
                child: const CircularProgressIndicator(strokeWidth: 2),
              )
            else ...<Widget>[
              OutlinedButton(
                onPressed: () => _delete(property),
                style: OutlinedButton.styleFrom(
                  side: const BorderSide(color: Color(0xFFB3261E)),
                  visualDensity: VisualDensity.compact,
                ),
                child: Text(
                  'حذف',
                  style: TextStyle(
                      fontSize: 11.5.r, color: const Color(0xFFB3261E)),
                ),
              ),
              SizedBox(width: 8.w),
              OutlinedButton(
                onPressed: () => _reject(property),
                style:
                    OutlinedButton.styleFrom(visualDensity: VisualDensity.compact),
                child: Text('رفض', style: TextStyle(fontSize: 11.5.r)),
              ),
              SizedBox(width: 8.w),
              ElevatedButton(
                onPressed: () => _approve(property),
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
      ],
    );
  }

  /// The runs a moderator can choose from. The composer's default sits in
  /// the middle; a week is for a listing the moderator wants back in review
  /// soon, half a year for a long-let the author will not return to renew.
  static const List<int> _runOptions = <int>[7, 14, 30, kPropertyDurationDays, 90, 180];

  Future<void> _approve(Property property) async {
    final int? runDays = await _askForRun(context);
    // `null` is a dismissed sheet; nothing was decided.
    if (runDays == null || !mounted) return;

    setState(() => _busyIds.add(property.id));
    final bool ok = await context.read<PropertiesCubit>().decide(
          property: property,
          status: PropertyStatus.approved,
          runDays: runDays,
        );
    if (!mounted) return;
    setState(() => _busyIds.remove(property.id));
    if (ok) {
      showDoneToast('تم اعتماد الإعلان ونشره لمدة $runDays يوماً', context);
    } else {
      showAlertToast('تعذر اعتماد الإعلان', context);
    }
  }

  /// "Approve for how long?" — a sheet of runs, the default pre-selected.
  /// The same choice the website's queue offers, so a listing approved from
  /// either side lives exactly as long.
  Future<int?> _askForRun(BuildContext context) {
    return showModalBottomSheet<int>(
      context: context,
      backgroundColor: Colors.white,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20.r)),
      ),
      builder: (BuildContext ctx) {
        return SafeArea(
          child: Padding(
            padding: EdgeInsets.fromLTRB(20.w, 16.h, 20.w, 12.h),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                Text(
                  'مدة النشر',
                  textAlign: TextAlign.start,
                  style: TextStyle(fontSize: 16.r, fontWeight: FontWeight.bold),
                ),
                SizedBox(height: 4.h),
                Text(
                  'يظهر الإعلان في القسم حتى نهاية المدة، ثم يتوقف تلقائياً.',
                  textAlign: TextAlign.start,
                  style: TextStyle(fontSize: 12.r, color: AppTheme.textSecondary),
                ),
                SizedBox(height: 12.h),
                Wrap(
                  spacing: 8.w,
                  runSpacing: 8.h,
                  children: _runOptions.map((int days) {
                    final bool isDefault = days == kPropertyDurationDays;
                    return ChoiceChip(
                      label: Text('$days يوماً'),
                      selected: isDefault,
                      selectedColor: AppTheme.accent.withValues(alpha: 0.12),
                      labelStyle: TextStyle(
                        fontSize: 13.r,
                        fontWeight: isDefault ? FontWeight.bold : FontWeight.normal,
                        color: isDefault ? AppTheme.accent : Colors.black87,
                      ),
                      onSelected: (_) => Navigator.of(ctx).pop(days),
                    );
                  }).toList(),
                ),
                SizedBox(height: 8.h),
              ],
            ),
          ),
        );
      },
    );
  }

  Future<void> _reject(Property property) async {
    final String? note = await _askForReason(context);
    // `null` is a cancelled dialog; an empty string is a deliberate refusal
    // with no reason given. Only the first must abort.
    if (note == null || !mounted) return;

    setState(() => _busyIds.add(property.id));
    final bool ok = await context.read<PropertiesCubit>().decide(
          property: property,
          status: PropertyStatus.rejected,
          note: note,
        );
    if (!mounted) return;
    setState(() => _busyIds.remove(property.id));
    if (ok) {
      showDoneToast('تم رفض الإعلان وإبلاغ صاحبه', context);
    } else {
      showAlertToast('تعذر رفض الإعلان', context);
    }
  }

  Future<void> _delete(Property property) async {
    final bool confirmed = await showConfirmDialog(
      context,
      title: 'حذف الإعلان العقاري',
      message: 'سيتم حذف الإعلان نهائيًا من قاعدة البيانات. '
          'استخدم «رفض» بدلًا من ذلك إذا أردت إبلاغ صاحبه بالسبب.',
      confirmText: 'حذف نهائي',
    );
    if (!confirmed || !mounted) return;

    setState(() => _busyIds.add(property.id));
    final bool ok =
        await context.read<PropertiesCubit>().deleteProperty(property, asModerator: true);
    if (!mounted) return;
    setState(() => _busyIds.remove(property.id));
    if (ok) {
      showDoneToast('تم حذف الإعلان', context);
    } else {
      showAlertToast('تعذر حذف الإعلان', context);
    }
  }

  /// The refusal dialog: the Art. 7 preset reasons as one-tap chips, plus
  /// free text. Tapping a chip fills the field rather than sending, so the
  /// moderator can append specifics before it goes.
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
                  for (final String reason in kPropertyRejectReasons)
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
                  hintText:
                      'يصل هذا النص لصاحب الإعلان — اشرح ما يجب تعديله',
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
              'رفض الإعلان',
              style: TextStyle(fontSize: 13.r, color: Colors.white),
            ),
          ),
        ],
      ),
    );
  }
}
