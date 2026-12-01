package uk.co.patchinlabs.repfoundry

import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat

/**
 * Keeps the workout notification pinned while a workout runs. An ordinary "ongoing" notification can be swiped away
 * on Android 14 and later and is sorted into the quiet section; one owned by a foreground service stays until the
 * workout ends. The service does no work of its own: it only holds the notification.
 *
 * It must never take the app down with it:
 * - It always calls startForeground first, even when there's nothing to show, because Android kills an app whose
 *   service was started with startForegroundService and stops without doing so.
 * - It isn't sticky. Android may stop the app in the background; restarting a foreground service from there isn't
 *   allowed on recent Android, and the restart crashed the app over and over. The notification comes back when the
 *   app is next opened (Today and the workout page restore it).
 * - Any failure is logged and the service stops; the notification is a convenience, never worth a crash.
 */
class WorkoutService : Service() {
  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    try {
      WorkoutNotification.ensureChannel(this)
      val state = WorkoutNotification.load(this)
      val notification = if (state != null && WorkoutNotification.canNotify(this)) {
        WorkoutNotification.build(this, state, null)
      } else {
        NotificationCompat.Builder(this, WorkoutNotification.CHANNEL_ID)
          .setSmallIcon(R.drawable.ic_stat_workout)
          .setContentTitle("Workout")
          .setSilent(true)
          .build()
      }
      ServiceCompat.startForeground(
        this, WorkoutNotification.NOTIFICATION_ID, notification,
        if (Build.VERSION.SDK_INT >= 34) ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE else 0,
      )
      if (state == null || !WorkoutNotification.canNotify(this)) stopSelf()
    } catch (e: Exception) {
      Log.w(TAG, "Couldn't pin the workout notification", e)
      stopSelf()
    }
    return START_NOT_STICKY
  }

  companion object {
    private const val TAG = "WorkoutService"
  }
}
