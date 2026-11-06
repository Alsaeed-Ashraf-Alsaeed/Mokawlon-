// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:real_state/ui/widgets/profile/project_photos_editor.dart';
import 'package:real_state/data/models/project.dart' show projectPhotosLabel;
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/api/api_client.dart' show ApiException;
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/data/api/portfolio_api.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/shared.dart' show showAlertToast, showDoneToast;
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

// Pushed sub-pages for the two list-shaped capabilities of a contractor
// profile: the services he offers and his past projects. Both used to be
// accordions on the main profile scroll.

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
  /// Null while the first read is out.
  List<PortfolioEntry>? projects;
  String? loadError;

  /// The project whose removal is under way.
  String? removing;

  @override
  void initState() {
    super.initState();
    _load();
  }

  /// GET /me/portfolio, every visit: the list is the server's, hidden rows included.
  Future<void> _load() async {
    setState(() => loadError = null);
    try {
      final List<PortfolioEntry> read = await widget.cubit.loadMyPortfolio();
      if (!mounted) return;
      setState(() => projects = read);
    } catch (e) {
      if (!mounted) return;
      setState(() => loadError = e is ApiException ? apiMessage(e) : 'تعذر تحميل المشاريع, برجاء المحاولة مرة أخرى');
    }
  }

  Future<void> _add() async {
    // Not before the list is read: a cap or a duplicate is the server's to refuse, but a page
    // still loading, or failed, has no list to draw the answer into.
    if (projects == null) return;
    final bool added = await showAddProjectSheet(context, cubit: widget.cubit);
    if (!mounted || !added) return;
    setState(() => projects = widget.cubit.myPortfolio ?? projects);
  }

  /// «تعديل الصور» (GALLERY-EDIT): the editor sends B6 and reads the list again; the page draws it.
  Future<void> _editPhotos(PortfolioEntry project) async {
    final bool saved = await showProjectPhotosEditor(context, cubit: widget.cubit, project: project);
    if (!mounted || !saved) return;
    setState(() => projects = widget.cubit.myPortfolio ?? projects);
  }

  Future<void> _remove(PortfolioEntry project) async {
    final bool confirmed = await showConfirmDialog(
      context,
      title: 'حذف المشروع',
      message: 'هل تريد حذف "${project.title}" من أعمالك السابقة ؟',
      confirmText: 'حذف',
    );
    if (!confirmed || !mounted) return;
    setState(() => removing = project.id);
    try {
      await widget.cubit.removeProject(project);
    } catch (e) {
      if (!mounted) return;
      setState(() => removing = null);
      showAlertToast(e is ApiException ? apiMessage(e) : 'تعذر حذف المشروع, برجاء المحاولة مرة أخرى', context);
      return;
    }
    if (!mounted) return;
    setState(() {
      removing = null;
      // The list as read again; where that read failed, the row the server removed is dropped here.
      projects = widget.cubit.myPortfolio ??
          <PortfolioEntry>[for (final PortfolioEntry p in projects ?? const <PortfolioEntry>[]) if (p.id != project.id) p];
    });
    showDoneToast('تم حذف المشروع', context);
  }

  Widget _body() {
    final List<PortfolioEntry>? shown = projects;
    if (shown == null && loadError == null) return const Center(child: CircularProgressIndicator());
    if (shown == null) {
      return AppEmptyState(
        icon: Icons.cloud_off,
        title: loadError!,
        actionLabel: 'إعادة المحاولة',
        onAction: () {
          setState(() => loadError = null);
          _load();
        },
        tone: EmptyStateTone.error,
      );
    }
    if (shown.isEmpty) {
      return const AppEmptyState(
        icon: Icons.construction,
        title: 'لم تضف أي مشروع بعد',
        message: 'صور أعمالك السابقة تعطي العميل سبباً لاختيارك.',
      );
    }
    return ListView.builder(
      padding: EdgeInsetsDirectional.fromSTEB(
        HomeStyle.pagePaddingH,
        16.h,
        HomeStyle.pagePaddingH,
        16.h,
      ),
      itemCount: shown.length,
      itemBuilder: (context, index) => _ProjectCard(
        project: shown[index],
        busy: removing == shown[index].id,
        onDelete: () => _remove(shown[index]),
        onEditPhotos: shown[index].gallery.isEmpty ? null : () => _editPhotos(shown[index]),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return _ProfileSubScaffold(
      title: 'أعمالي السابقة',
      child: Column(
        children: [
          Expanded(child: _body()),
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
  const _ProjectCard({required this.project, required this.busy, required this.onDelete, this.onEditPhotos});

  final PortfolioEntry project;

  /// «تعديل الصور»; null where the list carried no pictures to edit.
  final VoidCallback? onEditPhotos;

  /// This project's removal is under way: its button turns into a spinner.
  final bool busy;
  final VoidCallback onDelete;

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
                    project.title,
                    textAlign: TextAlign.right,
                    textDirection: TextDirection.rtl,
                    style: MyStyles.textsmall.copyWith(
                      color: MyStyles.c2,
                      fontSize: 13.r,
                      fontWeight: FontWeight.bold,
                    ),
                  ),
                  if (project.isHidden) ...<Widget>[
                    SizedBox(height: 4.h),
                    // A moderator took it off the public pages; it is still the owner's to remove.
                    Text(
                      'مخفي عن الزوار',
                      textDirection: TextDirection.rtl,
                      style: MyStyles.textsmall.copyWith(color: Colors.redAccent, fontSize: 11.r),
                    ),
                  ],
                  SizedBox(height: 4.h),
                  Text(
                    project.note,
                    textAlign: TextAlign.right,
                    textDirection: TextDirection.rtl,
                    maxLines: 3,
                    overflow: TextOverflow.ellipsis,
                    style: MyStyles.textsmall.copyWith(
                      color: Colors.black54,
                      fontSize: 11.r,
                    ),
                  ),
                  // «صورتان» / «N صور», the site's card's words; one picture says nothing.
                  if (projectPhotosLabel(project.photos.length) case final String count when count.isNotEmpty) ...<Widget>[
                    SizedBox(height: 4.h),
                    Text(
                      count,
                      key: ValueKey<String>('portfolio-count-${project.id}'),
                      textDirection: TextDirection.rtl,
                      style: MyStyles.textsmall.copyWith(color: MyStyles.c2, fontSize: 11.r, fontWeight: FontWeight.w600),
                    ),
                  ],
                ],
              ),
            ),
          ),
          ClipRRect(
            borderRadius: BorderRadius.circular(10.r),
            // A picture that does not load: RemoteImage falls back to an icon
            // rather than a broken-image glyph.
            child: RemoteImage(
              url: project.imageUrl,
              width: 68.r,
              height: 68.r,
              fallbackIcon: Icons.construction,
            ),
          ),
          SizedBox(
            width: 40.r,
            // As tall as the thumbnail with one button; two take what they need.
            height: onEditPhotos == null ? 68.r : null,
            child: Center(
              child: busy
                  ? SizedBox(width: 18.r, height: 18.r, child: const CircularProgressIndicator(strokeWidth: 2))
                  : Column(
                      mainAxisSize: MainAxisSize.min,
                      children: <Widget>[
                        if (onEditPhotos != null)
                          IconButton(
                            key: ValueKey<String>('edit-photos-${project.id}'),
                            tooltip: kEditPhotosCopy['open'],
                            visualDensity: VisualDensity.compact,
                            icon: Icon(Icons.photo_library_outlined, color: MyStyles.c2, size: 22.r),
                            onPressed: onEditPhotos,
                          ),
                        IconButton(
                          tooltip: 'حذف المشروع',
                          visualDensity: VisualDensity.compact,
                          icon: Icon(Icons.delete_outline, color: Colors.redAccent, size: 22.r),
                          onPressed: onDelete,
                        ),
                      ],
                    ),
            ),
          ),
        ],
      ),
    );
  }
}

