// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';
import 'package:real_state/logic/session/sign_out_device.dart';
import 'package:real_state/logic/session/session_teardown.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/data/arabic_count.dart';
import 'package:real_state/ui/widgets/sbc_seal_strip.dart' show openSbcVerification;
import 'package:real_state/data/models/company_model.dart';
import 'package:real_state/data/api/api_client.dart';
import 'package:real_state/data/api/api_messages.dart';
import 'package:real_state/logic/session/account_deletion.dart';
import 'package:real_state/logic/session/data_copy.dart';
import 'package:real_state/logic/session/phone_change.dart';
import 'package:real_state/ui/pages/delete_account_code_page.dart';
import 'package:real_state/ui/pages/home_page.dart';
import 'package:real_state/ui/pages/phone_change_page.dart';
import 'package:real_state/logic/users_cubit/projects_board.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/logic/users_cubit/users_states.dart';
import 'package:real_state/main.dart';
import 'package:real_state/shared.dart';
import 'package:real_state/styles/app_theme.dart';
import 'package:real_state/ui/widgets/place_picker.dart';
import 'package:real_state/ui/widgets/home/animations.dart';
import 'package:real_state/ui/pages/blocked_accounts_page.dart';
import 'package:real_state/ui/pages/complaints_page.dart';
import 'package:real_state/ui/pages/bid_defaults_page.dart';
import 'package:real_state/logic/ideas/ideabooks_store.dart';
import 'package:real_state/ui/pages/ideabooks_page.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/ui/pages/my_listings_page.dart';
import 'package:real_state/ui/pages/my_offers_page.dart';
import 'package:real_state/ui/pages/my_properties_page.dart';
import 'package:real_state/ui/pages/my_projects_page.dart';
import 'package:real_state/ui/pages/my_sponsored_ads_page.dart';
import 'package:real_state/ui/pages/notification_settings_page.dart';
import 'package:real_state/logic/favourites/saved_contractors.dart';
import 'package:real_state/ui/pages/saved_page.dart';
import 'package:real_state/ui/pages/saved_requests_page.dart';
import 'package:real_state/ui/pages/about_platform_page.dart';
import 'package:real_state/ui/pages/district_data_sources_page.dart';
import 'package:real_state/ui/pages/privacy_policy_page.dart';
import 'package:real_state/ui/pages/terms_page.dart';
import 'package:real_state/ui/widgets/require_sign_in.dart' show kSignInToUseAccount;
import 'package:real_state/ui/widgets/support_sheet.dart';
import 'package:real_state/ui/pages/verification_page.dart';
import 'package:real_state/ui/widgets/request/verified_badge.dart';
import 'package:real_state/ui/pages/each_worker_page.dart';
import 'package:real_state/ui/pages/sponsored_ad_form_page.dart';
import 'package:real_state/ui/widgets/notifications/notifications_bell.dart';
import 'package:real_state/ui/widgets/home/home_dialogs.dart';
import 'package:real_state/ui/pages/ratings_page.dart';
import 'package:real_state/ui/widgets/profile/profile_rating_card.dart';
import 'package:real_state/ui/widgets/profile/profile_shell.dart';
import 'package:real_state/ui/widgets/reads_again_when_shown.dart';
import 'package:real_state/data/models/profile_completeness.dart';
import 'package:real_state/ui/widgets/profile/completeness_card.dart';
import 'package:real_state/ui/widgets/profile/profile_sheets.dart';
import 'package:real_state/ui/widgets/profile/profile_sub_pages.dart';
import 'package:real_state/ui/widgets/nafath/nafath_notice.dart';

/// "حسابي" - the real profile screen.
///
/// Everything that used to be a hand-rolled accordion on this scroll (edit
/// name, services, hourly rate, about me, past projects, request a service,
/// add a good) now lives in a bottom sheet or a pushed sub-page. What is left
/// here is what a profile should be: who you are, then a short, grouped index
/// of what you can do - with the destructive actions last and in red.
///
/// The owner, 10 Nov 2026: "in the profile changing anything should be under a section and on the top are
/// the activities", answered "edits on their own page"; and later the same day, of the header's tap-to-edit
/// on the photo and the name: "this has to be in a profile edit page under a button called my profile". So
/// this scroll is who you are (the header only shows, it edits nothing), the banners that ask for
/// something, then «نشاطي»; then two rows: [kMyProfileTitle] opens the profile's edits (name, photo, about,
/// city, a contractor's services and work) and [kSettingsTitle] the settings with help, legal, signing
/// out and deletion. A guest has nothing to edit and keeps the help and legal rows here.
/// The row on «حسابي» that opens the profile's edits, and that page's title.
const String kMyProfileTitle = 'ملفي الشخصي';

/// The row on «حسابي» that opens the settings, help, legal, signing out and deletion, and that page's title.
const String kSettingsTitle = 'الإعدادات';

/// A contractor's tile, inside «ملفي الشخصي», that opens the portfolio of past work (the page it opens is titled «أعمالي السابقة»,
/// profile_sub_pages.dart).
const String kMyWorkTitle = 'أعمالي ومشاريعي السابقة';

/// The label of the bottom bar's tab that holds this page (home_page.dart draws it from here).
const String kProfileTabTitle = 'حسابي';

/// Where the list of blocked accounts is, as a person walks to it: the tab, the settings row, then the tile inside the settings
/// (`_buildPreferencesGroup`). The block dialog (report_sheet.dart) says it in these words, built from the three labels, so a
/// rename of any of them reaches the sentence. It is NOT on «حسابي» itself (pwR5-A2, item 44). Each arrow has U+00A0 before it and a plain space after
/// it (pwR5-L8): the arrow stays on the line of the label it follows, so a line may end with the arrow, pointing on to the next line, and never begins
/// with one. Not on both sides: that glues a whole hop into one piece, which a box narrower than it (the block confirmation at text x2.0) cuts mid-word.
const String kBlockedListPath = '$kProfileTabTitle\u00A0← $kSettingsTitle\u00A0← $kBlockedAccountsTitle';

/// Where a contractor adds past work: the tab, «ملفي الشخصي», then the tile inside it (`_buildWorkGroup`). Only a contractor has the
/// tile (`_isContractor`), so only a contractor is sent there (idea_gallery_page.dart's empty state, pwR5-A2 L5). Each arrow has U+00A0 on both sides,
/// so a line never begins with one, as in [kBlockedListPath] (pwR5-L8).
const String kMyWorkPath = '$kProfileTabTitle\u00A0← $kMyProfileTitle\u00A0← $kMyWorkTitle';

/// The hint under a contractor's «عروضي», the first row of «حسابي» (the owner, 16 Nov 2026: «here you moniter all the
/// porjects offers and can messgae the user if they accept your offer»).
const String kMyOffersRowHint = 'هنا تتابع كل عروضك على المشاريع، ويمكنك مراسلة العميل إذا قبل عرضك';

/// The row on «حسابي» that hands a person a copy of their own data (legal issue 28-a).
const String kDataCopyTitle = 'نسخة من بياناتي';

class ProfilePage extends StatefulWidget {
  const ProfilePage({
    super.key,
    required this.phone,
    this.requestServiceSignal = 0,
    this.dataCopy,
    this.phoneChange,
    this.startShell,
  });

  final String phone;

  /// «نسخة من بياناتي»'s door; the build's API when null. A seam for a test.
  final DataCopy? dataCopy;

  /// «تغيير رقم الجوال»'s door; the build's API when null. A seam for a test.
  final PhoneChange? phoneChange;

  /// Starts the shell again on a number, as a sign-in does (`otp_page.dart`'s `_goHome`): a fresh [HomePage] on the
  /// navigator, nothing under it. A seam for a test, which records the number instead.
  final void Function(NavigatorState navigator, String phone)? startShell;

  /// Bumped by the shell when the user taps "طلب خدمة" on the home feed: this
  /// page then opens the "request a service" sheet straight away.
  final int requestServiceSignal;

  @override
  State<ProfilePage> createState() => _ProfilePageState();
}

class _ProfilePageState extends State<ProfilePage> with ReadsAgainWhenShown<ProfilePage> {
  late final UsersCubit usersCubit;

  /// «حسابي» shown again (its tab chosen again, a page above it closed) or a push heard while it is on
  /// screen: the account read again, quietly, so a verification decided or a rating given shows without
  /// restarting the app ([UsersCubit.readMeAgain]). The first read stays the shell's, at launch.
  @override
  Future<void> readAgain() => usersCubit.readMeAgain();

  bool uploadingAvatar = false;
  bool isSigningOut = false;
  bool isDeletingAccount = false;
  bool isTakingDataCopy = false;

  /// Bumped on every [setState] here. The pages [_openMyProfile] and [_openSettings] push are their own
  /// routes, which this page's rebuilds do not reach, yet their rows read this state (the avatar's
  /// spinner, the availability switch, signing out, deleting): they listen to this and redraw with it.
  final ValueNotifier<int> _redraws = ValueNotifier<int>(0);

  @override
  void setState(VoidCallback fn) {
    super.setState(fn);
    _redraws.value++;
  }

  @override
  void initState() {
    super.initState();
    usersCubit = BlocProvider.of<UsersCubit>(context);
    if (widget.requestServiceSignal > 0) {
      _handleRequestServiceSignal();
    }
  }

  @override
  void dispose() {
    _redraws.dispose();
    super.dispose();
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
                // Shows who you are. Its one door is the camera on the avatar, the same photo change as the
                // «الصورة الشخصية» row of «ملفي الشخصي» (owner, 12 Nov: "add a icon on the avatar as a short cut");
                // the name is still changed on «ملفي الشخصي» (owner, 10 Nov).
                ProfileHeaderCard(
                  user: user,
                  isGuest: isGuestUser,
                  uploadingAvatar: uploadingAvatar,
                  onChangePhoto: _updateProfileImage,
                ),
                // The ratings of all three kinds, as one card (S-R; owner, 12 Nov): a signed-in account has them whatever its role.
                if (!isGuestUser && user != null) ...<Widget>[
                  SizedBox(height: 10.h),
                  ProfileRatingCard(summary: user.ratings, onOpen: () => _openRatings(user)),
                ],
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
                    _buildActivityGroup(),
                  ],
                  // «أعلن» moved here from the bar.
                  if (_isSignedIn) _buildAdvertiseGroup(),
                  // Every edit, help and legal behind two rows; a guest has no account to edit.
                  if (isGuestUser) _buildAccountGroup() else _buildAccountEntries(),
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

  // ------------------------------------------------------ ملفي الشخصي / الإعدادات

  Widget _buildAccountEntries() {
    return ProfileGroup(
      title: 'الحساب',
      children: [
        // A profile that has not arrived yet has nothing to edit; the settings row still gives it
        // help, legal and sign out.
        if (_isSignedIn)
          ProfileTile(
            title: kMyProfileTitle,
            value: _isContractor
                ? 'الاسم والصورة والنبذة والمدينة وخدماتي وأعمالي'
                : 'الاسم والصورة والمدينة',
            icon: Icons.person_outline,
            onTap: _openMyProfile,
          ),
        ProfileTile(
          title: kSettingsTitle,
          value: 'الإشعارات والدعم والخروج',
          icon: Icons.settings_outlined,
          onTap: _openSettings,
        ),
      ],
    );
  }

  /// «ملفي الشخصي»: the name, the photo, the about, the city, and a contractor's services and work.
  /// The page of every rating the account was given (S-R), seeded with the numbers the card shows.
  void _openRatings(UserModel user) {
    Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => RatingsPage(seed: user.ratings, replierImageUrl: user.imageUrl)));
  }

  void _openMyProfile() {
    _pushAccountPage(kMyProfileTitle, (UserModel? user) => <Widget>[
          if (_isSignedIn && user != null) ...<Widget>[
            _buildProfileGroup(user),
            if (_isContractor) _buildWorkGroup(user),
          ],
        ]);
  }

  /// «الإعدادات»: the settings, then help, legal, signing out and deletion. A profile that has not
  /// arrived yet still gets help, legal and sign out.
  void _openSettings() {
    _pushAccountPage(kSettingsTitle, (UserModel? user) => <Widget>[
          if (_isSignedIn && user != null) _buildPreferencesGroup(user),
          _buildAccountGroup(),
        ]);
  }

  /// A page pushed from «حسابي». It is built from this state, so every row keeps the flow it had on
  /// «حسابي» (the same sheets, dialogs and spinners), and it redraws on [_redraws] and on the profile's
  /// own updates.
  void _pushAccountPage(String title, List<Widget> Function(UserModel? user) rows) {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (BuildContext routeContext) => Scaffold(
          backgroundColor: AppTheme.surface,
          appBar: AppTheme.appBar(routeContext, title),
          body: SafeArea(
            top: false,
            child: BlocBuilder<UsersCubit, UserStates>(
              bloc: usersCubit,
              buildWhen: (previous, current) => current is UserDataStates,
              builder: (BuildContext _, UserStates __) => ValueListenableBuilder<int>(
                valueListenable: _redraws,
                builder: (BuildContext _, int __, Widget? ___) => ListView(
                  padding: EdgeInsetsDirectional.only(top: 12.h, bottom: 32.h),
                  children: rows(_user),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  // ------------------------------------------------------------- الإعدادات

  Widget _buildPreferencesGroup(UserModel user) {
    return ProfileGroup(
      title: 'الإعدادات',
      children: [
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
        if (_isContractor)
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
        if (_isContractor)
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
        ProfileTile(
          title: kBlockedAccountsTitle,
          value: 'إدارة من حظرتهم',
          icon: Icons.block,
          onTap: _openBlockedAccounts,
        ),
      ],
    );
  }

  // ------------------------------------------------------- الملف الشخصي

  Widget _buildProfileGroup(UserModel user) {
    return ProfileGroup(
      title: 'الملف الشخصي',
      children: [
        ProfileTile(
          title: 'الاسم',
          value: user.name.trim().isEmpty ? 'أضف اسمك' : user.name,
          icon: Icons.drive_file_rename_outline,
          onTap: _openEditName,
        ),
        ProfileTile(
          title: 'الصورة الشخصية',
          value: 'اضغط لتغيير صورتك',
          icon: Icons.photo_camera_outlined,
          busy: uploadingAvatar,
          onTap: _updateProfileImage,
        ),
        if (_isContractor)
          ProfileTile(
            title: 'نبذة عني',
            value: user.aboutMe.trim().isEmpty
                ? 'قم بإضافة نبذة عنك لكي تصل إلى أصحاب العمل'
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
      title: 'خدماتي وأعمالي',
      children: [
        ProfileTile(
          title: 'الخدمات التي أقدمها',
          value: user.services.isEmpty
              ? 'لا توجد خدمات'
              : user.services.join(' * '),
          icon: Icons.design_services,
          onTap: _openServices,
        ),
        ProfileTile(
          title: 'سعر ساعة العمل',
          value: user.hourlyRate.trim().isEmpty
              ? 'لم تحدد سعر الساعة'
              : '${user.hourlyRate.trim()} ريال / ساعة',
          icon: Icons.attach_money_rounded,
          onTap: _openHourlyRate,
        ),
        ProfileTile(
          title: kMyWorkTitle,
          // The count once «أعمالي السابقة» has read it; nothing before, rather than a wrong zero
          // (the profile, B1, does not carry the portfolio).
          value: switch (usersCubit.myPortfolio?.length) {
            null => null,
            0 => 'لم تضف أي مشروع بعد',
            final int n => projectsCount(n),
          },
          icon: Icons.construction,
          onTap: _openProjects,
        ),
        ProfileTile(
          title: 'صفحتي كما تظهر لطالب الخدمة',
          icon: Icons.person,
          onTap: _openPublicPage,
        ),
      ],
    );
  }

  // ------------------------------------------------------------------ أعلن

  /// «أعلن», moved off the bottom bar (owner, 10 Nov 2026: "add advert in the bottom [bar] move to the
  /// profile as a section"): the paid-ad form, for every signed-in account, as the bar's button was.
  Widget _buildAdvertiseGroup() {
    return ProfileGroup(
      title: 'أعلن',
      children: [
        ProfileTile(
          title: 'أضف إعلانًا ممولًا',
          value: 'يظهر بين العقارات والمشاريع والمنتجات',
          icon: Icons.campaign_outlined,
          onTap: _openPublishAd,
        ),
      ],
    );
  }

  /// The paid-ad form. Needs the loaded account: the form copies the author's name and photo onto the ad,
  /// and an ad written before the profile arrived would carry neither.
  void _openPublishAd() {
    final UserModel? user = _user;
    if (user == null) {
      showAlertToast('جارٍ تحميل بياناتك، حاول بعد لحظة', context);
      return;
    }
    Navigator.of(context).push(
      MaterialPageRoute<bool>(
        builder: (BuildContext _) => SponsoredAdFormPage(user: user, cubit: usersCubit),
      ),
    );
  }

  // ------------------------------------------------------------------ نشاطي

  /// «نشاطي», in the owner's order (14 Nov 2026, first-hand): a customer's «the ask for a project then ads then the
  /// properties then the goods», a contractor's «the ads then the properties then the goods», then the rest as they
  /// were. The two goods rows, «عروضي في السوق» and «أضف عرضًا للسوق», are one: «the only listtile should be my goods
  /// with a button add more», so the row opens the list of one's goods, whose «إضافة عرض» adds another. And «add a
  /// descriptive hint below each»: every row says under its name what it is for; a row that counts something says the
  /// count after the hint, never instead of it. A contractor's «عروضي» is above all of them (16 Nov, below).
  Widget _buildActivityGroup() {
    return ProfileGroup(
      title: 'نشاطي',
      children: [
        // The contractor's half of "طلباتي": every offer they have filed, what they quoted on each, and what the
        // accepted ones add up to; each opens «عرضي على هذا المشروع», where an accepted offer's «فتح المحادثة» is.
        // Lives here rather than as a sixth bottom-nav tab: five is already the limit of what fits. FIRST of every
        // row on «حسابي», with its hint in the owner's words (16 Nov 2026, first-hand: «my offers in the contractor
        // shoud be on the top of all the listiles , and add a discrition like here you moniter all the porjects
        // offers and can messgae the user if they accept your offer»).
        if (!_isCustomer && !isGuestUser)
          ProfileTile(
            title: 'عروضي',
            value: kMyOffersRowHint,
            icon: Icons.local_offer_outlined,
            onTap: _openMyOffers,
          ),
        if (_isCustomer)
          ProfileTile(
            title: 'اطلب تنفيذ خدمة أو مشروع',
            value: 'اكتب ما تحتاجه، ويرسل لك المقاولون عروض أسعارهم',
            icon: Icons.home_repair_service,
            onTap: _openAskService,
          ),
        // The owner, 16 Nov 2026, first-hand: «for the normal user … add a listile with the projects the user
        // published». The list the bar's «طلباتي» tab showed, a tap away from the row that publishes one, and the
        // customer's only way to it since that tab left the bar (the owner, 16 Nov 2026: «no need for it»).
        if (_isCustomer)
          ProfileTile(
            title: 'مشاريعي',
            value: 'المشاريع التي نشرتها: تابع عروض المقاولين عليها أو أغلقها',
            icon: Icons.assignment_outlined,
            onTap: _openMyProjects,
          ),
        // Signed-in only, because a guest has no account to publish under —
        // and unlike the shortlist below, an ad is a server document rather
        // than something a device can hold until somebody signs up.
        if (!isGuestUser)
          ProfileTile(
            title: 'إعلاناتي',
            value: 'إعلاناتك الممولة: تابع مراجعتها وعدّلها أو أعد نشرها',
            icon: Icons.campaign_outlined,
            onTap: _openMySponsoredAds,
          ),
        if (!isGuestUser)
          ProfileTile(
            title: 'عقاراتي',
            // Legal issue 6 (the owner, 7 Dec 2026): a published property advertisement is not edited, so the row offers no «عدّلها».
            value: 'إعلاناتك العقارية: تابع مراجعتها وحدّث حالة الصفقة',
            icon: Icons.home_work_outlined,
            onTap: _openMyProperties,
          ),
        // The one goods row, for both roles: the list of one's goods, with its «إضافة عرض». «عروضي في السوق», not
        // «عروضي»: that is the contractor's row of the quotes put on other people's projects, at the top.
        ProfileTile(
          title: 'عروضي في السوق',
          value: 'عروضك من مواد البناء والمعدات: تابع مراجعتها وعدّلها، وأضف عرضًا جديدًا',
          icon: Icons.inventory_2_outlined,
          onTap: _openMyListings,
        ),
        // Signed-in only, like the rest of «نشاطي» (this group is drawn for an account alone): the shortlist
        // belongs to an account, and a guest saves nothing (the owner, 24 Nov 2026).
        ProfileTile(
          title: 'المفضلة',
          value: kSavedTileValue,
          icon: Icons.favorite_border,
          onTap: _openSaved,
        ),
        // The contractor's bookmarked jobs: a contractor's row only. A customer is
        // never shown the projects board, so the projects saved from it are not
        // theirs to open either, saved or not (the owner, 12 Nov 2026: «projects
        // listing should not appear to the normal user»; [seesProjectsBoard]).
        AnimatedBuilder(
          animation: SavedRequests.instance,
          builder: (BuildContext context, Widget? child) {
            if (!seesProjectsBoard(guest: isGuestUser, user: _user)) {
              return const SizedBox.shrink();
            }
            return ProfileTile(
              title: 'الطلبات المحفوظة',
              value: _hintAndCount(
                'مشاريع العملاء التي حفظتها لتقدّم عروضك عليها لاحقًا',
                SavedRequests.instance.isEmpty ? null : savedProjectsCount(SavedRequests.instance.count),
              ),
              icon: Icons.bookmark_border,
              onTap: _openSavedRequests,
            );
          },
        ),
        // The shelf belongs to an account: a guest builds no book (the owner, 24 Nov 2026, first-hand: «the user can't
        // save anything unless they are signed in»). This row is drawn for an account alone, as the whole "نشاطي"
        // group is. A guest reaches the same page from the badged icon in معرض الأفكار's app bar, and it asks him to sign in.
        AnimatedBuilder(
          animation: Ideabooks.instance,
          builder: (BuildContext context, Widget? child) => ProfileTile(
            title: 'دفاتر أفكاري',
            value: _hintAndCount(
              'صور أعمال المقاولين التي حفظتها لتعود إليها',
              Ideabooks.instance.isEmpty
                  ? null
                  : '${ideabooksCount(Ideabooks.instance.bookCount)} · ${photosCount(Ideabooks.instance.photoCount)}',
            ),
            icon: Icons.collections_bookmark_outlined,
            onTap: _openIdeabooks,
          ),
        ),
      ],
    );
  }

  /// A row's hint, and after it what the row counts, when it counts anything.
  static String _hintAndCount(String hint, String? count) => count == null ? hint : '$hint · $count';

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
        // Who runs the platform (legal audit issue 14): beside the two legal documents, for guests too, because anyone
        // dealing with the platform may ask who it is.
        ProfileTile(
          title: AboutPlatformPage.title,
          value: 'المؤسسة المالكة للمنصة وطريقة التواصل معها',
          icon: Icons.info_outline,
          onTap: _openAboutPlatform,
        ),
        // The district outlines are open data and their licences ask for the credit: a row beside the legal ones, for
        // guests too, because the credit is owed to whoever sees the map.
        ProfileTile(
          title: 'مصادر بيانات الأحياء',
          value: 'حدود الأحياء من بيانات مفتوحة وتراخيصها',
          icon: Icons.map_outlined,
          onTap: _openDistrictSources,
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
        // Legal issue 28-a, batch B (the owner, 12 Dec 2026: «28 -a»): the data law gives a person the right to have their data
        // corrected, and the number is the one piece of it a profile cannot let them type: a code to each number changes it.
        if (_isSignedIn)
          ProfileTile(
            title: kPhoneChangeTitle,
            value: 'برمز إلى رقمك الحالي ورمز إلى الرقم الجديد',
            icon: Icons.phone_iphone,
            onTap: _changePhone,
          ),
        // Legal issue 28-a (the owner, 12 Dec 2026: «28 -a»): the data law gives a person the right to a copy of their own
        // data. One file, handed to the share sheet; signed-in only, because a guest's data is nobody's account.
        if (_isSignedIn)
          ProfileTile(
            title: kDataCopyTitle,
            value: 'ملف بكل بياناتك لدى المنصة تحفظه أو ترسله',
            icon: Icons.download_outlined,
            busy: isTakingDataCopy,
            onTap: _takeDataCopy,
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
  /// platform, and it opens in the browser, where the centre's page lives:
  /// the verification page itself, directly (owner, 12 Nov 2026), as the band under every screen does.
  Future<void> _openSbcSeal() async {
    await openSbcVerification(context);
  }

  /// «عن المنصة»: guests too, as the row above says.
  void _openAboutPlatform() {
    Navigator.of(context).push(
      MaterialPageRoute<void>(builder: (_) => const AboutPlatformPage()),
    );
  }

  /// The sources and licences of the district data: guests too (the credit is owed to whoever sees the map).
  void _openDistrictSources() {
    Navigator.of(context).push(
      MaterialPageRoute<void>(builder: (_) => const DistrictDataSourcesPage()),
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
      showAlertToast('تعذر رفع الصورة، برجاء المحاولة مرة أخرى', context);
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
      // Reached only for a model that CARRIES the works and says there are none ([ProfileCompleteness.of]); the card draws the account's own model, built
      // from `/me`, which carries none, so nothing on the phone reaches it today. Kept because the works term and its gap stay for such a model (the site's
      // twin scores them), and a gap's button must never do nothing.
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
          child: const VerificationPage(),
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
          child: const SavedPage(),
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

  /// «مشاريعي»: the customer's own published projects, with a way back. The bar has no «طلباتي» tab any more (the
  /// owner, 16 Nov 2026), so this row is where a customer finds them.
  Future<void> _openMyProjects() async {
    if (isGuestUser) {
      _requireSignIn();
      return;
    }
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => BlocProvider<UsersCubit>.value(
          value: usersCubit,
          child: MyProjectsPage(onAdd: _openAskService),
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

  /// «عروضي في السوق»: every status, including the refused ones with their reason, and «إضافة عرض» for another.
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
    showAlertToast(kSignInToUseAccount, context);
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

    // A5 revokes the session and forgets the Postgres copy of the push token
    // in ONE transaction; the keystore is cleared whatever the server said, the
    // token is killed at FCM, and the stored phone goes with the tokens. The
    // order is `apiSignOut`'s contract, held by its test; the wiring is
    // `signOutThisDevice` (55c).
    //
    // One teardown at a time (58b): a session the API ends while this runs —
    // A5 answered 401 for one already ended elsewhere — joins this one rather
    // than starting a second restart with the wrong sentence.
    await tearDownSession(() async {
      await signOutThisDevice(askTheApi: true);
      await resetToGuest();
    });
  }

  /// «نسخة من بياناتي»: the server builds the copy and records the request; the share sheet hands the file over. A refusal
  /// is said in its own words (`too_soon`, inside ten minutes of the last copy).
  Future<void> _takeDataCopy() async {
    if (isTakingDataCopy) return;
    setState(() => isTakingDataCopy = true);
    try {
      await (widget.dataCopy ?? DataCopy.fromEnvironment()).take();
    } catch (e) {
      if (mounted) showAlertToast(e is ApiException ? apiMessage(e) : kApiGenericMessage, context);
    } finally {
      if (mounted) setState(() => isTakingDataCopy = false);
    }
  }

  /// «تغيير رقم الجوال»: the page asks for the new number and the two codes. Once the number has changed (the account's
  /// other sign-ins ended on the server), this device moves what it keeps for the account to the new number and starts
  /// the shell again on it, as a sign-in does: every list, the push binding and «عروضي»'s owner were bound to the old one.
  Future<void> _changePhone() async {
    final UserModel? user = _user;
    if (user == null) return;
    final NavigatorState navigator = Navigator.of(context);
    final UserModel? changed = await navigator.push<UserModel>(MaterialPageRoute<UserModel>(
      builder: (_) => PhoneChangePage(change: widget.phoneChange ?? PhoneChange.fromEnvironment(), currentPhone: user.phone),
    ));
    if (changed == null) return;
    await afterPhoneChanged(from: widget.phone, to: changed.phone);
    if (!mounted) return;
    showDoneToast('تم تغيير رقم جوالك', context);
    (widget.startShell ?? _startShell)(navigator, changed.phone);
  }

  static void _startShell(NavigatorState navigator, String phone) => navigator.pushAndRemoveUntil(
      MaterialPageRoute<void>(builder: (_) => HomePage(phone: phone)), (Route<dynamic> route) => false);

  Future<void> _deleteAccount() async {
    final UserModel? user = _user;
    if (user == null) return;

    final bool confirmed = await showConfirmDialog(
      context,
      title: 'حذف الحساب',
      message:
          'هل أنت متأكد من حذف حسابك نهائيا؟ سيتم حذف بياناتك وخدماتك ومشاريعك ولا يمكن التراجع عن هذه الخطوة.',
      confirmText: 'حذف الحساب',
    );
    if (!confirmed || !mounted) return;
    await _deleteWithCode(AccountDeletion.fromEnvironment());
  }

  /// The deletion (BG, B6): a code to the account's own login
  /// number, the code page, and — the account deleted, and every sign-in of it
  /// ended inside the delete — this device's sign-out WITHOUT asking the API,
  /// which would only refuse a session that is already over.
  Future<void> _deleteWithCode(AccountDeletion deletion) async {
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
