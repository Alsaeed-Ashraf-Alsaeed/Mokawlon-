package com.mokawlon78.real_state

import android.app.NotificationChannel
import android.app.NotificationManager
import android.os.Build
import android.os.Bundle
import io.flutter.embedding.android.FlutterActivity

class MainActivity : FlutterActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        createDefaultNotificationChannel()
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
    }
}
