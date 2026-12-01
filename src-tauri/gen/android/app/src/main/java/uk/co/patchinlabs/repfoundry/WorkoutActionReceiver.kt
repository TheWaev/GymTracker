package uk.co.patchinlabs.repfoundry

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.app.RemoteInput
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/**
 * The notification's "Log … again" and "Different…" buttons. Logs the set with the same request the app's own
 * "Log set" button makes, then updates the notification to say it worked (or why it didn't).
 */
class WorkoutActionReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    try {
      handle(context, intent)
    } catch (e: Exception) {
      // A crash here would take the app down from the notification shade; a failed tap is better.
      android.util.Log.w("WorkoutAction", "Couldn't handle the notification button", e)
    }
  }

  private fun handle(context: Context, intent: Intent) {
    val state = WorkoutNotification.load(context) ?: return
    val last = state.optJSONObject("last")

    val set: Triple<Double, Int, String> = when (intent.action) {
      WorkoutNotification.ACTION_REPEAT -> {
        if (last == null) return
        Triple(last.getDouble("weight"), last.getInt("reps"), last.optString("kind", "working"))
      }
      WorkoutNotification.ACTION_CUSTOM -> {
        val typed = RemoteInput.getResultsFromIntent(intent)?.getCharSequence(WorkoutNotification.INPUT_KEY)?.toString()
        val parsed = typed?.let { parse(it, last?.getDouble("weight")) }
        if (parsed == null) {
          // Re-showing the notification also stops the reply box's spinner.
          WorkoutNotification.show(context, state, "Couldn't read \"${typed ?: ""}\". Type it like 42.5x10.")
          return
        }
        Triple(parsed.first, parsed.second, last?.optString("kind", "working") ?: "working")
      }
      else -> return
    }

    // Network work can't run on the main thread: keep the receiver alive while a background thread does it.
    val pending = goAsync()
    Thread {
      try {
        val unit = state.optString("unit", "kg")
        val (weight, reps, kind) = set
        val status = try {
          post(state, JSONObject().put("weight", weight).put("reps", reps).put("kind", kind).put("unit", unit))
          state.put("last", JSONObject().put("weight", weight).put("reps", reps).put("kind", kind))
          state.put("exerciseSets", state.optInt("exerciseSets") + 1)
          state.put("workoutSets", state.optInt("workoutSets") + 1)
          if (kind != "warmup") state.put("setNumber", state.optInt("setNumber", 1) + 1)
          WorkoutNotification.tellWebView()
          null
        } catch (e: Unauthorised) {
          // Signed out elsewhere: the notification can't log anything any more.
          WorkoutNotification.clear(context)
          return@Thread
        } catch (e: Exception) {
          "Couldn't log ${WorkoutNotification.formatWeight(weight)} $unit × $reps: ${e.message ?: "no connection"}"
        }
        WorkoutNotification.show(context, state, status ?: "✓ Logged ${WorkoutNotification.formatWeight(weight)} $unit × $reps")
      } catch (e: Exception) {
        android.util.Log.w("WorkoutAction", "Logging a set from the notification failed", e)
      } finally {
        pending.finish()
      }
    }.start()
  }

  private class Unauthorised : Exception()

  private fun post(state: JSONObject, body: JSONObject) {
    val url = URL("${state.getString("server")}/api/exercises/${state.getLong("exerciseId")}/sets")
    val connection = url.openConnection() as HttpURLConnection
    try {
      connection.requestMethod = "POST"
      connection.connectTimeout = 10_000
      connection.readTimeout = 10_000
      connection.doOutput = true
      connection.setRequestProperty("Content-Type", "application/json")
      connection.setRequestProperty("Authorization", "Bearer ${state.getString("token")}")
      connection.outputStream.use { it.write(body.toString().toByteArray()) }
      val code = connection.responseCode
      if (code == 401) throw Unauthorised()
      if (code !in 200..299) {
        val message = connection.errorStream?.bufferedReader()?.use { it.readText() }
          ?.let { runCatching { JSONObject(it).optString("error") }.getOrNull() }
        throw Exception(message?.takeIf { it.isNotBlank() } ?: "server said $code")
      }
    } finally {
      connection.disconnect()
    }
  }

  companion object {
    private val WEIGHT_AND_REPS = Regex("""^\s*(\d+(?:[.,]\d+)?)\s*(?:kg|kgs|lb|lbs)?\s*(?:x|×|\*|\s)\s*(\d+)\s*(?:reps?)?\s*$""", RegexOption.IGNORE_CASE)
    private val REPS_ONLY = Regex("""^\s*(?:x|×)?\s*(\d+)\s*(?:reps?)?\s*$""", RegexOption.IGNORE_CASE)

    /** "42.5x10", "42,5 × 10", "42.5kg 10" → weight and reps. "10" or "x10" → reps at the last weight. */
    fun parse(text: String, lastWeight: Double?): Pair<Double, Int>? {
      WEIGHT_AND_REPS.matchEntire(text)?.let { m ->
        val weight = m.groupValues[1].replace(',', '.').toDoubleOrNull() ?: return null
        val reps = m.groupValues[2].toIntOrNull() ?: return null
        return if (reps in 1..1000 && weight <= 10_000) weight to reps else null
      }
      REPS_ONLY.matchEntire(text)?.let { m ->
        val reps = m.groupValues[1].toIntOrNull() ?: return null
        return if (lastWeight != null && reps in 1..1000) lastWeight to reps else null
      }
      return null
    }
  }
}
