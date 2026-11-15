import Flutter
import UIKit
import UserNotifications

@main
@objc class AppDelegate: FlutterAppDelegate, FlutterImplicitEngineDelegate {
  override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
  ) -> Bool {
    disableMapboxTelemetry()
    observeForegroundToClearBadge()
    registerForRemoteNotificationsEarly(application)
    return super.application(application, didFinishLaunchingWithOptions: launchOptions)
  }

  // MARK: - Map telemetry

  /// Turns off the Maps SDK's event collection, which is on by default.
  ///
  /// `MapboxMaps` and `MapboxCommon` ship privacy manifests declaring that they
  /// collect precise location, coarse location, a user id and product
  /// interaction. None of that is true of this app otherwise: it requests no
  /// location permission at all — there is no `NSLocationWhenInUseUsageDescription`
  /// in Info.plist and nothing in `lib/` asks for a position — the Podfile
  /// deliberately drops `AdIdSupport` from Analytics so the advertising
  /// identifier is absent from the binary, `PrivacyInfo.xcprivacy` sets
  /// `NSPrivacyTracking` to false, and the App Store privacy answers agree.
  /// Adding the map re-introduced collection underneath all of those
  /// declarations, where nobody reviewing them would think to look.
  ///
  /// So the SDK is opted out rather than the declarations widened. The
  /// telemetry is Mapbox's own analytics — no screen in this app reads it — so
  /// turning it off costs nothing and keeps those statements true at the
  /// binary level, which is where App Review checks them.
  ///
  /// `MainActivity.kt` does the same on Android via
  /// `TelemetryUtils.setEventsCollectionState`.
  ///
  /// Written straight to `UserDefaults` rather than through an SDK call on
  /// purpose: `EventsManager` reads this key, and it is the only opt-out the
  /// iOS SDK exposes. It registers `true` as a *default* and observes the key
  /// with `.initial`, so an explicit value set here survives that registration
  /// and is delivered the moment the events service starts. Setting it before
  /// `super.application` runs means it is in place well before the first
  /// `MapWidget`, which is several screens into the app.
  private func disableMapboxTelemetry() {
    UserDefaults.standard.set(false, forKey: "MGLMapboxMetricsEnabled")
  }

  func didInitializeImplicitFlutterEngine(_ engineBridge: FlutterImplicitEngineBridge) {
    GeneratedPluginRegistrant.register(with: engineBridge.pluginRegistry)
  }

  // MARK: - APNs registration

  /// Asks APNs for a device token at launch, before anyone signs in.
  ///
  /// This is what decides whether users meet a reCAPTCHA on the way into the
  /// app. Firebase Phone Auth — the SMS channel — proves the request came from
  /// this app by sending a silent push and watching for it. It can only do that
  /// if `FIRAuth` already holds an APNs token, which arrives through
  /// `didRegisterForRemoteNotificationsWithDeviceToken` and is handed over
  /// automatically by Firebase's app-delegate swizzling.
  ///
  /// Nothing registered that early. `PushService.bind` is what calls
  /// `registerForRemoteNotifications`, and it runs from `home_page.dart` — the
  /// screen you reach *after* signing in. So on every fresh install the token
  /// did not exist at the one moment Phone Auth needed it, the SDK fell back to
  /// "verify you are not a robot" in a web view, and uploading the APNs key to
  /// Firebase changed nothing at all. The key was never the missing piece.
  ///
  /// Registering here does **not** prompt anyone. `registerForRemoteNotifications`
  /// only asks APNs for a token; the permission dialog belongs to
  /// `UNUserNotificationCenter.requestAuthorization`, which `PushService` still
  /// owns and still runs at its own moment. A user who later refuses
  /// notifications keeps a token that silent push can use and sees no alerts —
  /// which is exactly the arrangement Phone Auth wants.
  ///
  /// On a simulator this is not a no-op: on an Apple-silicon Mac, iOS 16 and
  /// later, a simulator gets a real development APNs token (seen on iOS 26.5,
  /// 15 Nov 2026), so push can be tested there. Whether Phone Auth's silent
  /// push then spares the reCAPTCHA on a simulator was not checked.
  private func registerForRemoteNotificationsEarly(_ application: UIApplication) {
    application.registerForRemoteNotifications()
  }

  // MARK: - Icon badge

  /// Clears the icon badge every time the app comes to the foreground.
  ///
  /// iOS *sets* the badge to whatever an APNs payload carries; it never counts
  /// anything and never decrements. `pushToUser` in backend/functions/index.js used to
  /// send a hardcoded `badge: 1` on every push, so the first notification an
  /// install ever received left a "1" on the icon — and because nothing in the
  /// app cleared it, it stayed there for the life of that install whether or
  /// not anything was unread.
  ///
  /// That payload no longer sends a badge, which stops it getting worse but
  /// repairs nothing: every device that received a push before the change is
  /// still displaying the stale number, and always will. This is the half that
  /// repairs them.
  ///
  /// Clearing rather than counting is deliberate. A truthful number would cost
  /// a count read per push on the most expensive path in the app, and the
  /// in-app bell already carries the real count, which the inbox asks the API
  /// for anyway (see `NotificationsApi.watchUnreadCount`). Zero is
  /// the one value that is never wrong once the user is looking at the app.
  ///
  /// Observed through `didBecomeActiveNotification` rather than overriding
  /// `applicationDidBecomeActive`: Info.plist declares a
  /// `UIApplicationSceneManifest`, so the app runs the UIScene lifecycle and
  /// the app-delegate callback is not guaranteed to fire. The notification is
  /// posted under both lifecycles.
  private func observeForegroundToClearBadge() {
    NotificationCenter.default.addObserver(
      self,
      selector: #selector(clearBadge),
      name: UIApplication.didBecomeActiveNotification,
      object: nil
    )
  }

  @objc private func clearBadge() {
    if #available(iOS 16.0, *) {
      // The setter on UIApplication is deprecated from iOS 17; this is the
      // replacement, and it is the only one that works with the app in the
      // foreground on recent releases.
      UNUserNotificationCenter.current().setBadgeCount(0)
    } else {
      // Deployment target is iOS 15, so the old path still has to exist.
      UIApplication.shared.applicationIconBadgeNumber = 0
    }
  }
}
