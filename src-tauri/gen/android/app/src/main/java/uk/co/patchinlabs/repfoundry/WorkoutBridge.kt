package uk.co.patchinlabs.repfoundry

import android.Manifest
import android.app.Activity
import android.os.Build
import android.webkit.JavascriptInterface
import androidx.core.app.ActivityCompat
import org.json.JSONObject

/**
 * What the web app sees as `window.RepFoundryNative` (see src/workoutNotification.ts). Calls arrive on a background
 * thread; asking for permission is handed to the UI thread.
 */
class WorkoutBridge(private val activity: Activity) {
  @JavascriptInterface
  fun showWorkout(state: String) {
    val json = runCatching { JSONObject(state) }.getOrNull() ?: return
    // Android 13+ needs permission to post notifications. Ask once a workout is running, when it's clear why.
    if (!WorkoutNotification.canNotify(activity) && Build.VERSION.SDK_INT >= 33 && !asked) {
      asked = true
      activity.runOnUiThread {
        ActivityCompat.requestPermissions(activity, arrayOf(Manifest.permission.POST_NOTIFICATIONS), PERMISSION_REQUEST)
      }
    }
    WorkoutNotification.show(activity, json, fromApp = true)
  }

  @JavascriptInterface
  fun clearWorkout() {
    WorkoutNotification.clear(activity)
  }

  companion object {
    const val PERMISSION_REQUEST = 4201
    /** Once per app launch, so a "no" isn't asked again on every set. */
    @Volatile private var asked = false
  }
}
