import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_phoenix/flutter_phoenix.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/web_services/users_firestore/Users_firestore.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:real_state/main.dart';
import 'package:real_state/shared.dart';
import 'package:real_state/styles/app_theme.dart';
import 'package:real_state/styles/my_style.dart';
import 'package:real_state/logic/push/push_service.dart';
import 'package:real_state/ui/pages/blocked_accounts_page.dart';
import 'package:real_state/ui/pages/each_worker_page.dart';
import 'package:real_state/ui/widgets/home/commission_panel.dart';
import 'package:real_state/ui/widgets/home/home_dialogs.dart';
import 'package:real_state/ui/widgets/profile/profile_shell.dart';
import 'package:real_state/ui/widgets/profile/profile_sheets.dart';
import 'package:real_state/ui/widgets/profile/profile_sub_pages.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:url_launcher/url_launcher.dart';

/// "حسابي" - the real profile screen.
///
/// Everything that used to be a hand-rolled accordion on this scroll (edit
/// name, services, hourly rate, about me, past projects, request a service,
/// add a good) now lives in a bottom sheet or a pushed sub-page. What is left
/// here is what a profile should be: who you are, then a short, grouped index
/// of what you can do - with the destructive actions last and in red.
class ProfilePage extends StatefulWidget {
  const ProfilePage({
    super.key,
    required this.phone,
    this.requestServiceSignal = 0,
  });

  final String phone;

  /// Bumped by the shell when the user taps "طلب خدمة" on the home feed: this
  /// page then opens the "request a service" sheet straight away.
  final int requestServiceSignal;

  @override
  State<ProfilePage> createState() => _ProfilePageState();
}

class _ProfilePageState extends State<ProfilePage> {
  late final UsersCubit usersCubit;

  bool uploadingAvatar = false;
  bool isSigningOut = false;
  bool isDeletingAccount = false;

  @override
  void initState() {
    super.initState();
    usersCubit = BlocProvider.of<UsersCubit>(context);
    if (widget.requestServiceSignal > 0) {
      _handleRequestServiceSignal();
    }
  }

  @override
  void didUpdateWidget(covariant ProfilePage oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.requestServiceSignal != oldWidget.requestServiceSignal &&
        widget.requestServiceSignal > 0) {
      _handleRequestServiceSignal();
    }
  }

  void _handleRequestServiceSignal() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      _openAskService();
    });
  }

  UserModel? get _user => usersCubit.currentUserModel;

  bool get _isSignedIn => !isGuestUser && _user != null;

  bool get _isContractor => _isSignedIn && !_user!.wasCustomer;

  bool get _isCustomer => _isSignedIn && _user!.wasCustomer;

  @override
  Widget build(BuildContext context) {
    return Container(
      // White, like every other tab. This was the last screen still on the
      // light-green ground, which made "حسابي" read as a different app.
      color: AppTheme.surface,
      child: SafeArea(
        bottom: false,
        child: BlocBuilder<UsersCubit, UserStates>(
          buildWhen: (previous, current) => current is UserDataStates,
          builder: (context, states) {
            final UserModel? user = _user;

            return ListView(
              padding: EdgeInsetsDirectional.only(top: 12.h, bottom: 32.h),
              children: [
                ProfileHeaderCard(
                  user: user,
                  isGuest: isGuestUser,
                  uploadingAvatar: uploadingAvatar,
                  onChangeAvatar: _updateProfileImage,
                  onEditName: _openEditName,
                ),
                SizedBox(height: 18.h),
                if (!_isSignedIn)
                  ProfileGuestCard(onSignIn: _signOut)
                else ...[
                  _buildProfileGroup(user!),
                  if (_isContractor) _buildWorkGroup(user),
                  _buildActivityGroup(),
                ],
                if (_isContractor) const CommissionPanel(),
                _buildAccountGroup(),
              ],
            );
          },
        ),
      ),
    );
  }

  // ------------------------------------------------------- الملف الشخصي

  Widget _buildProfileGroup(UserModel user) {
    return ProfileGroup(
      title: 'الملف الشخصي',
      children: [
        ProfileTile(
          title: 'الأسم',
          value: user.name.trim().isEmpty ? 'أضف اسمك' : user.name,
          icon: Icons.drive_file_rename_outline,
          onTap: _openEditName,
        ),
        ProfileTile(
          title: 'الصورة الشخصية',
          value: 'إضغط لتغيير صورتك',
          icon: Icons.photo_camera_outlined,
          busy: uploadingAvatar,
          onTap: _updateProfileImage,
        ),
        if (_isContractor)
          ProfileTile(
            title: 'نبذة عني',
            value: user.aboutMe.trim().isEmpty
                ? 'قم بأضافه نبذه عنك لكي تصل إلي أصحاب العمل'
                : user.aboutMe,
            icon: Icons.my_library_books,
            onTap: _openAboutMe,
          ),
        ProfileTile(
          title: 'المدينة',
          value: user.location.trim().isEmpty
              ? 'لم تحدد المدينة'
              : user.location,
          icon: Icons.location_on_outlined,
          showChevron: false,
        ),
      ],
    );
  }

  // ------------------------------------------------------- خدماتي / أعمالي

  Widget _buildWorkGroup(UserModel user) {
    return ProfileGroup(
      title: 'خدماتي و أعمالي',
      children: [
        ProfileTile(
          title: 'الخدمات التي أقدمها',
          value: user.services.isEmpty
              ? 'لا توجد خدمات '
              : user.services.join(' * '),
          icon: Icons.design_services,
          onTap: _openServices,
        ),
        ProfileTile(
          title: 'سعر ساعة العمل',
          value: user.hourlyRate.trim().isEmpty
              ? 'لم تحدد سعر الساعه'
              : '${user.hourlyRate.trim()} ريال \\ الساعه',
          icon: Icons.attach_money_rounded,
          onTap: _openHourlyRate,
        ),
        ProfileTile(
          title: 'أعمالي و مشاريعي السابقة',
          value: user.projects.isEmpty
              ? 'لم تضف أي مشروع بعد'
              : '${user.projects.length} مشروع',
          icon: Icons.construction,
          onTap: _openProjects,
        ),
        ProfileTile(
          title: 'صفحتي كما تظهر لطالب الخدمه',
          icon: Icons.person,
          onTap: _openPublicPage,
        ),
      ],
    );
  }

  // ------------------------------------------------------------------ نشاطي

  Widget _buildActivityGroup() {
    return ProfileGroup(
      title: 'نشاطي',
      children: [
        if (_isCustomer)
          ProfileTile(
            title: 'أطلب تنفيذ خدمة أو مشروع',
            value: 'سيظهر طلبك للمقاولين',
            icon: Icons.home_repair_service,
            onTap: _openAskService,
          ),
        ProfileTile(
          title: 'إضافه سلعة للبيع',
          value: 'أضف سلعة أو معدات للتأجير',
          icon: Icons.sell,
          onTap: _openAddGood,
        ),
      ],
    );
  }

  // ----------------------------------------------------------------- الحساب

  Widget _buildAccountGroup() {
    return ProfileGroup(
      title: 'الحساب',
      children: [
        ProfileTile(
          title: 'تواصل معنا',
          value: 'واتساب الدعم',
          icon: Icons.call_end,
          onTap: _contactSupport,
        ),
        ProfileTile(
          title: 'الحسابات المحظورة',
          value: 'إدارة من حظرتهم',
          icon: Icons.block,
          onTap: _openBlockedAccounts,
        ),
        ProfileTile(
          title: isGuestUser ? 'تسجيل الدخول' : 'تسجيل الخروج',
          icon: Icons.power_settings_new,
          destructive: !isGuestUser,
          busy: isSigningOut,
          onTap: _signOut,
        ),
        if (_isSignedIn)
          ProfileTile(
            title: 'حذف الحساب',
            value: 'حذف نهائي لا يمكن التراجع عنه',
            icon: Icons.delete,
            destructive: true,
            busy: isDeletingAccount,
            onTap: _deleteAccount,
          ),
      ],
    );
  }

  // ----------------------------------------------------------------- flows

  /// Reachable for guests too: browsing is possible without an account, so the
  /// block list has to be manageable without one.
  void _openBlockedAccounts() {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => const BlockedAccountsPage(),
      ),
    );
  }

  Future<void> _updateProfileImage() async {
    if (!_isSignedIn) {
      _requireSignIn();
      return;
    }

    setState(() => uploadingAvatar = true);
    try {
      await usersCubit.updateProfileImageUrl();
    } catch (e) {
      if (!mounted) return;
      setState(() => uploadingAvatar = false);
      showAlertToast('تعذر رفع الصورة, برجاء المحاولة مرة أخرى', context);
      return;
    }
    if (!mounted) return;
    setState(() => uploadingAvatar = false);
  }

  Future<void> _openEditName() async {
    final UserModel? user = _user;
    if (user == null || isGuestUser) {
      _requireSignIn();
      return;
    }

    final bool saved = await showEditNameSheet(
      context,
      cubit: usersCubit,
      phone: widget.phone,
      currentName: user.name,
    );
    if (!mounted || !saved) return;
    setState(() {});
  }

  Future<void> _openAboutMe() async {
    final UserModel? user = _user;
    if (user == null) return;

    final bool saved = await showAboutMeSheet(
      context,
      cubit: usersCubit,
      currentAboutMe: user.aboutMe,
    );
    if (!mounted || !saved) return;
    setState(() {});
  }

  Future<void> _openHourlyRate() async {
    final UserModel? user = _user;
    if (user == null) return;

    final bool saved = await showHourlyRateSheet(
      context,
      cubit: usersCubit,
      currentRate: user.hourlyRate,
    );
    if (!mounted || !saved) return;
    setState(() {});
  }

  Future<void> _openServices() async {
    await Navigator.of(context).push(
      MaterialPageRoute(
        builder: (ctx) => ProfileServicesPage(cubit: usersCubit),
      ),
    );
    if (!mounted) return;
    setState(() {});
  }

  Future<void> _openProjects() async {
    await Navigator.of(context).push(
      MaterialPageRoute(
        builder: (ctx) => ProfileProjectsPage(cubit: usersCubit),
      ),
    );
    if (!mounted) return;
    setState(() {});
  }

  void _openPublicPage() {
    final UserModel? user = _user;
    if (user == null) return;
    Navigator.of(context).push(
      MaterialPageRoute(builder: (ctx) => EachWorkerPage(worker: user)),
    );
  }

  Future<void> _openAskService() async {
    final UserModel? user = _user;
    if (user == null || isGuestUser) {
      _requireSignIn();
      return;
    }

    await showAskServiceSheet(context, cubit: usersCubit, user: user);
  }

  Future<void> _openAddGood() async {
    final UserModel? user = _user;
    if (user == null || isGuestUser) {
      _requireSignIn();
      return;
    }

    final bool added = await showAddGoodSheet(
      context,
      cubit: usersCubit,
      user: user,
    );
    if (!mounted || !added) return;

    // The commission pledge is part of publishing something for sale.
    await maybeShowCommissionPledge(context, user: user, force: true);
  }

  Future<void> _contactSupport() async {
    await openExternalUri(
      context,
      whatsAppUri(
        phone: Moderators.phones.first,
        message: 'مرحبا، أحتاج مساعدة بخصوص تطبيق مقاولون',
      ),
      failureMessage: 'تعذر فتح الواتساب على هذا الجهاز',
    );
  }

  void _requireSignIn() {
    showAlertToast('سجل الدخول لاستخدام حسابك', context);
  }

  Future<void> _signOut() async {
    setState(() => isSigningOut = true);

    // Retire this device's push token before the identity behind it is gone.
    // Without it the next person to sign in on this phone keeps receiving the
    // previous user's notifications — a privacy leak, not a stale badge.
    await PushService.instance.unbind();

    final SharedPreferences pref = await SharedPreferences.getInstance();
    await pref.remove('phone');

    // Clearing the stored phone is not enough. The route table reads the
    // in-memory `userPhone`, which is only ever assigned by `setUserPhone()`
    // inside `main()` — and `Phoenix.rebirth` rebuilds the widget tree without
    // re-running `main()`. Leaving these set meant the rebirth landed straight
    // back on HomePage, so signing out looked like it did nothing at all.
    userPhone = null;
    isGuestUser = false;

    if (!mounted) return;
    Phoenix.rebirth(context);
  }

  Future<void> _deleteAccount() async {
    final UserModel? user = _user;
    if (user == null) return;

    final bool confirmed = await showConfirmDialog(
      context,
      title: 'حذف الحساب',
      message:
          'هل أنت متأكد من حذف حسابك نهائيا ؟ سيتم حذف بياناتك وخدماتك ومشاريعك ولا يمكن التراجع عن هذه الخطوة.',
      confirmText: 'حذف الحساب',
    );
    if (!confirmed || !mounted) return;

    setState(() => isDeletingAccount = true);

    // Before the account document goes: `deleteUser` removes the user's
    // subcollections, so retiring the token first keeps this device from being
    // left registered against an account that no longer exists.
    await PushService.instance.unbind();

    try {
      await UsersFirestore().deleteUser(user.phone);
    } catch (e) {
      if (!mounted) return;
      setState(() => isDeletingAccount = false);
      showAlertToast('تعذر حذف الحساب, برجاء المحاولة مرة أخرى', context);
      return;
    }

    final SharedPreferences pref = await SharedPreferences.getInstance();
    await pref.remove('phone');

    // Same as sign-out: the in-memory globals outlive `Phoenix.rebirth`, so
    // without this a user who just deleted their account was returned to a
    // home page backed by a document that no longer exists.
    userPhone = null;
    isGuestUser = false;

    if (!mounted) return;
    Phoenix.rebirth(context);
  }
}
