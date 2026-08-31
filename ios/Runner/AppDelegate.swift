import Flutter
import UIKit
import UserNotifications

@main
@objc class AppDelegate: FlutterAppDelegate, FlutterImplicitEngineDelegate {
  override func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
  ) -> Bool {
    observeForegroundToClearBadge()
    return super.application(application, didFinishLaunchingWithOptions: launchOptions)
  }

  func didInitializeImplicitFlutterEngine(_ engineBridge: FlutterImplicitEngineBridge) {
    GeneratedPluginRegistrant.register(with: engineBridge.pluginRegistry)
  }

  // MARK: - Icon badge

  /// Clears the icon badge every time the app comes to the foreground.
  ///
  /// iOS *sets* the badge to whatever an APNs payload carries; it never counts
  /// anything and never decrements. `pushToUser` in functions/index.js used to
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
  /// an aggregation read per push on the most expensive path in the app, and
  /// the in-app bell already carries the real count from a listener that is
  /// paid for anyway (see `NotificationsFirestore.watchUnreadCount`). Zero is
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
