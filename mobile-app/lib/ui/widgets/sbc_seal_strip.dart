// منصة مقاولون
// © 2026 مؤسسة ضحى القمة للمقاولات. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
import 'package:flutter/material.dart';

import '../../data/sbc_seal.dart';
import '../../logic/push/push_service.dart';
import '../../shared.dart';
import '../../styles/app_theme.dart';

/// Whether a tap is already on its way to the browser: the centre's page is read first, and a second tap while it is
/// would open a second one.
bool _openingVerification = false;

/// What a tap on the band, or on the profile's row, does (owner, 12 Nov 2026: «when the user press to check the app
/// verification you have to go to the page directly, not another page to press on»): opens the centre's verification
/// page for the store in the browser, directly ([sbcVerificationUri] finds it; its fallback is the seal page, as it
/// always was). [find] is a test's own, so no network is asked.
Future<void> openSbcVerification(BuildContext context, {Future<Uri> Function()? find}) async {
  if (_openingVerification) return;
  _openingVerification = true;
  try {
    final Uri page = await (find ?? sbcVerificationUri)();
    if (!context.mounted) return;
    await openExternalUri(context, page, failureMessage: 'تعذر فتح صفحة التوثيق');
  } finally {
    _openingVerification = false;
  }
}

/// The Saudi Business Center's «متجر موثّق» badge, on every screen — the app's answer to the frame the
/// site fixes to a corner of every page (owner, 10 Nov 2026: "add a badge that is on top of all the
/// screens that says verified, like the site now").
///
/// ## A strip under the screen, not a badge floating over it
///
/// The site's badge floats at the bottom-left and the footer leaves the end of every page clear of it.
/// The app's bottom edge is not a page's: the tab bar, the call and chat bars, the offer bar and the
/// floating buttons all live there, and a badge laid over them would cover the one control a screen exists
/// for. So the badge takes a band of its own under the navigator — every route is laid out above it, and
/// nothing is ever under it. Each screen's `MediaQuery` is told so: its height is the room it really has,
/// and the system bar's inset, which the band now covers, is not given to it twice.
///
/// ## What it is
///
/// Our own widget, not the centre's frame. A frame is a web view in every screen of an app that targets
/// mid-range Android phones, and it asks the centre's server for 80–110 KB on every open, which the
/// privacy policy covers for the tap that opens the page today and not for every launch. A tap on the
/// band opens the same page the profile row does ([openSbcVerification]) — the centre's own verification
/// page for the store, directly, with the seal page's badge and card only as the fallback — so the claim is
/// the centre's to confirm, not ours. The seal page is read for that link when somebody taps, never at launch.
///
/// ## When it is not there
///
/// * **Until the launch has landed.** The first frame of the splash route is the OS launch screen's last
///   frame, to the pixel, and a band at the bottom of it would break that. The band is [held] from the
///   start, [SplashPage] lets it go once the destination is up, and [restartApp] holds it again for the
///   rebirth after a sign-in or sign-out.
/// * **While the keyboard is up.** The keyboard has the bottom of the screen, and a form that is being
///   typed into needs every pixel above it. It comes back with the keyboard gone.
class SealFrame extends StatelessWidget {
  const SealFrame({super.key, required this.child, this.onOpen});

  /// The navigator: every route of the app.
  final Widget child;

  /// What a tap on the band does. Null opens the centre's page, which is the only thing the app does with
  /// it; a test passes its own so no browser is needed.
  final Future<void> Function()? onOpen;

  /// Whether the band is held back. True at launch; see the class comment for who lets it go.
  static final ValueNotifier<bool> held = ValueNotifier<bool>(true);

  /// The band's height above the system's bottom inset, which it covers as well.
  static const double stripHeight = 30;

  /// How long it takes to come in or go out.
  static const Duration slide = Duration(milliseconds: 200);

  Future<void> _openCentre(BuildContext context) {
    // The toast of a page that did not open needs an `Overlay`, and this widget sits above the navigator's.
    final BuildContext toastContext =
        PushService.instance.navigatorKey.currentState?.overlay?.context ?? context;
    return openSbcVerification(toastContext);
  }

  @override
  Widget build(BuildContext context) {
    final MediaQueryData mq = MediaQuery.of(context);
    final bool typing = mq.viewInsets.bottom > 0;
    return ValueListenableBuilder<bool>(
      valueListenable: held,
      child: child,
      builder: (BuildContext context, bool isHeld, Widget? page) {
        final bool show = !isHeld && !typing;
        return TweenAnimationBuilder<double>(
          tween: Tween<double>(end: show ? 1 : 0),
          // Instant when the keyboard is what moved it: the keyboard is already resizing the screen, and a
          // band that also slid would be subtracted from the screen twice for as long as it took.
          duration: typing ? Duration.zero : slide,
          curve: Curves.easeOutCubic,
          builder: (BuildContext context, double t, Widget? _) {
            final double bottomInset = mq.padding.bottom;
            final double band = t * (stripHeight + bottomInset);
            // The same Column in every state, with the navigator at the same place in it, so showing and
            // hiding the band does not reparent it. A keyed navigator (this app's is, by PushService) would
            // survive a reparent with its screens intact; the structure keeps it from having to.
            return Column(
              children: <Widget>[
                Expanded(
                  child: MediaQuery(
                    data: mq.copyWith(
                      size: Size(mq.size.width, mq.size.height - band),
                      padding: mq.padding.copyWith(bottom: mq.padding.bottom * (1 - t)),
                      viewPadding: mq.viewPadding.copyWith(bottom: mq.viewPadding.bottom * (1 - t)),
                    ),
                    child: page!,
                  ),
                ),
                if (t > 0)
                  SizedBox(
                    height: band,
                    child: ClipRect(
                      child: OverflowBox(
                        alignment: Alignment.topCenter,
                        minHeight: 0,
                        maxHeight: stripHeight + bottomInset,
                        child: _Strip(
                          bottomInset: bottomInset,
                          onTap: onOpen ?? () => _openCentre(context),
                        ),
                      ),
                    ),
                  ),
              ],
            );
          },
        );
      },
    );
  }
}

class _Strip extends StatelessWidget {
  const _Strip({required this.bottomInset, required this.onTap});

  final double bottomInset;
  final Future<void> Function() onTap;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      container: true,
      button: true,
      // On this node and not left to the InkWell below, because everything under it is excluded from the
      // semantics tree (the words are read once, from the label): a node that is a button and cannot be
      // activated is what a screen reader would otherwise have been given.
      onTap: () => onTap(),
      label: '$sbcSealTitle، $sbcSealLine',
      hint: 'يفتح صفحة التوثيق',
      child: ExcludeSemantics(
        child: Material(
          color: AppTheme.surface,
          child: InkWell(
            onTap: onTap,
            child: Container(
              height: SealFrame.stripHeight + bottomInset,
              padding: EdgeInsets.only(bottom: bottomInset, left: 12, right: 12),
              alignment: Alignment.center,
              decoration: BoxDecoration(
                border: Border(top: BorderSide(color: AppTheme.divider)),
              ),
              // A larger system font must not push the line off a narrow phone: it shrinks to fit, and its
              // own growth stops short of where it would no longer fit the band.
              child: MediaQuery.withClampedTextScaling(
                maxScaleFactor: 1.15,
                child: FittedBox(
                  fit: BoxFit.scaleDown,
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: <Widget>[
                      Icon(Icons.verified, size: 16, color: AppTheme.accent),
                      const SizedBox(width: 6),
                      Text(
                        sbcSealTitle,
                        style: TextStyle(
                          fontSize: 12,
                          height: 1.3,
                          fontWeight: FontWeight.w700,
                          color: AppTheme.accent,
                        ),
                      ),
                      const Text(
                        '  ·  ',
                        style: TextStyle(fontSize: 12, height: 1.3, color: AppTheme.textFaint),
                      ),
                      const Text(
                        sbcSealLine,
                        style: TextStyle(fontSize: 11.5, height: 1.3, color: AppTheme.textSecondary),
                      ),
                      const Text(
                        '  ·  ',
                        style: TextStyle(fontSize: 12, height: 1.3, color: AppTheme.textFaint),
                      ),
                      // The hint is the one part that says "press me": the accent colour and an underline,
                      // as a link reads, and a chevron after it.
                      Text(
                        sbcSealTapHint,
                        style: TextStyle(
                          fontSize: 12,
                          height: 1.3,
                          fontWeight: FontWeight.w700,
                          color: AppTheme.accent,
                          decoration: TextDecoration.underline,
                          decorationColor: AppTheme.accent,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
