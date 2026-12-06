// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/widgets.dart';

/// Which route each open project page sits on, by the project's id, so the block refusal's «فتح المشروع» goes BACK to a project page
/// that is already underneath instead of pushing a second copy of it (offrw's follow-up B-NAV, N-2: the customer opens the project, then
/// its offers, presses ⋮ on the hired contractor and asks to block, and Back used to show the same project twice).
///
/// A project page records its own route here when it is first built ([ProjectRouteHold]) and takes exactly that entry out when it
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

  /// Forgets every route, for a test that starts clean.
  @visibleForTesting
  static void clearForTesting() => _held.clear();
}

/// What a project page's State holds to record its route in [ProjectPageRoutes] and to take it out again: [take] where the page is first built
/// with a route (`didChangeDependencies`), [release] where it is disposed. One with no id (a row the API has no id for) records nothing.
///
/// A holder the State owns, not a mixin on it: the site's `projectPagesReadAgain` test reads the page's State class declaration word for word
/// (`class _FullAskedServcePogeState extends State<…> with ReadsAgainWhenShown<…>, OwnHold<…> {`), so the declaration stays as it was.
class ProjectRouteHold {
  Route<dynamic>? _route;
  String _id = '';

  /// Records the route [context] is on under [projectId], once: asked again (a dependency changed) it keeps the first.
  void take(BuildContext context, String projectId) {
    if (_route != null) return;
    final Route<dynamic>? route = ModalRoute.of(context);
    if (route == null || projectId.isEmpty) return;
    _route = route;
    _id = projectId;
    ProjectPageRoutes.add(projectId, route);
  }

  /// Takes out exactly the entry [take] made, and no other.
  void release() {
    final Route<dynamic>? route = _route;
    if (route != null) ProjectPageRoutes.remove(_id, route);
    _route = null;
  }
}
