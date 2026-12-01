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
