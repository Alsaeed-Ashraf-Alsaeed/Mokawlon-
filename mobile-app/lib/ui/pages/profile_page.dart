// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:real_state/logic/session/sign_out_device.dart';
import 'package:real_state/logic/session/session_teardown.dart';
import 'package:real_state/data/api/api_config.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/build_cost.dart';
import 'package:real_state/data/sbc_seal.dart';
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/web_services/users_firestore/session.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/logic/session/account_deletion.dart';
import 'package:real_state/ui/pages/delete_account_code_page.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:real_state/main.dart';
import 'package:real_state/shared.dart';
import 'package:real_state/styles/app_theme.dart';
import 'package:real_state/ui/widgets/place_picker.dart';
import 'package:real_state/ui/widgets/home/animations.dart';
import 'package:real_state/logic/push/push_service.dart';
import 'package:real_state/ui/pages/blocked_accounts_page.dart';
import 'package:real_state/ui/pages/complaints_page.dart';
import 'package:real_state/ui/pages/cost_estimator_page.dart';
import 'package:real_state/ui/pages/bid_defaults_page.dart';
import 'package:real_state/logic/ideas/ideabooks_store.dart';
import 'package:real_state/ui/pages/ideabooks_page.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/ui/pages/listing_form_page.dart';
import 'package:real_state/ui/pages/my_listings_page.dart';
import 'package:real_state/ui/pages/my_offers_page.dart';
import 'package:real_state/ui/pages/my_properties_page.dart';
import 'package:real_state/ui/pages/my_sponsored_ads_page.dart';
import 'package:real_state/ui/pages/notification_settings_page.dart';
import 'package:real_state/logic/favourites/saved_contractors.dart';
import 'package:real_state/ui/pages/saved_contractors_page.dart';
import 'package:real_state/ui/pages/saved_requests_page.dart';
import 'package:real_state/ui/pages/privacy_policy_page.dart';
import 'package:real_state/ui/pages/terms_page.dart';
import 'package:real_state/ui/widgets/support_sheet.dart';
import 'package:real_state/ui/pages/verification_page.dart';
import 'package:real_state/ui/widgets/request/verified_badge.dart';
import 'package:real_state/ui/pages/each_worker_page.dart';
import 'package:real_state/ui/widgets/home/commission_panel.dart';
import 'package:real_state/ui/widgets/notifications/notifications_bell.dart';
import 'package:real_state/ui/widgets/home/home_dialogs.dart';
import 'package:real_state/ui/widgets/profile/profile_shell.dart';
import 'package:real_state/data/models/profile_completeness.dart';
import 'package:real_state/ui/widgets/profile/completeness_card.dart';
import 'package:real_state/ui/widgets/profile/profile_sheets.dart';
import 'package:real_state/ui/widgets/profile/profile_sub_pages.dart';
import 'package:real_state/data/nafath/nafath_gate.dart';
import 'package:real_state/ui/widgets/nafath/nafath_notice.dart';
import 'package:shared_preferences/shared_preferences.dart';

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
              // Groups arrive in sequence. The header is excluded: it carries
              // the avatar and the name, and sliding it as well makes the whole
              // tab look like it is settling twice.
              children: <Widget>[
                // The inbox. It used to hang off the home feed's header, which
                // has been removed — and the bell is the only route to
                // notifications anywhere in the app, so it moved here rather
                // than being dropped. Guests have no inbox to reach.
                if (_isSignedIn)
                  Padding(
                    padding: EdgeInsets.only(right: 16.w, bottom: 4.h),
                    child: Align(
                      alignment: Alignment.centerLeft,
                      child: NotificationsBell(iconSize: 22.r),
                    ),
                  ),
                ProfileHeaderCard(
                  user: user,
                  isGuest: isGuestUser,
                  uploadingAvatar: uploadingAvatar,
                  onChangeAvatar: _updateProfileImage,
                  onEditName: _openEditName,
                ),
                SizedBox(height: 18.h),
                ...<Widget>[
                  if (isGuestUser)
                    ProfileGuestCard(onSignIn: _signOut)
                  else if (user == null)
                    // Signed in, but the profile document has not arrived —
                    // still in flight on a cold start, or failed on a flaky
                    // connection. NOT the guest card: its button runs
                    // [_signOut], and a failed read misdiagnosed as "guest"
                    // used to hand a real account a button that genuinely
                    // logged it out — token unbound, session ended, stored
                    // phone erased — over a network blip.
                    _ProfileLoadingCard(onRetry: _retryProfileLoad)
                  else ...<Widget>[
                    // Above everything else on a contractor's own profile:
                    // the gaps it names are the ones stopping work reaching
                    // them. Renders nothing for a customer — none of these
                    // fields do anything for them.
                    // Above the completeness card: a badge is worth more to a
                    // contractor than any single profile field.
                    // النفاذ الوطني الموحد, above our own badge because it is
                    // the state's rather than ours: المادة الثامنة/٢ asks for
                    // it by name before a property advertisement may be
                    // published. Draws nothing once the account holds it.
                    NafathBannerLoader(verified: user.nafathVerified),
                    VerificationStatusCard(
                      user: user,
                      onSubmit: _openVerification,
                    ),
                    ProfileCompletenessCard(
                      user: user,
                      onFix: _fixProfileGap,
                    ),
                    _buildProfileGroup(user),
                    if (_isContractor) _buildWorkGroup(user),
                    _buildActivityGroup(),
                  ],
                  if (_isContractor) const CommissionPanel(),
                  _buildAccountGroup(),
                ].asMap().entries.map(
                      (MapEntry<int, Widget> e) => EntranceAnimation(
                        index: e.key,
                        horizontal: false,
                        child: e.value,
                      ),
                    ),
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
          onTap: _openEditCity,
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
    final UserModel? user = _user;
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
        // Signed-in only, because a guest has no account to publish under —
        // and unlike the shortlist below, an ad is a server document rather
        // than something a device can hold until somebody signs up.
        if (!isGuestUser)
          ProfileTile(
            title: 'إعلاناتي',
            value: 'الإعلانات الممولة التي نشرتها',
            icon: Icons.campaign_outlined,
            onTap: _openMySponsoredAds,
          ),
        if (!isGuestUser)
          ProfileTile(
            title: 'عقاراتي',
            value: 'إعلاناتك العقارية وحالة مراجعتها',
            icon: Icons.home_work_outlined,
            onTap: _openMyProperties,
          ),
        if (!isGuestUser)
          ProfileTile(
            title: 'إعدادات الإشعارات',
            value: 'اختر ما يصلك من تنبيهات',
            icon: Icons.notifications_none,
            onTap: () => Navigator.of(context).push(
              MaterialPageRoute<void>(
                builder: (_) => const NotificationSettingsPage(),
              ),
            ),
          ),
        // Open to everyone, including guests: the shortlist is device-local,
        // and a guest browsing the directory is the person most likely to want
        // to keep a name before deciding to sign up.
        ProfileTile(
          title: 'المفضلة',
          value: 'المقاولون الذين حفظتهم',
          icon: Icons.favorite_border,
          onTap: _openSaved,
        ),
        // The contractor's bookmarked jobs. Contractors always see it — it is
        // their side of the saved-items family — and anyone else only once
        // they have actually saved something, so a customer's profile is not
        // lengthened by a row about a feed they do not browse.
        AnimatedBuilder(
          animation: SavedRequests.instance,
          builder: (BuildContext context, Widget? child) {
            if (_isCustomer && SavedRequests.instance.isEmpty) {
              return const SizedBox.shrink();
            }
            return ProfileTile(
              title: 'الطلبات المحفوظة',
              value: SavedRequests.instance.isEmpty
                  ? 'احفظ المشاريع لتقدّم عروضك لاحقًا'
                  : '${SavedRequests.instance.count} مشروع محفوظ',
              icon: Icons.bookmark_border,
              onTap: _openSavedRequests,
            );
          },
        ),
        // The books themselves are device-local and a guest can build them —
        // collecting pictures is what somebody does *before* they are ready to
        // sign up. This row is not their way in, though: the whole "نشاطي"
        // group sits behind `_isSignedIn` in `build`, which is a decision that
        // predates this feature. A guest reaches the same shelf from the badged
        // icon in معرض الأفكار's app bar, and the services tab's banner leads
        // there in one tap.
        AnimatedBuilder(
          animation: Ideabooks.instance,
          builder: (BuildContext context, Widget? child) => ProfileTile(
            title: 'دفاتر أفكاري',
            value: Ideabooks.instance.isEmpty
                ? 'احفظ صور الأعمال التي تعجبك'
                : '${Ideabooks.instance.bookCount} دفتر · '
                    '${Ideabooks.instance.photoCount} صورة',
            icon: Icons.collections_bookmark_outlined,
            onTap: _openIdeabooks,
          ),
        ),
        if (!_isCustomer && !isGuestUser)
          ProfileTile(
            title: 'عرضي الافتراضي',
            value: 'وفّر وقتك عند التقديم على المشاريع',
            icon: Icons.bolt_outlined,
            onTap: () => Navigator.of(context).push(
              MaterialPageRoute<void>(
                builder: (_) => const BidDefaultsPage(),
              ),
            ),
          ),
        // A contractor whose yard is full still sat at the top of the
        // directory and still had to turn people away one call at a time.
        if (!_isCustomer && !isGuestUser && user != null)
          ProfileTile(
            title: 'متاح لاستقبال أعمال',
            value: user.isAvailable
                ? 'يظهر ملفك للعملاء كمتاح للعمل'
                : 'سيظهر للعملاء أنك غير متاح حاليًا',
            icon: user.isAvailable
                ? Icons.event_available_outlined
                : Icons.event_busy_outlined,
            showChevron: false,
            busy: _savingAvailability,
            trailing: Switch(
              value: user.isAvailable,
              activeThumbColor: AppTheme.accent,
              onChanged: _savingAvailability
                  ? null
                  : (bool next) => _setAvailability(next),
            ),
          ),
        // The contractor's half of "طلباتي": every offer they have filed, what
        // they quoted on each, and what the accepted ones add up to. Lives here
        // rather than as a sixth bottom-nav tab — five is already the limit of
        // what fits.
        if (!_isCustomer && !isGuestUser)
          ProfileTile(
            title: 'عروضي',
            value: 'كل العروض التي قدمتها ونتائجها',
            icon: Icons.local_offer_outlined,
            onTap: _openMyOffers,
          ),
        // حاسبة تكلفة البناء was built, then orphaned: the home-feed banner
        // that opened it was removed and nothing replaced it, so a finished
        // screen with a researched rate table became unreachable code. It lives
        // here rather than back on the feed — that removal was deliberate — and
        // beside "اطلب خدمة", which is where its answer leads.
        ProfileTile(
          title: 'حاسبة تكلفة البناء',
          value: 'اعرف التكلفة التقريبية قبل أن تطلب',
          icon: Icons.calculate_outlined,
          onTap: _openCostEstimator,
        ),
        if (!isGuestUser)
          ProfileTile(
            // «عروضي في السوق», not «عروضي». There is already a tile called
            // «عروضي» four rows above — the quotes this account has put on
            // other people's projects — and the two sat adjacent in the same
            // list meaning entirely different things. The site's page has
            // carried the longer name all along; the app's tile did not.
            title: 'عروضي في السوق',
            value: 'أدر عروضك في السوق وتابع مراجعتها',
            icon: Icons.inventory_2_outlined,
            onTap: _openMyListings,
          ),
        ProfileTile(
          title: 'أضف عرضاً للسوق',
          value: 'مواد بناء، معدات، عدد أو قطع غيار — بيعاً أو تأجيراً',
          icon: Icons.sell,
          onTap: _openAddListing,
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
        // Guideline 5.1.1(i) wants the terms and privacy policy reachable from
        // inside the app, not only on the sign-up screen where they are
        // accepted. A guest who never signed up, and a user who agreed months
        // ago, both need a way back to what they are bound by.
        // The complaints register, above the two legal documents rather than
        // below them. REGA refused this platform's FAL licence for having no
        // complaints channel at all; one that exists but sits under the terms,
        // where nobody looks, is the same finding with extra steps. Reachable
        // by guests for the reason stated on ComplaintsPage.
        ProfileTile(
          title: 'الشكاوى',
          value: 'تقديم شكوى ومتابعتها برقم القيد',
          icon: Icons.gavel_outlined,
          onTap: _openComplaints,
        ),
        ProfileTile(
          title: 'سياسة الخصوصية',
          value: 'ما نجمعه ولماذا وكيف تحذفه',
          icon: Icons.privacy_tip_outlined,
          onTap: _openPrivacyPolicy,
        ),
        ProfileTile(
          title: 'الشروط والأحكام',
          value: 'اتفاقية استخدام منصة مقاولون',
          icon: Icons.description_outlined,
          onTap: _openTerms,
        ),
        // The Saudi Business Center's seal, which the owner must show (13 October 2026): on the site a
        // frame fixed to every page, here a row to the same page of the centre's (`data/sbc_seal.dart`).
        ProfileTile(
          title: 'متجر موثّق',
          value: 'موثّق لدى المركز السعودي للتنافسية والأعمال',
          icon: Icons.verified_outlined,
          onTap: _openSbcSeal,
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

  /// Guests included, and deliberately so: someone harmed by a listing here
  /// may have no account, and a complaints channel behind a sign-up wall is a
  /// complaints channel with a filter on it. The phone is passed when there is
  /// one so the form and the lookup arrive prefilled.
  void _openComplaints() {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => ComplaintsPage(phone: widget.phone),
      ),
    );
  }

  /// Guests included: a guest's browsing is already covered by the policy, and
  /// they have analytics and a push token on file like anyone else.
  void _openPrivacyPolicy() {
    Navigator.of(context).push(
      MaterialPageRoute<void>(builder: (_) => const PrivacyPolicyPage()),
    );
  }

  /// Guests included: the seal is for anyone deciding whether to trust the
  /// platform, and it opens in the browser, where the centre's page lives.
  Future<void> _openSbcSeal() async {
    await openExternalUri(
      context,
      sbcSealPageUri(),
      failureMessage: 'تعذر فتح صفحة التوثيق',
    );
  }

  /// Reachable for guests too, for the same reason as the block list: a guest
  /// is bound by the agreement from the moment they browse.
  void _openTerms() {
    Navigator.of(context).push(
      MaterialPageRoute<void>(builder: (_) => const TermsPage()),
    );
  }

  /// إعلاناتي.
  ///
  /// Needs the loaded account, not just the phone: the composer reached from
  /// that screen copies the author's name and photo onto every ad it publishes,
  /// and an ad written before the profile arrived would carry neither.
  void _openMySponsoredAds() {
    final UserModel? user = _user;
    if (user == null) {
      showAlertToast('جارٍ تحميل بياناتك، حاول بعد لحظة', context);
      return;
    }
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => BlocProvider<UsersCubit>.value(
          value: usersCubit,
          child: MySponsoredAdsPage(user: user),
        ),
      ),
    );
  }

  /// عقاراتي — same contract as إعلاناتي: needs the loaded account, because
  /// the composer snapshots the author's name and photo onto every listing.
  void _openMyProperties() {
    final UserModel? user = _user;
    if (user == null) {
      showAlertToast('جارٍ تحميل بياناتك، حاول بعد لحظة', context);
      return;
    }
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => BlocProvider<UsersCubit>.value(
          value: usersCubit,
          child: MyPropertiesPage(user: user),
        ),
      ),
    );
  }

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

  /// Lets the account move city.
  ///
  /// The tile used to be display-only, so a city picked once at registration
  /// was permanent — and an account left with an empty or free-text-era
  /// `location` had no in-app way back into the city filters at all.
  Future<void> _openEditCity() async {
    final UserModel? user = _user;
    if (user == null || isGuestUser) {
      _requireSignIn();
      return;
    }

    final String current = user.location.trim();
    // المنطقة ← المدينة, and no `includeAll`: 'الكل' clears a filter, it is
    // not somewhere to live. No حي rung either — an account stores a city.
    final PlaceSelection? picked = await showPlacePicker(
      context,
      selected: current.isEmpty ? null : PlaceSelection(city: current),
      districts: false,
    );
    if (!mounted || picked == null || picked.city == current) return;

    await usersCubit.updateLocationFromCubit(
      location: picked.city,
      phone: widget.phone,
      context: context,
    );
    if (!mounted) return;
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

  Future<void> _openAskService({
    String? details,
    num budgetMin = 0,
    num budgetMax = 0,
  }) async {
    final UserModel? user = _user;
    if (user == null || isGuestUser) {
      _requireSignIn();
      return;
    }

    await showAskServiceSheet(
      context,
      cubit: usersCubit,
      user: user,
      initialDetails: details,
      initialBudgetMin: budgetMin,
      initialBudgetMax: budgetMax,
    );
  }

  /// True while the availability write is in flight, so the switch cannot be
  /// double-tapped into a state the server never saw.
  bool _savingAvailability = false;

  Future<void> _setAvailability(bool next) async {
    setState(() => _savingAvailability = true);
    final bool ok = await usersCubit.setAvailabilityFromCubit(next);
    if (!mounted) return;
    setState(() => _savingAvailability = false);
    if (!ok) {
      showAlertToast('تعذر تحديث حالتك، حاول مرة أخرى', context);
    }
  }

  /// Sends the contractor straight to whichever sheet closes [gap].
  ///
  /// Matched on the gap's own label rather than an index, so reordering the
  /// weights in `ProfileCompleteness` cannot silently point the button at the
  /// wrong sheet.
  void _fixProfileGap(ProfileGap gap) {
    switch (gap.label) {
      case 'أضف تخصصاتك':
        _openServices();
        return;
      case 'حدد سعر ساعة العمل':
        _openHourlyRate();
        return;
      case 'اكتب نبذة عنك':
        _openAboutMe();
        return;
      case 'أضف صورة لملفك':
        _updateProfileImage();
        return;
      case 'أضف أعمالًا سابقة':
        _openProjects();
        return;
    }
  }

  Future<void> _openVerification() async {
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => BlocProvider<UsersCubit>.value(
          value: usersCubit,
          child: VerificationPage(photoRequired: usersCubit.verificationNeedsPhoto),
        ),
      ),
    );
    if (!mounted) return;
    setState(() {});
  }

  Future<void> _openIdeabooks() async {
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => BlocProvider<UsersCubit>.value(
          value: usersCubit,
          child: const IdeabooksPage(),
        ),
      ),
    );
  }

  Future<void> _openSaved() async {
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => BlocProvider<UsersCubit>.value(
          value: usersCubit,
          child: const SavedContractorsPage(),
        ),
      ),
    );
  }

  Future<void> _openSavedRequests() async {
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => BlocProvider<UsersCubit>.value(
          value: usersCubit,
          child: const SavedRequestsPage(),
        ),
      ),
    );
  }

  Future<void> _openMyOffers() async {
    if (isGuestUser) {
      _requireSignIn();
      return;
    }
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => BlocProvider<UsersCubit>.value(
          value: usersCubit,
          child: const MyOffersPage(),
        ),
      ),
    );
  }

  /// Opens the estimator, and turns its answer into a request.
  ///
  /// The estimator is free to run — pure arithmetic on the device, no Firestore
  /// and no Storage — so it stays open to guests and contractors too. Only the
  /// hand-off into a request needs an account, and `_openAskService` is what
  /// asks for one.
  Future<void> _openCostEstimator() async {
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (BuildContext ctx) => CostEstimatorPage(
          onRequestQuote: (BuildCostEstimate estimate, BuildStage stage) {
            // Leaves the estimator first, so returning from the request sheet
            // lands back on the profile rather than on a calculator the
            // customer has finished with.
            Navigator.of(ctx).pop();
            _openAskService(
              details: 'مشروع ${stage.labelAr} بمساحة '
                  '${estimate.totalArea.round()} م². '
                  'التكلفة التقديرية من حاسبة مقاولون: '
                  '${BuildCostCalculator.formatSar(estimate.low)} '
                  'إلى ${BuildCostCalculator.formatSar(estimate.high)} ريال.',
              budgetMin: estimate.low.round(),
              budgetMax: estimate.high.round(),
            );
          },
        ),
      ),
    );
  }

  /// «عروضي» — every status, including the refused ones with their reason.
  void _openMyListings() {
    final UserModel? user = _user;
    if (user == null || isGuestUser) {
      _requireSignIn();
      return;
    }
    final ListingsCubit listings = context.read<ListingsCubit>();
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => MultiBlocProvider(
          providers: <BlocProvider<dynamic>>[
            BlocProvider<ListingsCubit>.value(value: listings),
            BlocProvider<UsersCubit>.value(value: usersCubit),
          ],
          child: MyListingsPage(user: user),
        ),
      ),
    );
  }

  /// The publish stepper.
  ///
  /// A pushed route, not a bottom sheet. The sheet it replaces asked three
  /// questions and hardcoded the description; this asks the catalogue's, and a
  /// five-step form does not belong in something a stray swipe dismisses.
  Future<void> _openAddListing() async {
    final UserModel? user = _user;
    if (user == null || isGuestUser) {
      _requireSignIn();
      return;
    }
    final ListingsCubit listings = context.read<ListingsCubit>();
    await Navigator.of(context).push<bool>(
      MaterialPageRoute<bool>(
        builder: (_) => MultiBlocProvider(
          providers: <BlocProvider<dynamic>>[
            BlocProvider<ListingsCubit>.value(value: listings),
            BlocProvider<UsersCubit>.value(value: usersCubit),
          ],
          child: ListingFormPage(user: user),
        ),
      ),
    );
  }

  /// Opens the contact sheet rather than WhatsApp directly.
  ///
  /// Launching WhatsApp straight from here made it the app's only support
  /// path, so a device without WhatsApp had no way to reach anyone at all.
  /// The sheet publishes the numbers as text — readable, copyable, dialable —
  /// with WhatsApp as one option among them.
  Future<void> _contactSupport() async {
    await showSupportSheet(context);
  }

  void _requireSignIn() {
    showAlertToast('سجل الدخول لاستخدام حسابك', context);
  }

  /// Re-issues the profile read that failed on launch.
  ///
  /// The home page's `loadCurrentUserData` runs once with no retry, so
  /// without this a failed cold-start read left the account unloaded for the
  /// whole session. The cubit still holds the phone (it is set before the
  /// fetch), so the retry needs no plumbing from the route.
  Future<void> _retryProfileLoad() async {
    final String phone = usersCubit.phone;
    if (phone.isEmpty) return;
    try {
      await usersCubit.getCurrentUserData(phone);
    } catch (_) {
      if (!mounted) return;
      showAlertToast('تعذر تحميل حسابك، تحقق من الإنترنت', context);
      return;
    }
    if (mounted) setState(() {});
  }

  Future<void> _signOut() async {
    setState(() => isSigningOut = true);

    if (ApiConfig.enabled) {
      // The API build (55c): A5 revokes the session and forgets the Postgres
      // copy of the push token in ONE transaction; the keystore is cleared
      // whatever the server said. An install upgraded from the Firestore build
      // also carries that build's state — its Firebase session and a copy of
      // the token filed under the old phone, which the live sender reads — so
      // the session is ended and the token killed at FCM as well (c8, 55c-1).
      // The stored phone goes with the tokens. The order is `apiSignOut`'s
      // contract, held by its test; the wiring is `signOutThisDevice`.
      //
      // One teardown at a time (58b): a session the API ends while this runs
      // — A5 answered 401 for one already ended elsewhere — joins this one
      // rather than starting a second restart with the wrong sentence.
      await tearDownSession(() async {
        await signOutThisDevice(askTheApi: true);
        await resetToGuest();
      });
      return;
    } else {
      // Retire this device's push token before the identity behind it is gone.
      // Without it the next person to sign in on this phone keeps receiving the
      // previous user's notifications — a privacy leak, not a stale badge.
      await PushService.instance.unbind();

      // End the Firebase session too. Clearing the stored phone only hides the
      // account from this app's own routing; the session outlives it, refreshes
      // itself, and would leave the next person on this device holding a valid
      // `request.auth.uid` for the account that just signed out.
      await Session.signOut();

      final SharedPreferences pref = await SharedPreferences.getInstance();
      await pref.remove('phone');
    }

    // The Firestore build's local half. The API build's is `resetToGuest` in
    // main.dart — the same four steps; keep the two in step until this build
    // is retired (58b).
    //
    // The النفاذ gate is cached for the run. The next account may be told
    // something different, and a gate held across accounts is a fact about
    // nobody. The «لا تظهر» dismissal is keyed by phone and deliberately
    // survives — it is that person's choice, on this device.
    NafathConfig.forget();

    // Clearing the stored phone is not enough. The route table reads the
    // in-memory `userPhone`, which is only ever assigned by `setUserPhone()`
    // inside `main()` — and `Phoenix.rebirth` rebuilds the widget tree without
    // re-running `main()`. Leaving these set meant the rebirth landed straight
    // back on HomePage, so signing out looked like it did nothing at all.
    userPhone = null;
    isGuestUser = false;

    // Back to this device's guest lists. The stores are keyed per account, so
    // the next person to sign in here starts from their own — not from this
    // account's blocks, shortlists and books.
    await loadDeviceStores(owner: '');

    if (!mounted) return;
    restartApp(context);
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

    final FunctionsAccountDeletion functions;
    switch (AccountDeletion.choose()) {
      case final ApiAccountDeletion api:
        await _deleteWithCode(api);
        return;
      case final FunctionsAccountDeletion f:
        functions = f;
    }

    setState(() => isDeletingAccount = true);

    // Before the account goes: retiring the token first keeps this device from
    // being left registered against an account that no longer exists.
    await PushService.instance.unbind();

    try {
      // The server-side purge, not the old client walk. Only the Admin SDK can
      // reach everything an account leaves behind — the reviews rules refuse
      // every client delete, `hires` was never client-deletable, and the
      // reviews this user wrote live on other people's profiles. It also
      // retires the Auth record, so a live session cannot resurrect the
      // account after it is gone.
      await functions.delete();
    } catch (e) {
      if (!mounted) return;
      setState(() => isDeletingAccount = false);
      showAlertToast('تعذر حذف الحساب, برجاء المحاولة مرة أخرى', context);
      return;
    }

    // Same reasoning as sign-out: a session that outlives the account document
    // it names is worse than no session at all.
    await Session.signOut();

    final SharedPreferences pref = await SharedPreferences.getInstance();
    await pref.remove('phone');

    // Same as sign-out: the in-memory globals outlive `Phoenix.rebirth`, so
    // without this a user who just deleted their account was returned to a
    // home page backed by a document that no longer exists.
    userPhone = null;
    isGuestUser = false;
    await loadDeviceStores(owner: '');

    if (!mounted) return;
    restartApp(context);
  }

  /// The API build's deletion (BG, B6): a code to the account's own login
  /// number, the code page, and — the account deleted, and every sign-in of it
  /// ended inside the delete — this device's sign-out WITHOUT asking the API,
  /// which would only refuse a session that is already over.
  Future<void> _deleteWithCode(ApiAccountDeletion deletion) async {
    setState(() => isDeletingAccount = true);
    try {
      await deletion.requestCode();
    } catch (e) {
      if (!mounted) return;
      setState(() => isDeletingAccount = false);
      showAlertToast(e is ApiException ? apiMessage(e) : kApiGenericMessage, context);
      return;
    }
    if (!mounted) return;
    final bool? deleted = await Navigator.of(context).push<bool>(
      MaterialPageRoute<bool>(builder: (_) => DeleteAccountCodePage(deletion: deletion)),
    );
    if (deleted == true) {
      // Whether or not this page is still mounted: the account is gone either
      // way, and the teardown needs no context of the page's.
      await tearDownSession(() async {
        await signOutThisDevice(askTheApi: false);
        await resetToGuest();
      });
      return;
    }
    if (!mounted) return;
    setState(() => isDeletingAccount = false);
  }
}

/// Shown on حسابي while a signed-in account's profile document is missing —
/// in flight, or failed. Offers a retry instead of the guest card's
/// sign-in-shaped sign-out button.
class _ProfileLoadingCard extends StatelessWidget {
  const _ProfileLoadingCard({required this.onRetry});

  final Future<void> Function() onRetry;

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: EdgeInsets.symmetric(horizontal: 16.w),
      padding: EdgeInsets.all(18.r),
      decoration: BoxDecoration(
        color: AppTheme.tint,
        borderRadius: BorderRadius.circular(14.r),
      ),
      child: Column(
        children: <Widget>[
          Text(
            'جاري تحميل حسابك…',
            textAlign: TextAlign.center,
            style: TextStyle(
              fontSize: 14.r,
              fontWeight: FontWeight.bold,
              color: AppTheme.textPrimary,
            ),
          ),
          SizedBox(height: 6.h),
          Text(
            'إذا طال الانتظار تحقق من اتصالك بالإنترنت ثم أعد المحاولة.',
            textAlign: TextAlign.center,
            style: TextStyle(
              fontSize: 12.r,
              height: 1.6,
              color: AppTheme.textSecondary,
            ),
          ),
          SizedBox(height: 12.h),
          TextButton.icon(
            onPressed: () => onRetry(),
            icon: Icon(Icons.refresh, size: 18.r, color: AppTheme.accent),
            label: Text(
              'إعادة المحاولة',
              style: TextStyle(fontSize: 13.r, color: AppTheme.accent),
            ),
          ),
        ],
      ),
    );
  }
}
