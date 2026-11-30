package uk.co.patchinlabs.repfoundry

import android.os.Bundle
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge
import java.lang.ref.WeakReference

class MainActivity : TauriActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
  }

  // The workout notification: the web app drives it through `window.RepFoundryNative`, and is told when the
  // notification logs a set.
  override fun onWebViewCreate(webView: WebView) {
    webView.addJavascriptInterface(WorkoutBridge(this), "RepFoundryNative")
    WorkoutNotification.webView = WeakReference(webView)
  }

  override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
    super.onRequestPermissionsResult(requestCode, permissions, grantResults)
    // Permission just granted: show the notification for the workout that asked for it.
    if (requestCode == WorkoutBridge.PERMISSION_REQUEST && WorkoutNotification.canNotify(this)) {
      WorkoutNotification.load(this)?.let { WorkoutNotification.show(this, it, fromApp = true) }
    }
  }
}
