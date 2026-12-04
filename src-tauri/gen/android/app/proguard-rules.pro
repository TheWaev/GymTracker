# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# If your project uses WebView with JS, uncomment the following
# and specify the fully qualified class name to the JavaScript interface
# class:
#-keepclassmembers class fqcn.of.javascript.interface.for.webview {
#   public *;
#}

# Uncomment this to preserve the line number information for
# debugging stack traces.
#-keepattributes SourceFile,LineNumberTable

# If you keep the line number information, uncomment this to
# hide the original source file name.
#-renamesourcefileattribute SourceFile

# The workout notification's bridge (window.RepFoundryNative): the web app calls these methods by name, and WebView
# only exposes methods that still carry @JavascriptInterface at runtime. Without this, release builds can rename or
# drop them and the notification never appears.
-keepattributes *Annotation*
-keepclassmembers class uk.co.patchinlabs.repfoundry.WorkoutBridge {
    @android.webkit.JavascriptInterface <methods>;
}

# The QR scanner (tauri-plugin-barcode-scanner and Google ML Kit). R8 stripped part of ML Kit's internals that it
# finds at runtime, and opening the scanner crashed release builds with a NullPointerException in
# com.google.android.gms.internal.mlkit_vision_common. Debug builds aren't shrunk, so it only showed in release.
-keep class com.google.mlkit.** { *; }
-keep class com.google.android.gms.internal.mlkit_vision_** { *; }
-keep class app.tauri.barcodescanner.** { *; }

# Tauri and Wry call these from Rust by name (JNI), so release builds must keep them. Tauri writes the same rules to
# proguard-tauri.pro and generated/proguard-wry.pro, but those are generated and git-ignored, and a release build
# once shipped without them: TauriActivity.getPluginManager was stripped and the app crashed with NoSuchMethodError.
# Kept here as well so that can't happen again. scripts/check-android-release.sh checks a built APK or bundle.
-keep class uk.co.patchinlabs.repfoundry.TauriActivity {
  public app.tauri.plugin.PluginManager getPluginManager();
}
-keep class uk.co.patchinlabs.repfoundry.* {
  native <methods>;
}
-keep class uk.co.patchinlabs.repfoundry.WryActivity {
  public <init>(...);
  void setWebView(uk.co.patchinlabs.repfoundry.RustWebView);
  java.lang.Class getAppClass(...);
  int getId();
  java.lang.String getVersion();
  int startActivity(...);
}
-keep class uk.co.patchinlabs.repfoundry.Ipc {
  public <init>(...);
  @android.webkit.JavascriptInterface public <methods>;
}
-keep class uk.co.patchinlabs.repfoundry.RustWebView {
  public <init>(...);
  void loadUrlMainThread(...);
  void loadHTMLMainThread(...);
  void evalScript(...);
  java.lang.String getCookies(java.lang.String);
  void clearAllBrowsingData();
}
-keep class uk.co.patchinlabs.repfoundry.RustWebChromeClient,uk.co.patchinlabs.repfoundry.RustWebViewClient {
  public <init>(...);
}
