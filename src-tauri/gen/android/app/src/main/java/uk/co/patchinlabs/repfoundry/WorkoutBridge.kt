package uk.co.patchinlabs.repfoundry

import android.Manifest
import android.app.Activity
import android.os.Build
import android.webkit.JavascriptInterface
import androidx.core.app.ActivityCompat
import android.util.Log
import org.json.JSONObject

/**
 * What the web app sees as `window.RepFoundryNative` (see src/workoutNotification.ts). Calls arrive on a background
 * thread; asking for permission is handed to the UI thread.
 */
class WorkoutBridge(private val activity: Activity) {
  // An exception thrown here would crash the whole app (these run on WebView's bridge thread), so both methods catch
  // everything: the notification is a convenience, never worth a crash.
  @JavascriptInterface
  fun showWorkout(state: String) = guard {
    val json = runCatching { JSONObject(state) }.getOrNull() ?: return@guard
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
  fun clearWorkout() = guard {
    WorkoutNotification.clear(activity)
  }

  private inline fun guard(block: () -> Unit) {
    try { block() } catch (e: Exception) { Log.w("WorkoutBridge", "Workout notification update failed", e) }
  }

  companion object {
    const val PERMISSION_REQUEST = 4201
    /** Once per app launch, so a "no" isn't asked again on every set. */
    @Volatile private var asked = false
  }
}
