// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/project.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/styles/app_theme.dart';
import 'package:real_state/ui/widgets/empty_state.dart';
import 'package:real_state/styles/my_style.dart';
import 'package:real_state/ui/widgets/home/home_dialogs.dart';
import 'package:real_state/ui/widgets/home/home_style.dart';
import 'package:real_state/ui/widgets/home/profile_section.dart';
import 'package:real_state/ui/widgets/home/remote_image.dart';
import 'package:real_state/ui/widgets/profile/profile_shell.dart';
import 'package:real_state/ui/widgets/profile/profile_sheets.dart';
import 'package:real_state/ui/widgets/request/trade_picker.dart';

/// Pushed sub-pages for the two list-shaped capabilities of a contractor
/// profile: the services he offers and his past projects. Both used to be
/// accordions on the main profile scroll.

/// Shared page chrome: the app's white bar and white body, matching the
/// profile tab these pages are pushed from.
class _ProfileSubScaffold extends StatelessWidget {
  const _ProfileSubScaffold({
    required this.title,
    required this.child,
  });

  final String title;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    // White ground and the shared white chrome. Every profile sub-page opened
    // off a white profile tab into a light-green page with a dark-green bar —
    // the pre-rework styling that the rest of the app has already left behind.
    return Scaffold(
      backgroundColor: AppTheme.surface,
      appBar: AppTheme.appBar(context, title),
      body: SafeArea(top: false, child: child),
    );
  }
}

// ----------------------------------------------------------------- services

/// "خدماتي" - add up to 10 services, remove any of them.
class ProfileServicesPage extends StatefulWidget {
  const ProfileServicesPage({super.key, required this.cubit});

  final UsersCubit cubit;

  @override
  State<ProfileServicesPage> createState() => _ProfileServicesPageState();
}

class _ProfileServicesPageState extends State<ProfileServicesPage> {
  /// Trades ticked in the picker but not yet written to the account.
  ///
  /// The service used to be **typed** into a text field, which is how the
  /// directory filled up with spelling variants ("كهربائى", "كهربائي ") that
  /// no filter ever matches: the trade filters compare by equality against the
  /// entries of `jobs`. Picking from that same list is the only way a
  /// contractor's services and the customer's filters stay the same strings.
  List<String> _picked = <String>[];

  bool adding = false;
  String? removing;
  String? error;

  UserModel? get user => widget.cubit.currentUserModel;

  Future<void> _add() async {
    final UserModel? u = user;
    if (u == null) return;

    if (_picked.isEmpty) {
      setState(() => error = 'اختر خدمة من القائمة أولًا');
      return;
    }
    if (u.services.length + _picked.length > 10) {
      setState(() => error = 'لا يمكن إضافة أكثر من 10 خدمات');
      return;
    }

    setState(() {
      adding = true;
      error = null;
    });
    // Written one at a time so a mid-list failure keeps what already landed:
    // each success is removed from the pending selection before the next
    // write, and a failure leaves the remainder ticked for a retry.
    for (final String service in List<String>.from(_picked)) {
      try {
        await widget.cubit.addNewService(service: service, context: context);
      } catch (e) {
        if (!mounted) return;
        setState(() {
          adding = false;
          error = 'تعذر إضافة الخدمة, برجاء المحاولة مرة أخرى';
        });
        return;
      }
      if (!mounted) return;
      _picked.remove(service);
    }
    setState(() => adding = false);
  }

  Future<void> _remove(String service) async {
    final bool confirmed = await showConfirmDialog(
      context,
      title: 'حذف الخدمة',
      message: 'هل تريد حذف "$service" من خدماتك ؟',
      confirmText: 'حذف',
    );
    if (!confirmed || !mounted) return;

    setState(() {
      removing = service;
      error = null;
    });
    try {
      await widget.cubit.removeUserService(service);
    } catch (e) {
      if (!mounted) return;
      setState(() {
        removing = null;
        error = 'تعذر حذف الخدمة, برجاء المحاولة مرة أخرى';
      });
      return;
    }
    if (!mounted) return;
    // Only drop it from the in-memory model once the write really landed.
    user?.services.removeWhere((e) => e.toString() == service);
    setState(() => removing = null);
  }

  @override
  Widget build(BuildContext context) {
    final List services = user?.services ?? [];

    return _ProfileSubScaffold(
      title: 'خدماتي',
      child: ListView(
        padding: EdgeInsetsDirectional.fromSTEB(
          HomeStyle.pagePaddingH,
          16.h,
          HomeStyle.pagePaddingH,
          24.h,
        ),
        children: [
          Container(
            padding:
                EdgeInsetsDirectional.symmetric(horizontal: 14.w, vertical: 14.h),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(HomeStyle.cardRadius),
              boxShadow: HomeStyle.softShadow,
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  'اختر من القائمة حتى 10 خدمات تظهر لأصحاب العمل — '
                  'الاختيار من القائمة هو ما يجعل العملاء يجدونك عند التصفية',
                  textAlign: TextAlign.right,
                  textDirection: TextDirection.rtl,
                  style: MyStyles.textsmall
                      .copyWith(color: Colors.black54, fontSize: 11.r),
                ),
                SizedBox(height: 10.h),
                if (error != null) ProfileErrorBanner(message: error!),
                TradePicker(
                  selected: _picked,
                  maxSelection: 10,
                  onChanged: (List<String> next) {
                    // Trades already on the account stay out of the pending
                    // selection — re-adding one would be refused by the
                    // duplicate guard anyway, and a chip that ticks and then
                    // errors reads as broken.
                    final List<dynamic> existing = user?.services ?? <dynamic>[];
                    bool alreadyAdded(String s) => existing
                        .any((dynamic e) => e.toString().trim() == s.trim());
                    setState(() {
                      error = next.any(alreadyAdded)
                          ? 'هذه الخدمة مضافة بالفعل'
                          : null;
                      _picked = next
                          .where((String s) => !alreadyAdded(s))
                          .toList();
                    });
                  },
                ),
                SizedBox(height: 12.h),
                ProfileActionButton(
                  text: _picked.length > 1
                      ? 'إضافة الخدمات المحددة (${_picked.length})'
                      : 'إضافه خدمه ',
                  icon: Icons.add_circle_outline,
                  busy: adding,
                  onTap: _add,
                ),
              ],
            ),
          ),
          SizedBox(height: 16.h),
          if (services.isEmpty)
            const AppEmptyState(
              icon: Icons.design_services,
              title: 'لم تضف أي خدمة بعد',
              message: 'أضف الخدمات التي تقدمها ليجدك العملاء الباحثون عنها.',
            )
          else
            Container(
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(HomeStyle.cardRadius),
                boxShadow: HomeStyle.softShadow,
              ),
              child: Column(
                children: List.generate(services.length, (idx) {
                  final String service = services[idx].toString();
                  return Padding(
                    padding: EdgeInsetsDirectional.symmetric(
                      horizontal: 12.w,
                      vertical: 10.h,
                    ),
                    child: Row(
                      children: [
                        if (removing == service)
                          SizedBox(
                            width: 20.r,
                            height: 20.r,
                            child: const CircularProgressIndicator(
                              strokeWidth: 2,
                              color: Colors.red,
                            ),
                          )
                        else
                          InkWell(
                            onTap: removing == null
                                ? () => _remove(service)
                                : null,
                            child: Icon(
                              Icons.delete_outline,
                              size: 22.r,
                              color: Colors.red,
                            ),
                          ),
                        Expanded(
                          child: Padding(
                            padding: EdgeInsetsDirectional.symmetric(
                              horizontal: 8.w,
                            ),
                            child: Text(
                              service,
                              textAlign: TextAlign.right,
                              textDirection: TextDirection.rtl,
                              overflow: TextOverflow.ellipsis,
                              style: MyStyles.textsmall.copyWith(
                                color: Colors.black87,
                                fontSize: 13.r,
                              ),
                            ),
                          ),
                        ),
                        Icon(Icons.circle, size: 9.r, color: MyStyles.c2),
                      ],
                    ),
                  );
                }),
              ),
            ),
        ],
      ),
    );
  }
}

// ----------------------------------------------------------------- projects

/// "أعمالي السابقة" - the list of past projects plus the add flow.
class ProfileProjectsPage extends StatefulWidget {
  const ProfileProjectsPage({super.key, required this.cubit});

  final UsersCubit cubit;

  @override
  State<ProfileProjectsPage> createState() => _ProfileProjectsPageState();
}

class _ProfileProjectsPageState extends State<ProfileProjectsPage> {
  UserModel? get user => widget.cubit.currentUserModel;

  Future<void> _add() async {
    final bool added = await showAddProjectSheet(context, cubit: widget.cubit);
    if (!mounted || !added) return;
    setState(() {});
  }

  @override
  Widget build(BuildContext context) {
    final List raw = user?.projects ?? [];
    final List<ProjectModel> projects = raw
        .whereType<Map>()
        .map((e) => ProjectModel.fromJson(e))
        .toList()
      ..sort((a, b) => b.date.compareTo(a.date));

    return _ProfileSubScaffold(
      title: 'أعمالي السابقة',
      child: Column(
        children: [
          Expanded(
            child: projects.isEmpty
                ? const AppEmptyState(
                    icon: Icons.construction,
                    title: 'لم تضف أي مشروع بعد',
                    message: 'صور أعمالك السابقة تعطي العميل سبباً لاختيارك.',
                  )
                : ListView.builder(
                    padding: EdgeInsetsDirectional.fromSTEB(
                      HomeStyle.pagePaddingH,
                      16.h,
                      HomeStyle.pagePaddingH,
                      16.h,
                    ),
                    itemCount: projects.length,
                    itemBuilder: (context, index) =>
                        _ProjectCard(project: projects[index]),
                  ),
          ),
          Padding(
            padding: EdgeInsetsDirectional.fromSTEB(
              HomeStyle.pagePaddingH,
              8.h,
              HomeStyle.pagePaddingH,
              16.h,
            ),
            child: ProfileActionButton(
              text: 'أضف مشروع جديد',
              icon: Icons.add,
              onTap: _add,
            ),
          ),
        ],
      ),
    );
  }
}

class _ProjectCard extends StatelessWidget {
  const _ProjectCard({required this.project});

  final ProjectModel project;

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: EdgeInsetsDirectional.only(bottom: 12.h),
      padding: EdgeInsetsDirectional.all(10.r),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(HomeStyle.cardRadius),
        boxShadow: HomeStyle.softShadow,
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            child: Padding(
              // Was `start: 10` — padding on the far side of the text, which
              // left the title and description butted flush against the
              // thumbnail with nothing between them. The gap has to be on the
              // side the image is on.
              padding: EdgeInsetsDirectional.only(end: 10.w),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    project.name,
                    textAlign: TextAlign.right,
                    textDirection: TextDirection.rtl,
                    style: MyStyles.textsmall.copyWith(
                      color: MyStyles.c2,
                      fontSize: 13.r,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                  SizedBox(height: 4.h),
                  Text(
                    project.comment,
                    textAlign: TextAlign.right,
                    textDirection: TextDirection.rtl,
                    maxLines: 3,
                    overflow: TextOverflow.ellipsis,
                    style: MyStyles.textsmall.copyWith(
                      color: Colors.black54,
                      fontSize: 11.r,
                    ),
                  ),
                ],
              ),
            ),
          ),
          ClipRRect(
            borderRadius: BorderRadius.circular(10.r),
            // Storage answers 402 today: RemoteImage falls back to an icon
            // rather than a broken-image glyph.
            child: RemoteImage(
              url: project.imageUrl,
              width: 68.r,
              height: 68.r,
              fallbackIcon: Icons.construction,
            ),
          ),
        ],
      ),
    );
  }
}

