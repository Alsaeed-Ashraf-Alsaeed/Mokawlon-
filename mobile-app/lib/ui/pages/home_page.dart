// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/logic/users_cubit/projects_board.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart';
import 'package:real_state/styles/motion.dart';
import 'package:real_state/styles/my_style.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/push/push_service.dart';
import 'package:real_state/ui/pages/browse_page.dart';
import 'properties_page.dart';
import 'package:real_state/data/api/chat_unread.dart';
import 'package:real_state/data/api/deal_tasks.dart';
import 'package:real_state/ui/pages/chats_page.dart';
import 'package:real_state/ui/widgets/chat_unread_badge.dart';
import 'package:real_state/ui/widgets/deals/deal_tasks_banner.dart';
import 'package:real_state/ui/pages/my_requests_page.dart';
import 'package:real_state/ui/pages/profile_page.dart';
import 'package:real_state/ui/widgets/home/animations.dart';
import 'package:real_state/ui/widgets/home/bar_label_size.dart';
import 'package:real_state/ui/widgets/home/home_dialogs.dart';
import 'package:real_state/ui/widgets/home/home_feed.dart';
import 'package:real_state/data.dart';
import 'package:real_state/logic/listings_cubit/listings_cubit.dart';
import 'package:real_state/logic/properties_cubit/properties_cubit.dart';
import 'package:real_state/logic/sponsored_cubit/sponsored_cubit.dart';
import 'package:real_state/ui/pages/admin_hub_page.dart';
import 'package:real_state/ui/pages/notifications_page.dart';
import 'package:real_state/ui/widgets/notifications/notifications_bell.dart';
import 'package:real_state/ui/widgets/nafath/nafath_notice.dart';
import 'package:real_state/data/nafath/nafath_mfa.dart' show nafathAsksAgain;

/// The app shell: a bottom-navigation host around the home feed, the browse
/// surface, the requests list and the profile screen.
///
/// Everything that used to be crammed into this one 2700-line State class now
/// lives in `lib/ui/widgets/home/*` (feed sections, dialogs, shared styles)
/// and in `profile_page.dart` / `browse_page.dart`.
class HomePage extends StatefulWidget {
  const HomePage({Key? key, required this.phone}) : super(key: key);

  final String phone;

  @override
  State<HomePage> createState() => _HomePageState();
}

class _HomePageState extends State<HomePage>
    with SingleTickerProviderStateMixin, WidgetsBindingObserver, NafathPromptWhenShown {
  late final UsersCubit usersCubit;

  /// Drives the fade-through when switching tabs. The IndexedStack itself is
  /// never rebuilt from scratch, so tab state survives the transition.
  late final AnimationController tabFade = AnimationController(
    vsync: this,
    duration: AppMotion.medium,
    value: 1,
  );

  /// The tab drawn, by NAME, not by position. The bar's length changes after the shell opens (a
  /// contractor's «المشاريع» is inserted once the profile says it is a contractor, the admin tab
  /// once the moderators' list says so), and a position held across that change would point at
  /// another tab.
  _TabId currentTab = _TabId.home;

  /// Where [currentTab] sits in the bar now.
  int get currentIndex => indexOf(currentTab);

  /// Bumped when the user asks for a service from the feed, so the profile
  /// tab can scroll to the request section.
  int requestServiceSignal = 0;

  /// Tabs are built the first time they are opened and kept alive afterwards,
  /// so switching tabs never resets their scroll position, and the app does
  /// not fire every page's queries at launch. By name, for the reason [currentTab] is.
  final Set<_TabId> visitedTabs = <_TabId>{_TabId.home};

  @override
  void initState() {
    usersCubit = BlocProvider.of<UsersCubit>(context);
    loadCurrentUserData();
    // `false`, not `true`: `true` is the pull-to-refresh form and forces a
    // reset, which meant every entry to the home tab re-read the top-rated
    // carousel and defeated the five-minute freshness window every other feed
    // here gets.
    usersCubit.paginateAllWorkersByRatings(false);
    // The two feeds whose sections sit below the fold — up to four rounds of
    // fifteen requests and five rounds of fifteen contractors for the ideas
    // strip — start after the first frame, so the goods and top-rated rows
    // above them paint before their queries are in flight.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      // The board only for whoever is shown it ([seesProjectsBoard]): a guest now, a contractor once the
      // profile says so ([loadCurrentUserData]), a customer never.
      if (seesBoard) usersCubit.paginateAllAskedServices();
      // The idea gallery's first page. Cheapest feed in the app per item
      // shown — one contractor document yields as many photos as they have
      // published.
      //
      // Asked for a floor rather than "whatever the first page happens to
      // hold": the carousel is a row, and one tile in it looks like a broken
      // section rather than a small one. See [UsersCubit.homeIdeasMinPhotos].
      usersCubit.paginateIdeas(minPhotos: UsersCubit.homeIdeasMinPhotos);
    });
    // Bound for everybody, guests included: a guest sees the adverts between the listings of the boards and
    // can open one, they simply cannot publish one. Passing `''` is the supported guest form — see
    // [SponsoredCubit.phone]. Nothing is read here: the group of adverts is read by the first board opened
    // (the owner, 27 Nov 2026: none at the top of the home page, so none at launch).
    final SponsoredCubit sponsored = context.read<SponsoredCubit>();
    sponsored.bind(isGuestUser ? '' : widget.phone);
    // Same contract for the property listings: guests browse, '' is the
    // supported guest binding, and the strip is one cached page.
    final PropertiesCubit properties = context.read<PropertiesCubit>();
    properties.bind(isGuestUser ? '' : widget.phone);
    properties.loadStrip();
    // And the marketplace, on the same contract.
    final ListingsCubit listings = context.read<ListingsCubit>();
    listings.bind(isGuestUser ? '' : widget.phone);
    listings.loadStrip();
    if (!isGuestUser) {
      BlocProvider.of<NotificationsCubit>(context).start(widget.phone);
      // Files this device's FCM token against the signed-in user, asking for
      // notification permission first. Idempotent and never throws, so it is
      // safe to run on every build of the shell; unawaited because nothing on
      // this screen depends on its outcome.
      PushService.instance.bind(widget.phone);
      // The «المحادثات» tab's red count: read when the shell opens, and again each time the app comes
      // back to the front ([didChangeAppLifecycleState]); a chat push and a conversation marked read
      // read it too, where they happen.
      ChatUnread.clearShared();
      ChatUnread.refreshShared();
      // The deal banner's list (S-H): read when the shell opens, and again each time the app comes back to the front
      // and when a deal push or an answer moves it; another account's deals are never drawn while this one's read is out.
      DealTasks.clearShared();
      DealTasks.refreshShared();
    } else {
      ChatUnread.clearShared();
      DealTasks.clearShared();
    }
    WidgetsBinding.instance.addObserver(this);
    super.initState();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.paused || state == AppLifecycleState.hidden) {
      _backgroundSince ??= DateTime.now();
    }
    if (state == AppLifecycleState.resumed && !isGuestUser) {
      ChatUnread.refreshShared();
      DealTasks.refreshShared();
      // النفاذ, again (owner, 18 Nov 2026: every open): back after half an hour or more in the background, the
      // introduction is owed once more, unless a page or a sheet is over the shell (an open Nafath sheet among them).
      final bool again = nafathAsksAgain(backgroundSince: _backgroundSince, now: DateTime.now());
      if (again && mounted && (ModalRoute.of(context)?.isCurrent ?? true)) {
        unawaited(askNafathPrompt(phone: widget.phone, verified: usersCubit.currentUserModel?.nafathVerified ?? true));
      }
    }
    if (state == AppLifecycleState.resumed) _backgroundSince = null;
  }

  /// When the app last went to the background, for [nafathAsksAgain]; null while it is in front.
  DateTime? _backgroundSince;

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    tabFade.dispose();
    super.dispose();
  }

  Future<void> loadCurrentUserData() async {
    // One retry after a short pause, then give up quietly: this fetch backs
    // every role check in the app (`currentUserModel` stays null until it
    // lands), and it used to run exactly once with no catch — a cold start on
    // a flaky connection threw here and the whole session ran "profile-less",
    // with حسابي offering a retry as the only way back.
    for (int attempt = 0; attempt < 2; attempt++) {
      try {
        await usersCubit.getCurrentUserData(widget.phone);
        break;
      } catch (_) {
        if (attempt == 0) {
          await Future<void>.delayed(const Duration(seconds: 2));
          continue;
        }
        return; // still failing — حسابي shows the retry card
      }
    }
    if (!mounted) return;
    setState(() {});
    // A contractor's board, read once the profile says it is one (the first frame could not know).
    if (!isGuestUser && seesBoard) usersCubit.paginateAllAskedServices();

    // النفاذ: the introduction, as soon as the profile is really loaded, on every cold start while the account is not
    // verified (owner, 18 Nov 2026), and only when the server offers Nafath in the app. Over the shell only: a page opened on top while the profile loaded (a
    // notification's chat, on a cold start) keeps it waiting until that page is closed ([NafathPromptWhenShown]).
    if (!mounted || isGuestUser) return;
    await askNafathPrompt(
      phone: widget.phone,
      verified: usersCubit.currentUserModel?.nafathVerified ?? false,
    );
  }

  /// Whether this reader is shown the projects board: a guest or a contractor, never a customer, and not a
  /// signed-in account whose profile has not arrived yet. See [seesProjectsBoard].
  bool get seesBoard => seesProjectsBoard(guest: isGuestUser, user: usersCubit.currentUserModel);

  /// Sends the user to the profile tab with the "طلب خدمة" section in view.
  void openRequestService() {
    requestServiceSignal++;
    selectTab(profileTabIndex);
  }

  /// Whether this account administers الإعلانات الممولة.
  ///
  /// Decides only whether the tab is *drawn*, so it is the database's list
  /// alone ([Moderators.drawsTab]). The second factor is checked inside the
  /// hub by [ModeratorGate], because a tab that disappears until you step up
  /// reads as access withdrawn and leaves nowhere to step up FROM. `/admin` on
  /// the site does the same thing for the same reason.
  ///
  /// What makes the panel's actions stick is the API's guard, which requires a
  /// listed moderator stepped up by A7. See [ModeratorSession].
  bool get isAdmin => !isGuestUser && Moderators.drawsTab();

  /// The bar's destinations: the real tabs, with the publish action inserted in
  /// the middle.
  ///
  /// Built in two steps rather than as one literal because the publish entry's
  /// position depends on how many tabs there are, and that varies — a guest has
  /// three, a signed-in user five, an admin six. Writing it inline would mean
  /// picking an index that is only central for one of those.
  List<_HomeTab> get tabs {
    final List<_HomeTab> content = <_HomeTab>[
      _HomeTab(
        id: _TabId.home,
        label: 'الرئيسية',
        icon: Icons.home_outlined,
        selectedIcon: Icons.home,
        builder: (context) => HomeFeedView(
          // The one-minute refresh runs only while this tab is the one drawn and nothing is pushed
          // over the shell (the owner, 6 Nov 2026).
          isShown: () =>
              mounted && currentIndex == indexOf(_TabId.home) &&
              (ModalRoute.of(this.context)?.isCurrent ?? true),
          onOpenProfile: () => selectTab(profileTabIndex),
          onRequestService: openRequestService,
          onBrowseServices: () => selectTab(indexOf(_TabId.services)),
          // Contractors browse other people's requests on the requests tab;
          // a guest has no such tab and is sent to the services grid instead.
          onBrowseRequests: () => selectTab(
            indexOf(isGuestUser ? _TabId.services : _TabId.requests),
          ),
        ),
      ),
      _HomeTab(
        id: _TabId.services,
        label: 'الخدمات',
        icon: Icons.grid_view_outlined,
        selectedIcon: Icons.grid_view_rounded,
        builder: (context) => const BrowsePage(),
      ),
      _HomeTab(
        id: _TabId.properties,
        label: 'عقارات',
        icon: Icons.home_work_outlined,
        selectedIcon: Icons.home_work,
        builder: (context) => const PropertiesPage(),
      ),
      // A contractor's only: the projects customers have posted (owner, 10 Nov 2026: "contractor app in the bottom
      // bar instead of orders make it projects"). The customer's «طلباتي» that shared this place left the bar (the
      // owner, 16 Nov 2026, first-hand: «remove it no need for it , there is a listile in the profile page for the
      // user projetcs»): a customer's projects are «مشاريعي» on حسابي, the same page with a way back. A guest
      // sees the board on the feed instead, and a signed-in account whose profile has not arrived has no tab here
      // until the profile says contractor: a customer never sees the board, even for the moment the profile is read
      // (the owner, 12 Nov 2026: «projects listing should not appear to the normal user»).
      if (!isGuestUser && seesBoard)
        _HomeTab(
          id: _TabId.requests,
          label: 'المشاريع',
          icon: Icons.assignment_outlined,
          selectedIcon: Icons.assignment,
          builder: (context) => const MyRequestsPage(onlyMine: false),
        ),
      if (!isGuestUser)
        _HomeTab(
          id: _TabId.chats,
          label: 'المحادثات',
          icon: Icons.chat_bubble_outline,
          selectedIcon: Icons.chat_bubble,
          builder: (context) => ChatsPage(myPhone: widget.phone, asTab: true),
        ),
      // THE OWNER, 10 Nov 2026: "make a new bottom [tab] for notifications". The inbox's own page in its
      // tab form, built the first time the tab is opened (so a launch reads nothing more), with the bell's
      // unread count on its icon. A push still opens the pushed inbox ([openNotificationsPage]).
      if (!isGuestUser)
        _HomeTab(
          id: _TabId.notifications,
          label: 'الإشعارات',
          icon: Icons.notifications_none,
          selectedIcon: Icons.notifications,
          builder: (context) => const NotificationsPage(asTab: true),
        ),
      _HomeTab(
        id: _TabId.profile,
        label: kProfileTabTitle,
        icon: Icons.person_outline,
        selectedIcon: Icons.person,
        builder: (context) => ProfilePage(
          phone: widget.phone,
          requestServiceSignal: requestServiceSignal,
        ),
      ),
      if (isAdmin)
        _HomeTab(
          id: _TabId.admin,
          label: 'الإدارة',
          icon: Icons.shield_outlined,
          selectedIcon: Icons.shield,
          builder: (context) => const AdminHubPage(),
        ),
    ];

    // A contractor's bar has no centre button: its «أعلن» moved to حسابي as a section of its own
    // (owner, 10 Nov 2026: "add advert in the bottom [bar] move to the profile as a section").
    if (!hasCentre) return content;
    final int middle = content.length ~/ 2;
    return <_HomeTab>[
      ...content.take(middle),
      _HomeTab(
        id: _TabId.publish,
        // Not a fixed label any more: the centre of the bar carries whichever
        // action this account actually came to perform. See [publishLabel].
        label: publishLabel,
        icon: publishIcon,
        selectedIcon: publishIcon,
        // No builder: this destination is a button, not a page. See
        // [selectTab] and the null branch of the IndexedStack below.
        onSelected: openPrimaryAction,
      ),
      ...content.skip(middle),
    ];
  }

  /// Where [id] sits in the current bar, or `0` when this account has no such
  /// tab.
  ///
  /// Falling back to home rather than to `-1` is deliberate: every caller feeds
  /// the result straight to [selectTab], and a negative index would throw out
  /// of the `IndexedStack`. Landing on the home tab is wrong in a way the user
  /// can simply tap out of.
  int indexOf(_TabId id) {
    final int index = tabs.indexWhere((_HomeTab tab) => tab.id == id);
    return index < 0 ? 0 : index;
  }

  int get profileTabIndex => indexOf(_TabId.profile);

  // ==========================================================================
  // The middle of the bar
  //
  // It used to be "أعلن" for everybody: the centre destination of the bottom
  // bar, drawn as a filled circle so it reads as *the* action of the app,
  // opened the paid sponsored-ad composer — and for a guest it opened nothing
  // at all, only a toast asking them to sign in.
  //
  // That is what a store reviewer met. Without an account the bar offered
  // الرئيسية (carousels), **أعلن** (dead), الخدمات (a grid of listings) and
  // حسابي (a sign-in prompt), over a feed that opened on a sponsored strip. An
  // app whose most prominent control sells advertising space, and whose every
  // other surface is a list of other people's postings, is the literal shape of
  // Guideline 4.2.2 — "apps that are primarily marketing materials or
  // advertisements are not appropriate for the App Store".
  //
  // The honest fix is not to hide the ad composer but to stop it standing for
  // the app. Each kind of account has a primary *action*, and none of them is
  // "buy an ad":
  //
  //   * a guest has not told us who they are, so the action is the one thing
  //     only they can do first — sign in or create an account (the owner, 10
  //     Nov 2026: the building-cost estimator that stood here is removed, and
  //     the guest's button "sign in / create account");
  //   * a customer's action is to post the job they came here to get done;
  //   * a contractor's is to publish, which is what the composer already is.
  //
  // (Superseded for the contractor on 10 Nov 2026, below: the composer is now
  // حسابي's «أعلن» section, and إعلاناتي's, for every signed-in account.)
  // ==========================================================================

  // THE OWNER, 6 Nov 2026 (asked, with 4.2.2 named): «أعلن» is every signed-in account's centre
  // action, a customer's too; a customer still posts a job from the home feed's «اطلب خدمة».
  //
  // THE OWNER, 10 Nov 2026 (asked, the dialog's answer "centre, instead of أعلن"): "for the normal user add an
  // add a project button so that they can add a project directly in the bottom nav bar". The centre of a
  // normal user's bar is now «أضف مشروع»; «أعلن» stays the centre of a contractor's, and the paid-ad form
  // stays at حسابي → إعلاناتي for everyone. Contractors cannot post projects (0369), so only a customer is
  // offered it, and the bar keeps its seven destinations. The site's header call to action says the same,
  // and pins the guest and contractor lines below word for word (headerCta.test.ts).
  //
  // THE OWNER, 10 Nov 2026, later: "add advert in the bottom [bar] move to the profile as a section and
  // make a new bottom [tab] for notifications". «أعلن» left the bar: the paid-ad form opens from
  // حسابي's «أعلن» section, for every signed-in account (ProfilePage._buildAdvertiseGroup), and a
  // contractor's bar has no centre button. A guest keeps «دخول» and a customer «أضف مشروع».
  //
  // THE OWNER, 16 Nov 2026, first-hand: «in the user app there is a bottom nav bar called add project remove it», then
  // «in my projects … add a button to add a project instead of the one that we will delete it». A customer's bar has
  // no centre button any more: «أضف مشروع» is the floating button of «مشاريعي» (ProfilePage._openMyProjects), and the
  // home feed's «اطلب خدمة» and حسابي's «أطلب تنفيذ خدمة أو مشروع» open the same form. Only a guest's «دخول» is left.
  /// Whether the bar has a centre button: a guest's «دخول», and nobody else's.
  bool get hasCentre => isGuestUser;

  /// The label under the centre destination.
  String get publishLabel => 'دخول';

  /// The centre destination's glyph. Filled by [_ActionIcon].
  IconData get publishIcon => Icons.login_outlined;

  /// Runs the centre destination: a guest signs in or creates an account.
  void openPrimaryAction() => openSignIn();

  /// A guest's centre button: the same door as the header's «تسجيل الدخول» chip — the guest flag and the phone
  /// are dropped and the app restarts into the welcome screen, which offers both «تسجيل الدخول» and «إنشاء حساب».
  void openSignIn() {
    isGuestUser = false;
    userPhone = null;
    restartApp(context);
  }

  void selectTab(int index) {
    final List<_HomeTab> destinations = tabs;
    if (index < 0 || index >= destinations.length) return;

    // An action destination runs and leaves the selection where it was, so the
    // bar does not end up highlighting a tab that has no page behind it.
    final VoidCallback? action = destinations[index].onSelected;
    if (action != null) {
      action();
      return;
    }

    final _TabId target = destinations[index].id;
    final bool changed = currentTab != target;
    setState(() {
      currentTab = target;
      visitedTabs.add(target);
    });
    if (changed && !reduceMotion(context)) {
      tabFade.forward(from: 0.35);
    }
  }

  /// The one size of the bar's labels: 11 while they all fit their slot on one line, smaller when the bar has
  /// so many destinations that the widest label would wrap and lift its button above the
  /// rest. Measured with the bar's own style and the text scale its labels are clamped to (1.3).
  double _labelSize(BuildContext context, List<_HomeTab> destinations) {
    final TextScaler scaler = MediaQuery.textScalerOf(context).clamp(maxScaleFactor: 1.3);
    return homeBarLabelSize(
      labels: <String>[for (final _HomeTab tab in destinations) tab.label],
      slotWidth: MediaQuery.sizeOf(context).width / destinations.length,
      base: 11.r,
      floor: 8.r,
      measure: (String label, double size) {
        final TextPainter painter = TextPainter(
          text: TextSpan(text: label, style: MyStyles.textsmall.copyWith(fontSize: size, fontWeight: FontWeight.bold)),
          textDirection: TextDirection.rtl,
          textScaler: scaler,
        )..layout();
        final double width = painter.width;
        painter.dispose();
        return width;
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final List<_HomeTab> destinations = tabs;

    // Dark status-bar icons.
    //
    // `SplashPage` sets *light* ones for its dark green screen, and an
    // `AnnotatedRegion` style persists into whatever route comes next — so the
    // shell inherited white icons on a white page and the clock and battery
    // became invisible. It went unnoticed while the home feed's tinted header
    // sat under the status bar; removing that header is what exposed it.
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: const SystemUiOverlayStyle(
        statusBarColor: Colors.transparent,
        statusBarIconBrightness: Brightness.dark,
        statusBarBrightness: Brightness.light,
      ),
      child: PopScope(
        canPop: false,
        onPopInvokedWithResult: (didPop, result) async {
          if (didPop) return;
          if (currentIndex != 0) {
            selectTab(0);
            return;
          }
          final bool shouldExit = await showExitConfirmSheet(context);
          if (shouldExit) {
            await SystemNavigator.pop();
          }
        },
        child: Scaffold(
          backgroundColor: Colors.white,
          // Deliberately *not* wrapped in a `SafeArea`. Every tab below already
          // carries its own — a `Scaffold` with an app bar on the chats tab, an
          // explicit `SafeArea` on the other three — so the outer one only ever
          // added a second inset, and it stopped the home feed's tinted header
          // from reaching the status bar. A header that stops short of the top
          // edge leaves a white band above it that reads as a rendering fault.
          // The deal banner (S-H) sits over every tab and takes the status bar's room itself while it shows.
          body: DealTasksFrame(
            child: AnimatedBuilder(
              animation: tabFade,
              builder: (BuildContext context, Widget? child) => Opacity(
                opacity: tabFade.value,
                child: Transform.scale(
                  // Barely perceptible on its own; together with the fade it
                  // reads as the new tab settling into place rather than two
                  // screens dissolving through each other.
                  scale: 0.98 + (0.02 * tabFade.value),
                  child: child,
                ),
              ),
              child: IndexedStack(
                index: currentIndex,
                children: List<Widget>.generate(
                  destinations.length,
                  (index) {
                    final WidgetBuilder? builder = destinations[index].builder;
                    // An action destination keeps a slot so every other tab's
                    // index still matches its position in the bar, but it never
                    // has a page — [selectTab] refuses to make it current.
                    // Keyed by the tab's name, so a tab inserted before it (the centre, the admin tab)
                    // moves its page with it and keeps its state, instead of handing it to its neighbour.
                    final _TabId id = destinations[index].id;
                    if (builder == null) return SizedBox.shrink(key: ValueKey<_TabId>(id));
                    // Only the current tab's TickerMode is on: IndexedStack keeps the others built but does
                    // not turn theirs off, and a page that reads again when shown ([ReadsAgainWhenShown])
                    // takes a tab chosen again as shown, and a hidden tab as not shown when a page above
                    // the shell pops. The hidden tabs' animations pause with it.
                    return KeyedSubtree(
                      key: ValueKey<_TabId>(id),
                      child: TickerMode(
                        enabled: id == currentTab,
                        child: visitedTabs.contains(id) ? builder(context) : const SizedBox.shrink(),
                      ),
                    );
                  },
                ),
              ),
            ),
          ),
          bottomNavigationBar: NavigationBarTheme(
            data: NavigationBarThemeData(
              labelTextStyle: WidgetStatePropertyAll<TextStyle>(
                MyStyles.textsmall.copyWith(
                  color: MyStyles.c2,
                  fontSize: _labelSize(context, destinations),
                  fontWeight: FontWeight.bold,
                ),
              ),
              iconTheme: WidgetStatePropertyAll<IconThemeData>(
                IconThemeData(color: MyStyles.c2, size: 22.r),
              ),
            ),
            child: NavigationBar(
              height: 64.h,
              backgroundColor: Colors.white,
              surfaceTintColor: Colors.transparent,
              indicatorColor: Colors.white.withValues(alpha: 0.6),
              selectedIndex: currentIndex.clamp(0, destinations.length - 1),
              labelBehavior: NavigationDestinationLabelBehavior.alwaysShow,
              onDestinationSelected: selectTab,
              destinations: <Widget>[
                for (int i = 0; i < destinations.length; i++)
                  if (destinations[i].isAction)
                    NavigationDestination(
                      icon: _ActionIcon(icon: destinations[i].icon),
                      label: destinations[i].label,
                    )
                  else if (destinations[i].id == _TabId.profile)
                    // النفاذ: the one tab that carries a standing signal. See
                    // [NafathTabDot] — it reads the account already in the
                    // cubit, so the dot costs no document.
                    NavigationDestination(
                      icon: NafathTabDot(child: Icon(destinations[i].icon)),
                      selectedIcon: NafathTabDot(
                        child: _LiftedIcon(
                          icon: destinations[i].selectedIcon,
                          active: currentIndex == i,
                        ),
                      ),
                      label: destinations[i].label,
                    )
                  else if (destinations[i].id == _TabId.chats)
                    // The unread total (owner, 10 Nov 2026): a red count, «99+» above 99, none at zero.
                    NavigationDestination(
                      icon: ChatUnreadBadge(child: Icon(destinations[i].icon)),
                      selectedIcon: ChatUnreadBadge(
                        child: _LiftedIcon(
                          icon: destinations[i].selectedIcon,
                          active: currentIndex == i,
                        ),
                      ),
                      label: destinations[i].label,
                    )
                  else if (destinations[i].id == _TabId.notifications)
                    // The inbox's unread count, the bell's own number (NotificationsCubit), red, none at zero.
                    NavigationDestination(
                      icon: NotificationsUnreadBadge(child: Icon(destinations[i].icon)),
                      selectedIcon: NotificationsUnreadBadge(
                        child: _LiftedIcon(
                          icon: destinations[i].selectedIcon,
                          active: currentIndex == i,
                        ),
                      ),
                      label: destinations[i].label,
                    )
                  else
                    NavigationDestination(
                      icon: Icon(destinations[i].icon),
                      selectedIcon: _LiftedIcon(
                        icon: destinations[i].selectedIcon,
                        active: currentIndex == i,
                      ),
                      label: destinations[i].label,
                    ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// The selected tab's icon, given a small lift and overshoot as it becomes
/// active.
///
/// NavigationBar animates its own pill indicator but leaves the glyph static,
/// so on a bar of five near-identical outline icons the selection is easy to
/// lose. This is the smallest thing that makes the active tab obvious without
/// adding colour the palette does not have.
class _LiftedIcon extends StatelessWidget {
  const _LiftedIcon({required this.icon, required this.active});

  final IconData icon;
  final bool active;

  @override
  Widget build(BuildContext context) {
    final Widget glyph = Icon(icon);
    if (!active || reduceMotion(context)) return glyph;

    return TweenAnimationBuilder<double>(
      key: ValueKey<IconData>(icon),
      tween: Tween<double>(begin: 0, end: 1),
      duration: AppMotion.medium,
      curve: AppMotion.pop,
      builder: (BuildContext context, double value, Widget? child) =>
          Transform.translate(
        offset: Offset(0, -2 * value),
        child: Transform.scale(scale: 1 + (0.08 * value), child: child),
      ),
      child: glyph,
    );
  }
}

/// Names the destinations, so nothing has to know their positions.
///
/// The bar's contents vary — a guest has no requests or chats tab, an admin has
/// an extra one, and the publish action is inserted at a position that depends
/// on how many of those there are. Every index in this file used to be a
/// literal, and the two that survived into the home feed's callbacks
/// (`selectTab(1)`, `selectTab(isGuestUser ? 1 : 2)`) would have started
/// opening the wrong tab the moment anything was inserted before them.
enum _TabId { home, services, properties, publish, requests, chats, notifications, profile, admin }

/// The height of the icon row of a Material 3 navigation bar destination (its indicator's height): every icon is
/// centred in it, and the label hangs below.
const double kHomeBarIconRow = 32;

/// The publish destination's glyph: filled, not outlined.
///
/// Every other entry in the bar is a place you can be, and shows that by
/// filling in when it is selected. This one is a thing you do and is never
/// selected, so drawing it the same way would leave a tab that looks
/// permanently inactive in the middle of the bar. Filling it always is what
/// says "button" in a row of destinations.
class _ActionIcon extends StatelessWidget {
  const _ActionIcon({required this.icon});

  final IconData icon;

  @override
  Widget build(BuildContext context) {
    // The circle is a little taller than the 32 dp icon row every other destination has, and the bar centres
    // an icon and its label as one stack: laid out at its own height it pushed its label a pixel or two below
    // its neighbours' (the owner, 10 Nov 2026: the add-project button "is not aligned"). So it takes the
    // row's height in the layout and is only PAINTED at its own, the overflow shared evenly above and below.
    return SizedBox(
      width: 34.r,
      height: kHomeBarIconRow,
      child: OverflowBox(
        minHeight: 0,
        maxHeight: double.infinity,
        child: Container(
          width: 34.r,
          height: 34.r,
          decoration: BoxDecoration(
            color: MyStyles.c2,
            shape: BoxShape.circle,
          ),
          child: Icon(icon, size: 20.r, color: Colors.white),
        ),
      ),
    );
  }
}

class _HomeTab {
  const _HomeTab({
    required this.id,
    required this.label,
    required this.icon,
    required this.selectedIcon,
    this.builder,
    this.onSelected,
  }) : assert(builder != null || onSelected != null,
            'a destination must either build a page or do something');

  final _TabId id;
  final String label;
  final IconData icon;
  final IconData selectedIcon;

  /// The page this destination shows, or `null` when it is an action.
  final WidgetBuilder? builder;

  /// Run instead of switching tabs. `null` for an ordinary tab.
  final VoidCallback? onSelected;

  bool get isAction => onSelected != null;
}
