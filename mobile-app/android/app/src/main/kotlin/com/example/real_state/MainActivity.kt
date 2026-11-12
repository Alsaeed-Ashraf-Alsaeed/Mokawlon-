package com.mokawlon78.real_state

import android.app.ActivityManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import java.lang.reflect.Proxy

class MainActivity : FlutterActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        removeLaunchScreenWithoutItsFade()
        createDefaultNotificationChannel()
        disableMapboxTelemetry()
    }

    /**
     * Takes the Android 12+ launch screen away in one frame, instead of the
     * system's default exit.
     *
     * The default exit fades the icon out first and reveals the app after it.
     * In between, neither layer shows the lockup, and the owner saw that as a
     * second splash (12 Nov 2026: «there are two splash screens one after the
     * other»). Recorded on an Android 14 phone at 10 frames a second, the
     * lockup went to about 15%, then (once `SplashPage.precacheLockup` put the
     * artwork in Flutter's first frame) to about 35%, over three frames, on a
     * green ground that never changed.
     *
     * Flutter holds this window until its first frame is drawn
     * (`delayFirstAndroidViewDraw`), and that frame is the lockup to the pixel,
     * in the same place. So the screen removed here is the same picture as the
     * one under it, and removing it at once shows nothing.
     *
     * `remove()` puts back the system bar colours from before Dart ran.
     * `updateSystemUiOverlays()` re-applies `SplashPage`'s, as the embedding's
     * own note on this API says to do.
     *
     * The cost, measured on 7 Nov when this listener played a fade: the
     * callback runs on the main thread, and on a busy debug build it arrived
     * 1.6 s after `SplashPage` first built. Then, `SplashPage` was a 1.85 s
     * animation and the delay hid most of it. Now `SplashPage` is the same
     * still, so a late callback only keeps the same picture up longer. If it
     * comes after the route has gone on, the screen cuts to the destination
     * instead of fading. Neither is a second splash.
     */
    private fun removeLaunchScreenWithoutItsFade() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return
        splashScreen.setOnExitAnimationListener { view ->
            // Only once the icon's own animation has landed. Its last frame is
            // the lockup at SplashPage's size, so a removal before that would
            // snap a larger lockup to the smaller one. The platform reports
            // the start on the uptime clock. The wait is clamped to the
            // animation's own length, so a reading on another clock costs at
            // most that, and never holds the screen beyond it.
            val start = view.iconAnimationStart?.toEpochMilli()
            val length = view.iconAnimationDuration?.toMillis() ?: 0L
            val left = if (start == null) 0L
                else (start + length - SystemClock.uptimeMillis()).coerceIn(0L, length)
            view.postDelayed({
                view.remove()
                updateSystemUiOverlays()
            }, left)
        }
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
    }
}
