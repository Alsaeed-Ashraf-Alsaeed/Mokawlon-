import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/models/project.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/shared.dart';
import 'package:real_state/styles/my_style.dart';
import 'package:real_state/ui/widgets/custom_textformfield.dart';
import 'package:real_state/ui/widgets/home/home_dialogs.dart';
import 'package:real_state/ui/widgets/home/home_style.dart';
import 'package:real_state/ui/widgets/home/profile_section.dart';
import 'package:real_state/ui/widgets/home/remote_image.dart';
import 'package:real_state/ui/widgets/profile/profile_shell.dart';
import 'package:real_state/ui/widgets/profile/profile_sheets.dart';

/// Pushed sub-pages for the two list-shaped capabilities of a contractor
/// profile: the services he offers and his past projects. Both used to be
/// accordions on the main profile scroll.

/// Shared page chrome: green app bar, [MyStyles.c1] body.
class _ProfileSubScaffold extends StatelessWidget {
  const _ProfileSubScaffold({
    required this.title,
    required this.child,
  });

  final String title;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: MyStyles.c1,
      appBar: AppBar(
        backgroundColor: MyStyles.c2,
        iconTheme: const IconThemeData(color: Colors.white),
        centerTitle: true,
        title: Text(
          title,
          textDirection: TextDirection.rtl,
          style: MyStyles.textMedium.copyWith(fontSize: 16.r),
        ),
      ),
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
  final TextEditingController serviceController = TextEditingController();

  bool adding = false;
  String? removing;
  String? error;

  @override
  void dispose() {
    serviceController.dispose();
    super.dispose();
  }

  UserModel? get user => widget.cubit.currentUserModel;

  Future<void> _add() async {
    final UserModel? u = user;
    if (u == null) return;

    if (u.services.length >= 10) {
      setState(() => error = 'لا يمكن إضافه كثر من 10 خدمات');
      return;
    }
    final String service = serviceController.text.trim();
    if (service.length < 3) {
      setState(() => error = 'يجب ان لا تقل عدد الحروف عن 3 أحرف');
      return;
    }
    if (u.services.any((s) => s.toString().trim() == service)) {
      setState(() => error = 'هذه الخدمة مضافة بالفعل');
      return;
    }

    setState(() {
      adding = true;
      error = null;
    });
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
    serviceController.clear();
    FocusScope.of(context).unfocus();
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
                  'أضف حتى 10 خدمات تظهر لأصحاب العمل',
                  textAlign: TextAlign.right,
                  textDirection: TextDirection.rtl,
                  style: MyStyles.textsmall
                      .copyWith(color: Colors.black54, fontSize: 11.r),
                ),
                SizedBox(height: 10.h),
                if (error != null) ProfileErrorBanner(message: error!),
                CustomField(
                  width: double.infinity,
                  height: 46.h,
                  controller: serviceController,
                  hint: ' أسم الخدمة هنا ......',
                  onTap: () => adjustCursor(serviceController, setState),
                ),
                SizedBox(height: 12.h),
                ProfileActionButton(
                  text: 'إضافه خدمه ',
                  icon: Icons.add_circle_outline,
                  busy: adding,
                  onTap: _add,
                ),
              ],
            ),
          ),
          SizedBox(height: 16.h),
          if (services.isEmpty)
            _EmptyState(
              icon: Icons.design_services,
              message: 'لم تضف أي خدمة بعد',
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
                ? Center(
                    child: _EmptyState(
                      icon: Icons.construction,
                      message: 'لم تضف أي مشروع بعد',
                    ),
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
              padding: EdgeInsetsDirectional.only(start: 10.w),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.end,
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

class _EmptyState extends StatelessWidget {
  const _EmptyState({required this.icon, required this.message});

  final IconData icon;
  final String message;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsetsDirectional.symmetric(vertical: 30.h),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 40.r, color: MyStyles.c2.withValues(alpha: 0.5)),
          SizedBox(height: 8.h),
          Text(
            message,
            textAlign: TextAlign.center,
            textDirection: TextDirection.rtl,
            style: HomeStyle.emptyState,
          ),
        ],
      ),
    );
  }
}
