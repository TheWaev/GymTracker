package uk.co.patchinlabs.repfoundry

import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.ServiceCompat

/**
 * Keeps the workout notification pinned while a workout runs. An ordinary "ongoing" notification can be swiped away
 * on Android 14 and later and is sorted into the quiet section; one owned by a foreground service stays until the
 * workout ends. The service does no work of its own: it only holds the notification.
 */
class WorkoutService : Service() {
  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val state = WorkoutNotification.load(this)
    if (state == null || !WorkoutNotification.canNotify(this)) {
      stopSelf()
      return START_NOT_STICKY
    }
    ServiceCompat.startForeground(
      this, WorkoutNotification.NOTIFICATION_ID, WorkoutNotification.build(this, state, null),
      if (Build.VERSION.SDK_INT >= 34) ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE else 0,
    )
    // If Android stops the app, bring the notification back from the saved state.
    return START_STICKY
  }
}
