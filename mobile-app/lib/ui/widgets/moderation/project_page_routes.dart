// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/widgets.dart';

/// Which route each open project page sits on, by the project's id, so the block refusal's «فتح المشروع» goes BACK to a project page
/// that is already underneath instead of pushing a second copy of it (offrw's follow-up B-NAV, N-2: the customer opens the project, then
/// its offers, presses ⋮ on the hired contractor and asks to block, and Back used to show the same project twice).
///
/// A project page records its own route here when it is first built ([ProjectRouteHolder]) and takes exactly that entry out when it
/// is disposed. A LIST per id, because one project can be open twice in one stack (project, offers, chat, project, offers). The registry
/// knows no page and no menu, and nothing but the menu's «فتح المشروع» reads it.
class ProjectPageRoutes {
  ProjectPageRoutes._();

  /// The routes of the project pages open now, by project id, in the order they were built: the last is the newest.
  static final Map<String, List<Route<dynamic>>> _held = <String, List<Route<dynamic>>>{};

  /// Records [route] as one of [projectId]'s pages.
  static void add(String projectId, Route<dynamic> route) {
    if (projectId.isEmpty) return;
    (_held[projectId] ??= <Route<dynamic>>[]).add(route);
  }

  /// Takes out exactly [route]'s entry of [projectId], and no other: the same project may be open in another route.
  static void remove(String projectId, Route<dynamic> route) {
    final List<Route<dynamic>>? routes = _held[projectId];
    if (routes == null) return;
    routes.removeWhere((Route<dynamic> r) => identical(r, route));
    if (routes.isEmpty) _held.remove(projectId);
  }

  /// The project page of [projectId] to go back to from where [navigator] stands: the newest one that is a page of THIS navigator and still
  /// on it, and that is not the page on top already. Null where there is none, and then the caller pushes one, as it always did.
  ///
  /// A route in another navigator is never answered ([Navigator.popUntil] would not find it in this one's stack and would pop the whole
  /// of it), nor one that is leaving (a pop that has begun is no longer [Route.isActive] while its page is still built), nor a dialog or a
  /// sheet (not a [PageRoute]). When the newest is the page on top, nothing is gone back to: the caller pushes.
  static Route<dynamic>? beneath(NavigatorState navigator, String projectId) {
    final List<Route<dynamic>>? routes = _held[projectId];
    if (routes == null) return null;
    for (final Route<dynamic> route in routes.reversed) {
      if (route is PageRoute<dynamic> && route.isActive && identical(route.navigator, navigator)) {
        return route.isCurrent ? null : route;
      }
    }
    return null;
  }

  /// How many routes [projectId] holds, for a test to see that a closed page left none behind.
  @visibleForTesting
  static int count(String projectId) => _held[projectId]?.length ?? 0;

  /// How many project ids hold at least one route: an id whose last page closed must not stay as an empty list.
  @visibleForTesting
  static int get projectsHeld => _held.length;

  /// Forgets every route, for a test that starts clean.
  @visibleForTesting
  static void clearForTesting() => _held.clear();
}

/// Records the route of the project page it wraps in [ProjectPageRoutes] under [projectId], once, when it is first built with a route, and takes
/// exactly that entry out when it is disposed. A [projectId] of '' records nothing (a row the API has no id for, and a board-row copy of the
/// customer's own project, which draws no «إلغاء المشروع» and is never the page to go back to).
///
/// A widget around the page's Scaffold, not a mixin on its State and not a read of the route from the page's own context:
///  * `ModalRoute.of` subscribes the context it is asked from to the route's scope, which changes every time a page, a dialog or a sheet opens
///    over the route or closes. Asked from the page's own State it rebuilt the whole project page (about 240 elements) on each of those, in the
///    first frame of the push transition. Asked from here, only this tiny element is rebuilt and it returns the SAME [child], which is not.
///  * The site's `projectPagesReadAgain` test reads the page's State class declaration word for word
///    (`class _FullAskedServcePogeState extends State<…> with ReadsAgainWhenShown<…>, OwnHold<…> {`), so the declaration stays as it was.
class ProjectRouteHolder extends StatefulWidget {
  const ProjectRouteHolder({super.key, required this.projectId, required this.child});

  /// The id the page's project goes by in the API; '' records nothing.
  final String projectId;
  final Widget child;

  @override
  State<ProjectRouteHolder> createState() => _ProjectRouteHolderState();
}

class _ProjectRouteHolderState extends State<ProjectRouteHolder> {
  Route<dynamic>? _route;
  String _id = '';

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    // Once: the scope changes on every cover and uncover, and a second entry for the same page would be a leak.
    if (_route != null) return;
    final Route<dynamic>? route = ModalRoute.of(context);
    final String id = widget.projectId;
    if (route == null || id.isEmpty) return;
    _route = route;
    _id = id;
    ProjectPageRoutes.add(id, route);
  }

  @override
  void dispose() {
    final Route<dynamic>? route = _route;
    if (route != null) ProjectPageRoutes.remove(_id, route);
    _route = null;
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => widget.child;
}

/// Marks a page the project page itself opened over it, by the project's id: its offers ([ProjectOffersPage]) and its accepted offer
/// ([AcceptedOfferPage]), which passes the mark on to the offers it opens. Only an offer card's menu on a page so marked, for that same
/// project, goes back to the project page ([ModerationMenu]); a page opened from anywhere else (a chat's offer row, a notice) carries no
/// mark, and its menu pushes the project page as before, so nothing between (a chat and its unsent message, the notices, another
/// project's pages) is closed. The registry says a project page of the id is somewhere below; only this mark says the page was opened by it.
class OpenedFromProjectPage extends InheritedWidget {
  const OpenedFromProjectPage({super.key, required this.projectId, required super.child});

  final String projectId;

  /// The project whose page opened the page [context] is on, '' for none. Read without depending on it: a mark never changes.
  static String of(BuildContext context) => context.getInheritedWidgetOfExactType<OpenedFromProjectPage>()?.projectId ?? '';

  @override
  bool updateShouldNotify(OpenedFromProjectPage oldWidget) => false;
}
