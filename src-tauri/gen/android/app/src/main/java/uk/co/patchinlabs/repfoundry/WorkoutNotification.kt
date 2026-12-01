package uk.co.patchinlabs.repfoundry

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.text.format.DateFormat
import android.webkit.WebView
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.RemoteInput
import androidx.core.content.ContextCompat
import org.json.JSONObject
import java.lang.ref.WeakReference
import java.util.Date

/**
 * The "workout in progress" notification. The web app hands over the workout's state (see src/workoutNotification.ts):
 * the server and session token, the exercise sets go to and its last set. The notification's buttons log sets
 * straight to the server from WorkoutActionReceiver, so they work even when Android has closed the app.
 *
 * The state is kept in this app's private SharedPreferences, so a button tap still has it after the app is gone.
 * WorkoutService owns the notification while a workout runs, so it can't be swiped away.
 */
object WorkoutNotification {
  // Default importance (shown with other notifications, not folded into the quiet ones); each update is silent.
  // A new id: an existing channel's importance can't be raised.
  const val CHANNEL_ID = "workout_live"
  private const val OLD_CHANNEL_ID = "workout"
  const val NOTIFICATION_ID = 1
  const val ACTION_REPEAT = "uk.co.patchinlabs.repfoundry.LOG_REPEAT"
  const val ACTION_CUSTOM = "uk.co.patchinlabs.repfoundry.LOG_CUSTOM"
  const val INPUT_KEY = "set"
  private const val PREFS = "workout_notification"
  private const val STATE_KEY = "state"

  /** The open webview, told when a set is logged from the notification so the workout page can reload. */
  @Volatile var webView: WeakReference<WebView>? = null

  fun save(context: Context, state: JSONObject) {
    prefs(context).edit().putString(STATE_KEY, state.toString()).apply()
  }

  fun load(context: Context): JSONObject? =
    prefs(context).getString(STATE_KEY, null)?.let { runCatching { JSONObject(it) }.getOrNull() }

  /**
   * Saves the state and shows (or updates) the notification. `status` replaces the usual text, e.g. "Logged …".
   * From the app (`fromApp`), also starts WorkoutService to pin it; Android only allows that while the app is in
   * front, and a notification button updates the already pinned notification.
   */
  fun show(context: Context, state: JSONObject, status: String? = null, fromApp: Boolean = false) {
    save(context, state)
    if (!canNotify(context)) return
    ensureChannel(context)
    if (fromApp) {
      runCatching { ContextCompat.startForegroundService(context, Intent(context, WorkoutService::class.java)) }
    }
    // Permission can be withdrawn at any moment; a missed update is fine, a crash isn't.
    runCatching { NotificationManagerCompat.from(context).notify(NOTIFICATION_ID, build(context, state, status)) }
  }

  fun clear(context: Context) {
    prefs(context).edit().remove(STATE_KEY).apply()
    runCatching { context.stopService(Intent(context, WorkoutService::class.java)) }
    runCatching { NotificationManagerCompat.from(context).cancel(NOTIFICATION_ID) }
  }

  fun canNotify(context: Context): Boolean =
    Build.VERSION.SDK_INT < 33 ||
      ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED

  /** Lets an open workout page know a set was logged here. */
  fun tellWebView() {
    val view = webView?.get() ?: return
    Handler(Looper.getMainLooper()).post {
      view.evaluateJavascript("window.dispatchEvent(new Event('repfoundry:set-logged'))", null)
    }
  }

  /** 41.0 → "41", 42.5 → "42.5". */
  fun formatWeight(weight: Double): String =
    if (weight % 1.0 == 0.0) weight.toLong().toString() else "%.2f".format(weight).trimEnd('0').trimEnd('.')

  fun build(context: Context, state: JSONObject, status: String?): android.app.Notification {
    ensureChannel(context)
    val unit = state.optString("unit", "kg")
    val exerciseName = state.optString("exerciseName").takeIf { state.has("exerciseName") && !state.isNull("exerciseName") }
    val hasExercise = state.has("exerciseId") && !state.isNull("exerciseId")
    val last = state.optJSONObject("last")

    val workoutName = state.optString("workoutName", "Workout")
    val setNumber = state.optInt("setNumber", 1)
    val exerciseSets = state.optInt("exerciseSets", 0)
    val workoutSets = state.optInt("workoutSets", 0)
    val exerciseCount = state.optInt("exerciseCount", 0)
    fun sets(n: Int) = if (n == 1) "1 set" else "$n sets"
    // The start time, in the phone's 12- or 24-hour style. (Not Android's running timer in the header: unlabelled,
    // "06:06" read like the time of day.)
    val startedText = DateFormat.getTimeFormat(context).format(Date(state.optLong("startedAt", System.currentTimeMillis())))
    val lastText = last?.let { "${formatWeight(it.getDouble("weight"))} $unit × ${it.getInt("reps")}" }

    // Title: what you're on. Collapsed line: the last set and how many are done. Expanded: the workout as a whole too.
    val title = if (hasExercise) "$exerciseName · set $setNumber" else workoutName
    val summary = when {
      !hasExercise -> "Add an exercise in the app to log sets from here"
      lastText == null -> "No sets yet"
      else -> "Last $lastText · ${sets(exerciseSets)} done"
    }
    val firstLine = status ?: when {
      !hasExercise -> summary
      lastText == null -> "No sets on this exercise yet"
      else -> "Last set: $lastText"
    }
    val details = buildList {
      add(firstLine)
      if (hasExercise) add("$exerciseName: ${sets(exerciseSets)} done")
      add("$workoutName: ${sets(workoutSets)} across ${if (exerciseCount == 1) "1 exercise" else "$exerciseCount exercises"}, started $startedText")
    }.joinToString("\n")

    val open = PendingIntent.getActivity(
      context, 0,
      Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )

    val builder = NotificationCompat.Builder(context, CHANNEL_ID)
      .setSmallIcon(R.drawable.ic_stat_workout)
      .setColor(0xFFC44900.toInt())
      .setContentTitle(title)
      .setContentText(status ?: summary)
      .setSubText(if (hasExercise) workoutName else null)
      .setStyle(NotificationCompat.BigTextStyle().bigText(details))
      .setShowWhen(false)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setSilent(true)
      .setCategory(NotificationCompat.CATEGORY_WORKOUT)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setContentIntent(open)
      // Not an Android 16 "live update" (promoted ongoing): those leave out reply buttons, so "Different…" vanished.
      .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)

    if (hasExercise) {
      if (last != null) {
        val repeat = PendingIntent.getBroadcast(
          context, 1,
          Intent(context, WorkoutActionReceiver::class.java).setAction(ACTION_REPEAT),
          PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        // Short enough to fit the first button's third of the width ("Log 32 × 12 again" was cut off).
        builder.addAction(0, "Repeat ${formatWeight(last.getDouble("weight"))}×${last.getInt("reps")}", repeat)
      }
      // A reply box needs a mutable PendingIntent: Android writes the typed text into its intent.
      val custom = PendingIntent.getBroadcast(
        context, 2,
        Intent(context, WorkoutActionReceiver::class.java).setAction(ACTION_CUSTOM),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE,
      )
      val input = RemoteInput.Builder(INPUT_KEY)
        .setLabel(if (last != null) "e.g. 42.5x10, or just 10 for reps" else "Weight x reps, e.g. 42.5x10")
        .build()
      builder.addAction(
        NotificationCompat.Action.Builder(0, "Different…", custom).addRemoteInput(input).setAllowGeneratedReplies(false).build(),
      )
    }
    builder.addAction(0, "Open", open)
    return builder.build()
  }

  fun ensureChannel(context: Context) {
    if (Build.VERSION.SDK_INT < 26) return
    val manager = context.getSystemService(NotificationManager::class.java)
    if (manager.getNotificationChannel(CHANNEL_ID) != null) return
    manager.deleteNotificationChannel(OLD_CHANNEL_ID)
    manager.createNotificationChannel(
      NotificationChannel(CHANNEL_ID, "Workout in progress", NotificationManager.IMPORTANCE_DEFAULT).apply {
        setSound(null, null)
        enableVibration(false)
        description = "Log sets from the notification while a workout is running"
        setShowBadge(false)
      },
    )
  }

  private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
}
