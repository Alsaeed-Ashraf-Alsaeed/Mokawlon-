// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';

/// The app's motion vocabulary.
///
/// Durations and curves were previously written as bare numbers at every call
/// site — 120, 220, 300, 700, 1100 ms with four different curves — so nothing
/// felt like it belonged to the same product. Naming them is what makes a
/// transition read as *this app* rather than as a default.
///
/// Every animation in the app is expected to route through these, and every
/// one of them must degrade to a static frame when the platform asks for
/// reduced motion. See [prefersReducedMotion].
abstract class AppMotion {
  /// Press feedback, chip toggles — anything that must feel instant.
  static const Duration fast = Duration(milliseconds: 140);

  /// The default. Card entrances, cross-fades, expanding sections.
  static const Duration medium = Duration(milliseconds: 260);

  /// Page transitions and anything crossing a large distance.
  static const Duration slow = Duration(milliseconds: 340);

  /// Deliberate, once-per-screen moments: an empty state settling in.
  static const Duration deliberate = Duration(milliseconds: 520);

  /// One sweep of a loading shimmer.
  static const Duration shimmer = Duration(milliseconds: 1250);

  /// Decelerating. The workhorse: things arriving on screen.
  static const Curve enter = Curves.easeOutCubic;

  /// Accelerating. Things leaving.
  static const Curve exit = Curves.easeInCubic;

  /// Material 3's emphasized curve — a firm start and a long settle. Used
  /// where the movement itself is the point.
  static const Curve emphasized = Cubic(0.2, 0, 0, 1);

  /// Gentle overshoot, for something appearing from nothing.
  static const Curve pop = Curves.easeOutBack;

  /// Delay between neighbouring items in a staggered list.
  static const Duration stagger = Duration(milliseconds: 55);

  /// Items past this position animate together instead of trailing further and
  /// further behind — a list of thirty must not take two seconds to appear.
  static const int maxStaggerIndex = 6;
}

/// True when the platform asks for reduced motion.
///
/// Lives here rather than in the widgets folder so non-widget code (page
/// routes) can consult it without importing the home feed's helpers.
bool prefersReducedMotion(BuildContext context) =>
    MediaQuery.disableAnimationsOf(context);

/// The app's page transition: a shared-axis slide along the reading direction,
/// paired with a fade.
///
/// Replaces the bare `MaterialPageRoute`, whose Android transition is a plain
/// bottom-up slide that says nothing about where the new screen came from. A
/// shared axis does: the incoming page enters from the leading edge and the
/// outgoing one steps back off the trailing edge, so a push and a pop are
/// visibly opposite.
///
/// **Direction follows `Directionality`,** which matters here — this app is
/// entirely RTL, and a hard-coded left-to-right slide would have every screen
/// arriving from the wrong side.
///
/// Falls back to a plain fade under reduced motion rather than to nothing at
/// all: a cross-fade still tells the user the screen changed, without any
/// travel.
class AppPageRoute<T> extends PageRouteBuilder<T> {
  AppPageRoute({
    required this.builder,
    RouteSettings? settings,
    bool fullscreenDialog = false,
  }) : super(
          settings: settings,
          fullscreenDialog: fullscreenDialog,
          transitionDuration: AppMotion.slow,
          reverseTransitionDuration: AppMotion.medium,
          pageBuilder: (context, animation, secondaryAnimation) =>
              builder(context),
          transitionsBuilder: _transition,
        );

  final WidgetBuilder builder;

  /// How far a page travels, in logical pixels. Deliberately small: a
  /// full-width slide reads as sluggish next to a short, fast one.
  static const double _travel = 40;

  static Widget _transition(
    BuildContext context,
    Animation<double> animation,
    Animation<double> secondaryAnimation,
    Widget child,
  ) {
    if (prefersReducedMotion(context)) {
      return FadeTransition(opacity: animation, child: child);
    }

    // Mirrors Cupertino's behaviour: pushing forward brings the new page in
    // from the *trailing* edge — the right in LTR, the left in RTL — and the
    // page it covers travels the same way, like a filmstrip advancing.
    final bool rtl = Directionality.of(context) == TextDirection.rtl;
    final double sign = rtl ? 1 : -1;

    final Animation<double> enter = CurvedAnimation(
      parent: animation,
      curve: AppMotion.emphasized,
      reverseCurve: AppMotion.exit,
    );
    final Animation<double> leave = CurvedAnimation(
      parent: secondaryAnimation,
      curve: AppMotion.emphasized,
      reverseCurve: AppMotion.exit,
    );

    return AnimatedBuilder(
      animation: leave,
      builder: (context, _) {
        // The outgoing page slides a shorter distance than the incoming one
        // travels, which reads as depth rather than as two sheets swapping.
        final double outgoing = -leave.value * _travel * 0.6 * sign;
        return Transform.translate(
          offset: Offset(outgoing, 0),
          child: Opacity(
            opacity: 1 - (leave.value * 0.35),
            child: AnimatedBuilder(
              animation: enter,
              builder: (context, __) => Transform.translate(
                offset: Offset((1 - enter.value) * _travel * -sign, 0),
                child: Opacity(opacity: enter.value, child: child),
              ),
            ),
          ),
        );
      },
    );
  }
}

/// Applies [AppPageRoute]'s transition to every ordinary `MaterialPageRoute`
/// in the app, via `ThemeData.pageTransitionsTheme`.
///
/// This is why almost no navigation call site had to change: there are ~37
/// `Navigator.push(MaterialPageRoute(...))` calls spread across the app, and
/// rewriting each one would have been a large diff for a purely visual result.
/// Registering the builder on the theme reaches all of them, including any
/// added later.
///
/// **Android only.** iOS deliberately keeps `CupertinoPageTransitionsBuilder`:
/// it is not just a different animation, it is what provides the interactive
/// swipe-from-the-edge back gesture. Overriding it would take that gesture away
/// from every iOS user in exchange for a slide that looks marginally more like
/// the Android one, which is a bad trade on a platform whose users expect it.
class AppPageTransitionsBuilder extends PageTransitionsBuilder {
  const AppPageTransitionsBuilder();

  @override
  Widget buildTransitions<T>(
    PageRoute<T> route,
    BuildContext context,
    Animation<double> animation,
    Animation<double> secondaryAnimation,
    Widget child,
  ) =>
      AppPageRoute._transition(context, animation, secondaryAnimation, child);
}

/// A bottom-sheet-style route for screens that are a detour rather than a step
/// forward — filters, pickers, anything modal in spirit.
class AppModalRoute<T> extends PageRouteBuilder<T> {
  AppModalRoute({required this.builder, RouteSettings? settings})
      : super(
          settings: settings,
          fullscreenDialog: true,
          transitionDuration: AppMotion.slow,
          reverseTransitionDuration: AppMotion.medium,
          pageBuilder: (context, animation, secondaryAnimation) =>
              builder(context),
          transitionsBuilder: (context, animation, _, child) {
            if (prefersReducedMotion(context)) {
              return FadeTransition(opacity: animation, child: child);
            }
            return SlideTransition(
              position: Tween<Offset>(
                begin: const Offset(0, 0.06),
                end: Offset.zero,
              ).animate(CurvedAnimation(
                parent: animation,
                curve: AppMotion.emphasized,
                reverseCurve: AppMotion.exit,
              )),
              child: FadeTransition(opacity: animation, child: child),
            );
          },
        );

  final WidgetBuilder builder;
}
