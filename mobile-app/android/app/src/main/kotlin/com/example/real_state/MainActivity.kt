package com.mokawlon78.real_state

import android.app.ActivityManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.os.Build
import android.os.Bundle
import android.view.View
import android.view.ViewGroup
import android.window.SplashScreenView
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import java.lang.reflect.Proxy

class MainActivity : FlutterActivity() {

    /**
     * Whether nothing of the OS launch screen is left over Flutter. `SplashPage`
     * asks ([LAUNCH_CHANNEL], `awaitGone`) and stays on its lockup until it is.
     *
     * True from the start below Android 12, whose launch screen goes with
     * Flutter's first frame, and for an activity re-created from saved state:
     * that one opens on no launch screen, or on a snapshot of its last screen,
     * and is never handed one, so nothing would ever answer.
     */
    private var launchScreenGone = false

    /** Whether Flutter still draws the launch screen's own bare ground under it: until `SplashPage` starts to move. */
    private var flutterOnItsLockup = true

    /** The launch screen the system handed over (a `SplashScreenView`), until it is removed. */
    private var launchScreen: View? = null

    /** `awaitGone` calls not answered yet. */
    private val waitingForLaunchScreen = mutableListOf<MethodChannel.Result>()

    override fun onCreate(savedInstanceState: Bundle?) {
        launchScreenGone = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || savedInstanceState != null
        super.onCreate(savedInstanceState)
        removeLaunchScreenWithoutItsFade()
        createDefaultNotificationChannel()
        disableMapboxTelemetry()
    }

    /**
     * Takes the Android 12+ launch screen away in one frame, over Flutter's
     * identical first frame, and only then lets `SplashPage` move.
     *
     * The system's default exit fades the icon out first and reveals the app
     * after it. In between, neither layer shows the lockup, and the owner saw
     * that as a second splash (12 Nov 2026: «there are two splash screens one
     * after the other»). So this activity takes the launch screen over (the
     * exit listener) and removes it itself. The launch screen is the ground
     * colour alone (its icon, `res/drawable/splash_blank.xml`, draws nothing)
     * and so is Flutter's first frame, so removing the launch screen over it
     * shows nothing, provided three things hold. The first two were
     * measured false on Small_Phone (API 36, debug build, three cold starts,
     * logcat marks and the recorder's clock on every frame, 12 Nov 2026):
     *
     * 1. Flutter must still be on that frame. It was not: `SplashPage` went on
     *    to the first page 1.2 to 1.9 s before the system handed the launch
     *    screen over, so what it did played under the launch screen, and its
     *    removal cut straight to a finished page. Now `SplashPage` waits for
     *    [launchScreenGone] ([LAUNCH_CHANNEL]) before it moves.
     * 2. Nothing between the two may show bare green. It did, for 38 to 88 ms
     *    in every run: the icon was animated then, and an animated icon lives
     *    on a surface of its own (a SurfaceView), which went a frame or two
     *    before the launch screen's green did. So the launch screen's green is
     *    cleared before its first frame is drawn here ([clearsTheGround]):
     *    from then on, any frame without the icon shows Flutter's picture.
     * 3. Nothing may show bare green when the system hands its launch screen
     *    over, either. On the phone lane's emulator (5556: API 36, signed in,
     *    debug build) one 18 ms frame of it still showed in 2 of 6 cold starts
     *    of 977f1032, about 0.1 s after the app was displayed: when the system
     *    moves an animated icon's surface out of its own launch window into
     *    this one (owner, 13 Nov 2026: «splash bg is flickering this is bad»).
     *    A still icon showed none in 6; the icon is now blank, with nothing to
     *    move, and nothing standing still either (the owner wants the splash's
     *    people to appear already moving, which `SplashPage` draws). With no
     *    animation to land, the launch screen goes as soon as it is handed
     *    over.
     *
     * `remove()` puts back the system bar colours from before Dart ran.
     * `updateSystemUiOverlays()` re-applies `SplashPage`'s, as the embedding's
     * own note on this API says to do.
     *
     * If `SplashPage` stops waiting before the launch screen is handed over
     * (its bound), it says so (`leaving`), the green is kept, and the launch
     * screen is removed as soon as it comes, over wherever the splash is.
     */
    private fun removeLaunchScreenWithoutItsFade() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return
        // The system adds the launch screen it hands over to this window's
        // decor view, and draws it on the next frame: cleared here, it is never
        // drawn green over Flutter's first frame.
        (window.decorView as? ViewGroup)?.setOnHierarchyChangeListener(object : ViewGroup.OnHierarchyChangeListener {
            override fun onChildViewAdded(parent: View, child: View) {
                if (child !is SplashScreenView) return
                (parent as? ViewGroup)?.setOnHierarchyChangeListener(null)
                clearsTheGround(child)
            }

            override fun onChildViewRemoved(parent: View, child: View) {}
        })
        splashScreen.setOnExitAnimationListener { view ->
            launchScreen = view
            // The icon draws nothing: nothing to let land, so it goes now.
            removeLaunchScreen()
        }
    }

    /**
     * Clears the launch screen's green, so what shows is Flutter's identical
     * first frame. Only while Flutter is on that frame: over anything else,
     * the green is what hides it until the launch screen goes.
     */
    private fun clearsTheGround(view: View) {
        if (flutterOnItsLockup) view.background = null
    }

    /**
     * Removes the launch screen, if one is held, and answers every `awaitGone`.
     * If its green is still there (it was handed over without passing
     * [clearsTheGround]) and Flutter is on its first frame, the green goes
     * first and the icon [SETTLE_MS] later, so the frame between them is
     * Flutter's picture.
     */
    private fun removeLaunchScreen() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return
        val view = launchScreen as? SplashScreenView ?: return
        if (flutterOnItsLockup && view.background != null) {
            clearsTheGround(view)
            view.postDelayed({ removeLaunchScreen() }, SETTLE_MS)
            return
        }
        launchScreen = null
        view.remove()
        updateSystemUiOverlays()
        launchScreenGone = true
        waitingForLaunchScreen.forEach { it.success(true) }
        waitingForLaunchScreen.clear()
    }

    /**
     * Turns off the Maps SDK's event collection, which is on by default.
     *
     * Mapbox ships the same SDK on both stores and its privacy manifest spells
     * out what the events carry: precise location, coarse location, a user id
     * and product interaction. None of that is otherwise true of this app —
     * `AndroidManifest.xml` requests no location permission at all, and the
     * Play Data safety form is answered accordingly. Adding the map turned on
     * collection underneath that answer, where nobody would look for it.
     *
     * So the SDK is opted out rather than the declaration widened. It costs
     * this app nothing: the telemetry is Mapbox's own analytics and no screen
     * here reads it.
     *
     * Reached by reflection on purpose. `com.mapbox.common` arrives as a
     * transitive dependency of `mapbox_maps_flutter` and is not on this
     * module's compile classpath, so naming the type directly would mean
     * adding Mapbox's private maven repo and pinning a version that the plugin
     * already owns — a lot of build surface for an opt-out that is allowed to
     * fail. See the catch below.
     *
     * `AppDelegate.swift` does the same on iOS through `MGLMapboxMetricsEnabled`.
     * Called before any map exists: the first `MapWidget` is several screens in,
     * and the SDK reads this state when its events service starts.
     */
    private fun disableMapboxTelemetry() {
        try {
            val utils = Class.forName("com.mapbox.common.TelemetryUtils")
            val callback = Class.forName("com.mapbox.common.TelemetryUtilsResponseCallback")
            // The callback is required by the signature and there is no
            // overload without it; nothing here needs the result, so it is a
            // no-op proxy rather than a listener.
            val noop = Proxy.newProxyInstance(
                callback.classLoader,
                arrayOf(callback),
            ) { _, _, _ -> null }
            utils.getMethod("setEventsCollectionState", Boolean::class.java, callback)
                .invoke(null, false, noop)
        } catch (_: Throwable) {
            // Best effort by design: never let an analytics opt-out be the
            // thing that stops the app launching. If this silently stops
            // working the map still works and the privacy note above is the
            // thing that has gone stale — re-check it against the SDK.
        }
    }

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, DEVICE_CHANNEL)
            .setMethodCallHandler { call, result ->
                when (call.method) {
                    "glEsVersion" -> result.success(glEsVersion())
                    else -> result.notImplemented()
                }
            }
        // `SplashPage`'s side of the launch screen: it asks whether the launch
        // screen is gone and moves only then, and says when it moves.
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, LAUNCH_CHANNEL)
            .setMethodCallHandler { call, result ->
                when (call.method) {
                    "awaitGone" ->
                        if (launchScreenGone) result.success(true) else waitingForLaunchScreen.add(result)
                    "leaving" -> {
                        // Flutter's picture is about to change: a launch
                        // screen still held goes now.
                        flutterOnItsLockup = false
                        waitingForLaunchScreen.forEach { it.success(false) }
                        waitingForLaunchScreen.clear()
                        removeLaunchScreen()
                        result.success(null)
                    }
                    else -> result.notImplemented()
                }
            }
    }

    /**
     * The OpenGL ES version this device reports, as the packed integer Android
     * uses: 0x00030000 is ES 3.0, 0x00020000 is ES 2.0.
     *
     * The Mapbox Maps SDK needs ES 3.0 and declares it as a required
     * `uses-feature`. AndroidManifest.xml overrides that to `required="false"`
     * so Play keeps listing the app for older hardware — see the comment there
     * — which makes this the check that stops such a device from ever building
     * a MapWidget. Read once at startup by `MapsConfig.detectGraphics`.
     */
    private fun glEsVersion(): Int {
        val manager = getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
        return manager?.deviceConfigurationInfo?.reqGlEsVersion ?: 0
    }

    /**
     * Creates the channel every push from this app is delivered on.
     *
     * Three things have to agree or notifications are accepted by the device
     * and never shown:
     *
     *  - this id,
     *  - `com.google.firebase.messaging.default_notification_channel_id` in
     *    AndroidManifest.xml,
     *  - the `channelId` sent by `pushToUser` in backend/functions/index.js.
     *
     * Declaring the channel in the manifest does not create it; only this does.
     * Without it, Android 8+ drops a message whose channel is unknown into a
     * generic "Miscellaneous" channel the user never chose, which is also the
     * channel they are most likely to have muted.
     *
     * Creating a channel that already exists is a no-op, so this is safe to run
     * on every launch. Note that the *name* below is only read the first time —
     * once a channel exists, its user-visible name and importance belong to the
     * user, and the app cannot raise them again.
     */
    private fun createDefaultNotificationChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return

        val channel = NotificationChannel(
            DEFAULT_CHANNEL_ID,
            "إشعارات مقاولون",
            NotificationManager.IMPORTANCE_HIGH,
        ).apply {
            description = "تنبيهات العروض والرسائل وتحديثات المشاريع"
        }

        val manager = getSystemService(NotificationManager::class.java)
        manager?.createNotificationChannel(channel)
    }

    private companion object {
        const val DEFAULT_CHANNEL_ID = "mokawlon_default"

        /** Must match `MapsConfig._deviceChannel`. */
        const val DEVICE_CHANNEL = "mokawlon/device"

        /** Must match `launchScreenChannel` in `splash_page.dart`. */
        const val LAUNCH_CHANNEL = "mokawlon/launch"

        /** From clearing the green to removing the icon: room for the frame without the green to reach the screen. */
        const val SETTLE_MS = 100L
    }
}
