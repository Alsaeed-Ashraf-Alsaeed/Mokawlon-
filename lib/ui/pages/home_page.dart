import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:real_state/logic/users_cubit/user_cubit.dart';
import 'package:real_state/main.dart';
import 'package:real_state/styles/motion.dart';
import 'package:real_state/styles/my_style.dart';
import 'package:real_state/logic/notifications_cubit/notifications_cubit.dart';
import 'package:real_state/logic/push/push_service.dart';
import 'package:real_state/ui/pages/browse_page.dart';
import 'package:real_state/ui/pages/chats_page.dart';
import 'package:real_state/ui/pages/my_requests_page.dart';
import 'package:real_state/ui/pages/profile_page.dart';
import 'package:real_state/ui/widgets/home/animations.dart';
import 'package:real_state/ui/widgets/home/home_dialogs.dart';
import 'package:real_state/ui/widgets/home/home_feed.dart';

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
    with SingleTickerProviderStateMixin {
  late final UsersCubit usersCubit;

  /// Drives the fade-through when switching tabs. The IndexedStack itself is
  /// never rebuilt from scratch, so tab state survives the transition.
  late final AnimationController tabFade = AnimationController(
    vsync: this,
    duration: AppMotion.medium,
    value: 1,
  );

  int currentIndex = 0;

  /// Bumped when the user asks for a service from the feed, so the profile
  /// tab can scroll to the request section.
  int requestServiceSignal = 0;

  /// Tabs are built the first time they are opened and kept alive afterwards,
  /// so switching tabs never resets their scroll position, and the app does
  /// not fire every page's queries at launch.
  final Set<int> visitedTabs = <int>{0};

  @override
  void initState() {
    usersCubit = BlocProvider.of<UsersCubit>(context);
    loadCurrentUserData();
    usersCubit.paginateAllGoods();
    usersCubit.paginateAllAskedServices();
    usersCubit.paginateAllWorkersByRatings(true);
    // The idea gallery's first page. Cheapest feed in the app per item shown —
    // one contractor document yields as many photos as they have published.
    usersCubit.paginateIdeas();
    if (!isGuestUser) {
      BlocProvider.of<NotificationsCubit>(context).start(widget.phone);
      // Files this device's FCM token against the signed-in user, asking for
      // notification permission first. Idempotent and never throws, so it is
      // safe to run on every build of the shell; unawaited because nothing on
      // this screen depends on its outcome.
      PushService.instance.bind(widget.phone);
    }
    super.initState();
  }

  @override
  void dispose() {
    tabFade.dispose();
    super.dispose();
  }

  Future<void> loadCurrentUserData() async {
    await usersCubit.getCurrentUserData(widget.phone);
    if (!mounted) return;
    setState(() {});
    // Shown as soon as the profile is really loaded - no 8 second sleep
    // racing the async load, and never for guests / customers.
    await maybeShowCommissionPledge(
      context,
      user: usersCubit.currentUserModel,
    );
  }

  bool get isCustomer => usersCubit.currentUserModel?.wasCustomer ?? false;

  /// Sends the user to the profile tab with the "طلب خدمة" section in view.
  void openRequestService() {
    requestServiceSignal++;
    selectTab(profileTabIndex);
  }

  List<_HomeTab> get tabs {
    return <_HomeTab>[
      _HomeTab(
        label: 'الرئيسية',
        icon: Icons.home_outlined,
        selectedIcon: Icons.home,
        builder: (context) => HomeFeedView(
          onOpenProfile: () => selectTab(profileTabIndex),
          onRequestService: openRequestService,
          onBrowseServices: () => selectTab(1),
          onBrowseRequests: () => selectTab(isGuestUser ? 1 : 2),
        ),
      ),
      _HomeTab(
        label: 'الخدمات',
        icon: Icons.grid_view_outlined,
        selectedIcon: Icons.grid_view_rounded,
        builder: (context) => const BrowsePage(),
      ),
      if (!isGuestUser)
        _HomeTab(
          label: isCustomer ? 'طلباتي' : 'الطلبات',
          icon: Icons.assignment_outlined,
          selectedIcon: Icons.assignment,
          builder: (context) => MyRequestsPage(
            onlyMine: isCustomer,
            onCreateRequest: isCustomer ? openRequestService : null,
          ),
        ),
      if (!isGuestUser)
        _HomeTab(
          label: 'المحادثات',
          icon: Icons.chat_bubble_outline,
          selectedIcon: Icons.chat_bubble,
          builder: (context) => ChatsPage(myPhone: widget.phone, asTab: true),
        ),
      _HomeTab(
        label: 'حسابي',
        icon: Icons.person_outline,
        selectedIcon: Icons.person,
        builder: (context) => ProfilePage(
          phone: widget.phone,
          requestServiceSignal: requestServiceSignal,
        ),
      ),
    ];
  }

  int get profileTabIndex => tabs.length - 1;

  void selectTab(int index) {
    final bool changed = currentIndex != index;
    setState(() {
      currentIndex = index;
      visitedTabs.add(index);
    });
    if (changed && !reduceMotion(context)) {
      tabFade.forward(from: 0.35);
    }
  }

  @override
  Widget build(BuildContext context) {
    final List<_HomeTab> destinations = tabs;

    return PopScope(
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
        body: AnimatedBuilder(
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
                (index) => visitedTabs.contains(index)
                    ? destinations[index].builder(context)
                    : const SizedBox.shrink(),
              ),
            ),
          ),
        bottomNavigationBar: NavigationBarTheme(
          data: NavigationBarThemeData(
            labelTextStyle: WidgetStatePropertyAll<TextStyle>(
              MyStyles.textsmall.copyWith(
                color: MyStyles.c2,
                fontSize: 11.r,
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

class _HomeTab {
  const _HomeTab({
    required this.label,
    required this.icon,
    required this.selectedIcon,
    required this.builder,
  });

  final String label;
  final IconData icon;
  final IconData selectedIcon;
  final WidgetBuilder builder;
}
