// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'dart:async';
import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/foundation.dart' show defaultTargetPlatform;
import 'package:flutter/scheduler.dart';
import 'package:flutter/services.dart';

import 'package:real_state/data/api/app_version_gate.dart';
import '../../logic/push/push_service.dart';
import '../../main.dart';
import '../../styles/motion.dart';
import 'home_page.dart';
import '../widgets/sbc_seal_strip.dart';
import 'update_required_page.dart';
import 'welcome_screen.dart';

/// The app's splash screen — the first Flutter route on every launch.
///
/// ## Why this exists as a route at all
///
/// The app used to go straight from the OS launch image to the home feed (or
/// to the login screen, which drew a green overlay of its own for a second).
/// So a signed-in user never saw the brand, and a signed-out one saw it in a
/// *third* shade of green that matched neither the launch image nor the theme.
/// This screen replaces both: one branded moment, identical on every launch,
/// signed in or not.
///
/// ## Continuity with the native launch screen
///
/// The interesting constraint is the handoff. `flutter_native_splash` paints
/// `assets/images/splash.png` at **160 logical pixels square, centred**, on a
/// solid ground, and the OS tears that down the instant Flutter paints its
/// first frame. If this route's first frame differs in *any* way — a different
/// green, a logo at a different size, a logo fading up from nothing — the seam
/// shows as a flash, which is exactly the thing a splash screen is supposed to
/// avoid.
///
/// So frame zero here reproduces the launch image: the same ground colour
/// ([SplashPage.ground], which `pubspec.yaml` also gives to the native
/// splash), and the same artwork at the same size in the same place. Every
/// animated quantity below starts at its identity value. The animation
/// *continues* the launch image rather than replacing it — the mark lifts, the
/// flat ground blooms into a gradient, and the tagline and progress track
/// arrive underneath.
///
/// That reproduction is exact on iOS and on Android before 12, which both draw
/// the image themselves at [_lockupBox]. Android 12 and up draw the icon at
/// 288dp, so `res/drawable/splash_animated.xml` assembles the lockup at that
/// size and then eases it down by 160/288 as the last part of its own
/// animation. Once it has finished (1000 ms; a slow start always outlasts it)
/// its final frame IS this route's first frame — measured on a 1080×2400
/// device, 197×192 px in the same place to within 0.3 px, against 196.9×191.6
/// expected. If Flutter is ready before it finishes, the OS cuts it where it
/// stands and the lockup resettles under the OS's own fade, as it always did.
///
/// On 7 Nov a `setOnExitAnimationListener` that faded the lockup was built and
/// left out: on a busy debug build its callback arrived 1.6 s after this
/// route's first build, by which time most of the Dart animation had run
/// under it. Android no longer plays that animation (below). Since 12 Nov,
/// `MainActivity` does register the listener, but only to remove the launch
/// screen in one frame once its icon animation has landed (see the next
/// paragraph), and this route waits for that removal before it leaves (the
/// last paragraph of this section).
///
/// The exit used to have a one-to-three-frame dip, which this comment once put
/// down to the OS and called not this file's to fix. It was this file's: the
/// owner saw it as a second splash (12 Nov 2026: «there are two splash screens
/// one after the other»). Recorded at 10 frames a second on an Android 14 phone
/// (phone lane, splash-1648), the green ground never changed. Only the lockup
/// dipped, to about 15% and back over two frames. The OS splash was fading out
/// over a first frame that had the ground but not yet the artwork, because
/// [Image.asset] decodes asynchronously. Flutter already holds the window until
/// its first frame (`delayFirstAndroidViewDraw`, surface render mode), so
/// holding it longer from `MainActivity` would change nothing. The artwork has
/// to be in the image cache before that frame: [SplashPage.precacheLockup],
/// which `main` finishes before `runApp`.
///
/// That made the dip shallower but did not remove it. Re-recorded, the lockup
/// still went to about 30% for nine frames at 30 a second and to nothing for
/// one: the system's default exit fades the icon out FIRST and reveals the app
/// after it. So `MainActivity.removeLaunchScreenWithoutItsFade` takes the
/// launch screen away in one frame, over this route's identical first frame.
/// Measured on Small_Phone (API 36, debug build, network off), the same cold
/// start before and after: nine frames under 80% of the settled lockup before,
/// none after. The splash lasted 3.8 s against 3.5 s, because the removal
/// waited for the icon animation to land (read on the wrong clock, it always
/// waited the whole second; see the next paragraph).
///
/// That left one blink: a frame or two of bare green before the first page
/// (phone lane, splash-8770; 38 to 88 ms in each of three cold starts on
/// Small_Phone, 12 Nov 2026). Logged on one clock with the recorder's, this
/// route had gone on to the first page 1.2 to 1.9 s before the system even
/// handed its launch screen over, so the cross-fade and the seal's band played
/// under the launch screen, and its removal cut to a finished page. The green
/// was the launch screen's own: its icon is on a surface of its own, which
/// went a frame or two before the green did. So on Android this route now
/// stays on its lockup until `MainActivity` says the launch screen is gone
/// ([launchScreenChannel]), for at most [_launchScreenBound], and
/// `MainActivity` clears the launch screen's green before it is first drawn,
/// so a frame without its icon shows this route's lockup. The cross-fade is
/// seen, and nothing between the two is green. One earlier frame is left: on
/// a second emulator, signed in, one 18 ms green frame still showed at the
/// system's hand-over in 2 of 6 cold starts, cause not established, and the
/// first page came no sooner there (`tool/native_splash/README.md`).
///
/// That reproduction is why the artwork is split into [_markAsset] and
/// [_wordmarkAsset]: they are the two halves of the lockup, rasterised with
/// transparency from the vectors in `tool/native_splash/lockup.json`, so they
/// can be laid on a *gradient* ground without the hard square edge a 640×640
/// opaque PNG would show. The wordmark is the letters alone — the grey drop
/// shadow the first artwork carried is gone, from here and from the launch
/// image. Their placement constants are the bounding boxes of the original,
/// expressed as fractions of it — see [_markRect] and [_wordmarkRect].
///
/// ## Sizing
///
/// Deliberately in raw logical pixels rather than `flutter_screenutil`'s `.w`
/// / `.h`. The native launch image is 160dp on every device regardless of
/// screen size; scaling this one against a 400×800 design frame would make it
/// disagree with the launch image on any phone that is not exactly that size,
/// which is the whole point of the previous section.
class SplashPage extends StatefulWidget {
  const SplashPage({super.key});

  /// The green the native launch screen paints, and therefore the only colour
  /// this route may start on. Sampled from `assets/images/splash.png`; kept in
  /// sync by hand with the `flutter_native_splash:` block in `pubspec.yaml`
  /// and with `values-v31/styles.xml`.
  static const Color ground = Color(0xFF0D854D);

  /// Whether this route plays no animation of its own on [platform].
  ///
  /// Android has a native launch screen that animates (12 and up) and a still
  /// before that, and the owner saw this route's own animation come after it as
  /// a second splash (10 Nov 2026: "for the android there are two splashes, the
  /// native and the dart second one, remove the second one"). So on Android
  /// this route draws its first frame — the launch image, to the pixel, which
  /// is what makes the handoff invisible — and goes on at once to what it
  /// always went on to. iOS keeps the animation: its launch screen is a still,
  /// and this is the only brand moment it has.
  static bool skipsAnimationOn(TargetPlatform platform) =>
      platform == TargetPlatform.android;

  /// Whether this route waits for the OS launch screen to go before it leaves
  /// on [platform]: on Android, where `MainActivity` removes it over this
  /// route's lockup and says when ([launchScreenChannel]). iOS draws its
  /// launch screen away itself, under the animation.
  static bool waitsForLaunchScreenOn(TargetPlatform platform) =>
      platform == TargetPlatform.android;

  /// Decodes both halves of the lockup into the image cache, so this route's
  /// first frame draws them. Without it, the OS launch screen faded out over a
  /// frame that had the ground and no artwork (see the class comment).
  ///
  /// `main` starts this right after the binding exists and awaits it just
  /// before `runApp`, so the decode runs beside the rest of startup. Bounded by
  /// [_precacheBound]: past it, or on any error, the app starts anyway. A dip is
  /// better than a launch that waits.
  ///
  /// The cache key has to be the one [Image.asset] asks for, or the decode is
  /// wasted: an [AssetImage] keyed by its bundle, which is [rootBundle] when no
  /// `DefaultAssetBundle` sits above the route (none does), and by the asset
  /// variant the device pixel ratio picks.
  static Future<void> precacheLockup() {
    final ImageConfiguration config = ImageConfiguration(
      bundle: rootBundle,
      devicePixelRatio:
          WidgetsBinding.instance.platformDispatcher.implicitView?.devicePixelRatio ?? 1.0,
      platform: defaultTargetPlatform,
    );
    return Future.wait(<Future<void>>[
      for (final String asset in <String>[_markAsset, _wordmarkAsset])
        _decode(AssetImage(asset), config),
    ]).timeout(_precacheBound, onTimeout: () => const <void>[]);
  }

  @override
  State<SplashPage> createState() => _SplashPageState();
}

// --------------------------------------------------------------- constants

/// Edge of the square the launch image is drawn into, in logical pixels.
const double _lockupBox = 160;

const String _markAsset = 'assets/images/splash_mark.png';
const String _wordmarkAsset = 'assets/images/splash_wordmark.png';

/// How long `main` waits for the lockup's decode before it starts the app
/// anyway. Two small PNGs decode in tens of milliseconds, and the OS launch
/// screen covers the wait.
const Duration _precacheBound = Duration(seconds: 1);

/// Where `MainActivity` (`LAUNCH_CHANNEL`) answers for the OS launch screen:
/// `awaitGone` answers true once it is gone, at once if it already is, and
/// `leaving` tells it this route is about to change its lockup.
@visibleForTesting
const MethodChannel launchScreenChannel = MethodChannel('mokawlon/launch');

/// How long this route waits on its lockup for the OS launch screen to go
/// before it leaves anyway. Measured on Small_Phone (debug build), the system
/// handed the launch screen over 1.2 to 1.9 s after this route's first frame,
/// and it goes at once from there. Running out costs nothing worse than
/// before this wait: the launch screen is removed over the first page.
const Duration _launchScreenBound = Duration(seconds: 4);

/// Whether `MainActivity` said the OS launch screen is gone within
/// [_launchScreenBound]. False when it did not (no launch screen was shown)
/// or cannot answer (no handler: a widget test, another platform).
Future<bool> _launchScreenGone() async {
  try {
    return await launchScreenChannel
            .invokeMethod<bool>('awaitGone')
            .timeout(_launchScreenBound) ??
        false;
  } on TimeoutException {
    return false;
  } on MissingPluginException {
    return false;
  } on PlatformException {
    return false;
  }
}

/// Tells `MainActivity` this route is about to leave its lockup, so a launch
/// screen it still holds goes now, over the lockup's last frame.
Future<void> _tellLaunchScreenLeaving() async {
  try {
    await launchScreenChannel.invokeMethod<void>('leaving');
  } on MissingPluginException {
    // No handler (a widget test, another platform): nobody to tell.
  } on PlatformException {
    // Nothing this route could do about it; the launch screen goes on its own.
  }
}

/// Resolves [image] once and completes when its first frame is in the cache,
/// or when it fails. Then it lets go, as `precacheImage` does, and the cache
/// keeps the decoded image for the [Image.asset] that asks for the same key.
Future<void> _decode(ImageProvider<Object> image, ImageConfiguration config) {
  final Completer<void> done = Completer<void>();
  final ImageStream stream = image.resolve(config);
  late final ImageStreamListener listener;
  void finish(ImageInfo? info) {
    if (!done.isCompleted) done.complete();
    // As `precacheImage` does: let go at the end of a frame, which here is the
    // first one (`runApp` comes after), so the route's [Image.asset] is already
    // listening when this listener leaves.
    SchedulerBinding.instance.addPostFrameCallback((_) {
      info?.dispose();
      stream.removeListener(listener);
    }, debugLabel: 'SplashPage.precacheLockup');
  }

  listener = ImageStreamListener(
    (ImageInfo info, bool _) => finish(info),
    onError: (Object _, StackTrace? __) => finish(null),
  );
  stream.addListener(listener);
  return done.future;
}

/// Where each half of the artwork sits inside the launch image, as a fraction
/// of its edge. Measured from the opaque original, so multiplying by
/// [_lockupBox] reproduces its layout exactly.
const Rect _markRect = Rect.fromLTWH(0.34844, 0.24844, 0.30312, 0.27031);
const Rect _wordmarkRect = Rect.fromLTWH(0.25312, 0.54688, 0.48438, 0.16094);

/// Centre of the mark relative to the centre of the lockup box. The bloom and
/// the pulse rings radiate from here rather than from the middle of the box,
/// which sits between the mark and the wordmark and would look off-axis.
final double _markCentreDy =
    (_markRect.top + _markRect.height / 2 - 0.5) * _lockupBox;

/// How far the lockup travels to make room for the tagline and the progress
/// track. Small on purpose — the launch image is the anchor, and a long
/// journey would read as two different screens rather than one continuing.
const double _lift = -44;

/// The wordmark trails the mark by this much, so the lockup opens up slightly
/// as it rises instead of moving as one rigid block.
const double _wordmarkLag = 9;

/// Total time on screen before the destination is pushed. Long enough for the
/// motion to land, short enough that a returning user does not resent it.
const Duration _dwell = Duration(milliseconds: 1850);

/// Under reduced motion nothing animates, so there is nothing to wait for
/// beyond a brief, deliberate beat on the brand.
const Duration _reducedDwell = Duration(milliseconds: 700);

class _SplashPageState extends State<SplashPage>
    with TickerProviderStateMixin {
  /// Runs once, start to finish. Every visual below reads from it through an
  /// [Interval], so the whole sequence is one timeline that can be scrubbed to
  /// the end by a tap.
  late final AnimationController _timeline = AnimationController(
    vsync: this,
    duration: _dwell,
  );

  /// Free-running, independent of [_timeline]: the rings pulse at their own
  /// cadence and must not speed up or stop when the timeline is skipped.
  late final AnimationController _pulse = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 2400),
  );

  /// Flat ground → gradient, bloom, rings. Everything atmospheric fades in
  /// together so the launch image's solid colour is the only thing on screen
  /// at frame zero.
  late final Animation<double> _depth = CurvedAnimation(
    parent: _timeline,
    curve: const Interval(0.06, 0.46, curve: AppMotion.enter),
  );

  late final Animation<double> _rise = CurvedAnimation(
    parent: _timeline,
    curve: const Interval(0.06, 0.52, curve: AppMotion.emphasized),
  );

  late final Animation<double> _tagline = CurvedAnimation(
    parent: _timeline,
    curve: const Interval(0.34, 0.68, curve: AppMotion.enter),
  );

  late final Animation<double> _trackFade = CurvedAnimation(
    parent: _timeline,
    curve: const Interval(0.38, 0.58, curve: AppMotion.enter),
  );

  /// The bar fills across most of the remaining time and finishes just before
  /// the route is replaced, so it never looks abandoned mid-way.
  late final Animation<double> _trackFill = CurvedAnimation(
    parent: _timeline,
    curve: const Interval(0.40, 0.97, curve: Curves.easeInOutCubic),
  );

  /// Guards against a tap and the timeline both trying to navigate.
  bool _leaving = false;

  /// Resolved once, in the first build, because [prefersReducedMotion] needs a
  /// context and the timeline has to be started from there anyway.
  bool _started = false;

  /// Whether [_leave] waits for the OS launch screen to go: read with the
  /// platform, in the first build.
  bool _waitsForLaunchScreen = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_started) return;
    _started = true;
    _waitsForLaunchScreen = SplashPage.waitsForLaunchScreenOn(Theme.of(context).platform);

    if (SplashPage.skipsAnimationOn(Theme.of(context).platform)) {
      // Nothing is started, so every animated value stays at its identity and
      // this frame is the launch image. Routing waits for that frame to be on
      // screen: `_leave` replaces this route, and a route replaced inside its
      // own first build would never have been shown at all, which leaves the
      // OS launch screen to cut straight to the destination. `_leave` then
      // waits for the OS launch screen itself to go, over this frame.
      WidgetsBinding.instance.addPostFrameCallback((_) => _leave());
      return;
    }

    if (prefersReducedMotion(context)) {
      // Hold the launch image, then go. `value = 1` is deliberate: it puts
      // every element at its resting position, so the screen still reads as
      // the finished composition rather than as a bare logo.
      _timeline.value = 1;
      Future<void>.delayed(_reducedDwell, _leave);
      return;
    }

    _pulse.repeat();
    // A status listener rather than `forward().whenComplete(...)`: restarting
    // the controller — which [_skip] does — marks the previously returned
    // `TickerFuture` as *canceled*, and a canceled one never completes. The
    // callback would be dropped and the splash would sit there forever.
    _timeline.addStatusListener(_onTimelineStatus);
    _timeline.forward();
  }

  void _onTimelineStatus(AnimationStatus status) {
    if (status == AnimationStatus.completed) _leave();
  }

  @override
  void dispose() {
    _timeline
      ..removeStatusListener(_onTimelineStatus)
      ..dispose();
    _pulse.dispose();
    super.dispose();
  }

  /// Lets an impatient user through without cutting the animation dead — the
  /// timeline runs out at speed so the lockup still arrives where the next
  /// frame expects it.
  void _skip() {
    if (_leaving || !_timeline.isAnimating) return;
    _timeline.duration = const Duration(milliseconds: 220);
    _timeline.forward();
  }

  Future<void> _leave() async {
    if (_leaving || !mounted) return;
    // Something else navigated on top of us — a notification tap routed
    // through `PushService.navigatorKey`, say. `pushReplacement` replaces
    // whatever is on top, so firing here would throw that screen away.
    if (ModalRoute.of(context)?.isCurrent != true) return;
    _leaving = true;

    // The version verdict, which `main` starts but no longer waits for — this
    // is the first place it is needed. Normally long resolved by the end of
    // the dwell; on a slow link this holds the splash for the remainder of
    // the check's own 5-second timeout rather than holding the launch image
    // for all of it. Fails open, like the check.
    //
    // On Android, waited on together with the OS launch screen: it is removed
    // over this route's lockup, so the route stays until it is gone, and the
    // cross-fade below is then seen rather than played under it (see the
    // class comment).
    final List<Object> ready = await Future.wait<Object>(<Future<Object>>[
      AppVersionGate.pending ?? Future<AppVersionStatus>.value(AppVersionGate.current),
      if (_waitsForLaunchScreen) _launchScreenGone(),
    ]);
    final AppVersionStatus status = ready.first as AppVersionStatus;
    // Said before the route changes, so a launch screen still held (the wait
    // ran out) goes over this lockup and not over the next page.
    if (_waitsForLaunchScreen) unawaited(_tellLaunchScreenLeaving());
    if (!mounted) return;
    if (status.mustUpdate) {
      // The update wall is a dead end the seal has no business on, and it is the one place the band is never let go.
      Navigator.of(context).pushReplacement(
        MaterialPageRoute<void>(
          builder: (_) => UpdateRequiredPage(status: status),
        ),
      );
      return;
    }

    // Cross-fade rather than the app's shared-axis slide: nothing about a
    // splash "came from" a direction, and a slide would undo the continuity
    // the whole screen is built around.
    Navigator.of(context).pushReplacement(
      PageRouteBuilder<void>(
        transitionDuration: AppMotion.slow,
        reverseTransitionDuration: Duration.zero,
        pageBuilder: (_, __, ___) =>
            userPhone == null ? const WelcomePage() : HomePage(phone: userPhone!),
        transitionsBuilder: (_, Animation<double> animation, __, Widget child) =>
            FadeTransition(opacity: animation, child: child),
      ),
    );

    // A notification that *launched* the app has been parked since before
    // `runApp`, because that is when FCM hands it over and there was no
    // navigator to route it with — see [PushService.routeLaunchTap]. This is
    // the first moment there is both a navigator and a screen worth opening
    // over, so this route is what spends it.
    //
    // Held back by the length of the cross-fade above so the target lands *on*
    // the destination instead of racing it onto the screen.
    Future<void>.delayed(AppMotion.slow, () {
      // The launch has landed: the seal's band (owner, 10 Nov 2026) may come in under it. Not before, because this
      // route's first frame is the OS launch screen's last, and a band at the bottom of it would break the handoff.
      SealFrame.held.value = false;
      PushService.instance.routeLaunchTap(phone: userPhone);
    });
  }

  // ------------------------------------------------------------------ build

  @override
  Widget build(BuildContext context) {
    return AnnotatedRegion<SystemUiOverlayStyle>(
      // White status-bar content: this is a dark screen, and whatever the
      // previous route set would otherwise persist and be unreadable.
      value: const SystemUiOverlayStyle(
        statusBarColor: Colors.transparent,
        statusBarIconBrightness: Brightness.light,
        statusBarBrightness: Brightness.dark,
        systemNavigationBarColor: SplashPage.ground,
        systemNavigationBarIconBrightness: Brightness.light,
      ),
      child: Scaffold(
        backgroundColor: SplashPage.ground,
        body: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: _skip,
          child: AnimatedBuilder(
            animation: Listenable.merge(<Listenable>[_timeline, _pulse]),
            builder: (BuildContext context, _) => Stack(
              fit: StackFit.expand,
              children: <Widget>[
                _atmosphere(),
                _aura(),
                _lockup(),
                _taglineText(),
                _progress(),
              ],
            ),
          ),
        ),
      ),
    );
  }

  /// The flat launch-screen green opening out into a lit gradient.
  ///
  /// Painted *over* the scaffold's solid [SplashPage.ground] at animated
  /// opacity rather than as a tween between two gradients, which is what keeps
  /// frame zero exactly equal to the launch image.
  Widget _atmosphere() {
    return Opacity(
      opacity: _depth.value,
      child: const DecoratedBox(
        decoration: BoxDecoration(
          gradient: RadialGradient(
            // Above centre, roughly behind the mark, so the light appears to
            // come from the logo rather than from the middle of the screen.
            center: Alignment(0, -0.28),
            radius: 1.05,
            colors: <Color>[
              Color(0xFF17A863),
              Color(0xFF0D854D),
              Color(0xFF07603A),
              Color(0xFF044527),
            ],
            stops: <double>[0, 0.42, 0.78, 1],
          ),
        ),
      ),
    );
  }

  /// Glow and pulse rings behind the mark.
  Widget _aura() {
    return Opacity(
      opacity: _depth.value,
      child: CustomPaint(
        painter: _AuraPainter(
          // Follows the mark up, so the light stays attached to it.
          centreDy: _markCentreDy + _lift * _rise.value,
          phase: _pulse.value,
        ),
      ),
    );
  }

  /// The launch image's artwork, rebuilt from its two transparent halves at
  /// the size and position the OS drew it.
  Widget _lockup() {
    final double rise = _rise.value;
    return Center(
      child: Transform.translate(
        offset: Offset(0, _lift * rise),
        child: SizedBox(
          width: _lockupBox,
          height: _lockupBox,
          child: Stack(
            children: <Widget>[
              _piece(_markRect, _mark(rise)),
              _piece(
                _wordmarkRect,
                Transform.translate(
                  offset: Offset(0, _wordmarkLag * rise),
                  child: Image.asset(_wordmarkAsset, fit: BoxFit.fill),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  /// The mark, with a blurred copy of itself behind it.
  ///
  /// A white-on-white sheen would be invisible, so the logo "lighting up" is
  /// done as bloom: the same bitmap, blurred and faint, growing as the mark
  /// rises.
  Widget _mark(double rise) {
    final Widget sharp = Image.asset(_markAsset, fit: BoxFit.fill);
    if (rise == 0) return sharp;

    return Stack(
      fit: StackFit.expand,
      children: <Widget>[
        Transform.scale(
          scale: 1 + 0.22 * rise,
          child: Opacity(
            opacity: 0.34 * rise,
            child: ImageFiltered(
              imageFilter: ui.ImageFilter.blur(
                sigmaX: 9 * rise,
                sigmaY: 9 * rise,
              ),
              child: sharp,
            ),
          ),
        ),
        sharp,
      ],
    );
  }

  /// Places one half of the artwork by its measured fraction of the launch
  /// image.
  Widget _piece(Rect fraction, Widget child) => Positioned(
        left: fraction.left * _lockupBox,
        top: fraction.top * _lockupBox,
        width: fraction.width * _lockupBox,
        height: fraction.height * _lockupBox,
        child: child,
      );

  Widget _taglineText() {
    final double t = _tagline.value;
    return Align(
      child: Transform.translate(
        // Sits just under the risen wordmark; the extra 10px of travel is the
        // line settling into place rather than simply appearing.
        offset: Offset(0, 30 + 10 * (1 - t)),
        child: Opacity(
          opacity: t,
          // The two audiences, named. It read «منصة تجمع العميل بالمقاول»,
          // which described the app as it launched — a contractor directory.
          // The board is the lead product now, and the first line a new user
          // reads should name both halves of what is here.
          //
          // Written in logical order — the ampersand is a neutral character,
          // so the RTL bidi run places it between the two words on screen
          // exactly as it sits in the source.
          child: const Text(
            'عقاريون & مقاولون',
            textDirection: TextDirection.rtl,
            textAlign: TextAlign.center,
            style: TextStyle(
              fontSize: 15,
              height: 1.4,
              letterSpacing: 0.2,
              color: Color(0xE6FFFFFF),
            ),
          ),
        ),
      ),
    );
  }

  /// A hairline track filling across the bottom of the screen.
  ///
  /// Determinate rather than a spinner, because the wait is a fixed brand
  /// beat and not a network call: a bar that visibly completes reads as the
  /// app being ready, where an indeterminate spinner reads as it being stuck.
  Widget _progress() {
    return Positioned(
      left: 0,
      right: 0,
      // Above the gesture bar rather than a fixed distance from the physical
      // edge, or the track and the home indicator stack up as two similar
      // white bars.
      bottom: 44 + MediaQuery.paddingOf(context).bottom,
      child: Center(
        child: Opacity(
          opacity: _trackFade.value,
          child: SizedBox(
            width: 108,
            height: 3,
            child: ClipRRect(
              borderRadius: BorderRadius.circular(3),
              child: Stack(
                fit: StackFit.expand,
                children: <Widget>[
                  const ColoredBox(color: Color(0x33FFFFFF)),
                  FractionallySizedBox(
                    alignment: Alignment.centerRight,
                    widthFactor: _trackFill.value.clamp(0.0, 1.0),
                    child: const DecoratedBox(
                      decoration: BoxDecoration(
                        color: Colors.white,
                        boxShadow: <BoxShadow>[
                          BoxShadow(color: Color(0x66FFFFFF), blurRadius: 6),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// The soft light behind the mark: one static bloom plus rings leaving it.
///
/// A painter rather than stacked widgets because the rings are three cheap
/// [Canvas.drawCircle] strokes that change every frame — building and laying
/// out three widgets sixty times a second to draw an outline would be the
/// expensive way to get the same picture.
class _AuraPainter extends CustomPainter {
  const _AuraPainter({required this.centreDy, required this.phase});

  /// Offset of the mark's centre from the centre of the screen.
  final double centreDy;

  /// Position in the pulse cycle, 0 → 1, free-running.
  final double phase;

  /// Rings are evenly spaced through the cycle, so one leaves as the previous
  /// is halfway out.
  static const int _ringCount = 3;
  static const double _ringStart = 52;
  static const double _ringEnd = 190;

  @override
  void paint(Canvas canvas, Size size) {
    final Offset centre = Offset(size.width / 2, size.height / 2 + centreDy);

    canvas.drawCircle(
      centre,
      140,
      Paint()
        ..shader = ui.Gradient.radial(centre, 140, <Color>[
          const Color(0x2EFFFFFF),
          const Color(0x00FFFFFF),
        ]),
    );

    for (int i = 0; i < _ringCount; i++) {
      final double t = (phase + i / _ringCount) % 1.0;
      // Decelerating: a ring that expands linearly reads as mechanical.
      final double eased = 1 - math.pow(1 - t, 2.4).toDouble();
      // Fades in over the first fifth so a ring never pops into existence at
      // full strength right on top of the mark.
      final double alpha =
          (t < 0.2 ? t / 0.2 : (1 - t) / 0.8).clamp(0.0, 1.0) * 0.16;
      if (alpha <= 0.002) continue;

      canvas.drawCircle(
        centre,
        _ringStart + (_ringEnd - _ringStart) * eased,
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = 1.2
          ..color = Colors.white.withValues(alpha: alpha),
      );
    }
  }

  @override
  bool shouldRepaint(_AuraPainter old) =>
      old.phase != phase || old.centreDy != centreDy;
}
