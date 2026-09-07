package com.mokawlon78.real_state

import android.app.ActivityManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.os.Build
import android.os.Bundle
import com.mapbox.common.TelemetryUtils
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        createDefaultNotificationChannel()
        disableMapboxTelemetry()
    }

    /**
     * Turns off the Maps SDK's event collection, which is on by default.
     *
     * `MapboxCommon`'s privacy manifest declares that the SDK collects precise
     * location, coarse location, a user id and product interaction. None of
     * that is true of this app otherwise: it asks for no location permission
     * at all, the Podfile drops `AdIdSupport` from Analytics so the ad
     * identifier is absent from the binary, `PrivacyInfo.xcprivacy` sets
     * `NSPrivacyTracking` to false, and the App Store privacy answers say the
     * same. Adding the map re-introduced collection underneath all of those
     * declarations, where nobody would look for it.
     *
     * So the SDK is opted out rather than the declarations widened. Turning it
     * off costs this app nothing — the telemetry is Mapbox's analytics, not a
     * thing any screen here reads — and keeps the three statements above true
     * at the binary level, which is where a reviewer checks them.
     *
     * `AppDelegate.swift` does the same on iOS through `MGLMapboxMetricsEnabled`.
     * Called before any map exists: the first `MapWidget` is several screens in,
     * and the SDK reads this state when its events service starts.
     */
    private fun disableMapboxTelemetry() {
        try {
            TelemetryUtils.setEventsCollectionState(false) {}
        } catch (_: Throwable) {
            // Never let an analytics opt-out be the thing that stops the app
            // launching. If the SDK moved this API the map still works; the
            // privacy note above is then stale and wants re-checking.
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
     *  - the `channelId` sent by `pushToUser` in functions/index.js.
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
