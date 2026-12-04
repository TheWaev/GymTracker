#!/usr/bin/env bash
# Checks a release APK or bundle (.aab) still has the methods that native code and the WebView call by name, which
# R8 would otherwise be free to strip or rename. A build that fails this crashes on the phone; don't upload it.
#   scripts/check-android-release.sh src-tauri/gen/android/app/build/outputs/bundle/universalRelease/app-universal-release.aab
set -euo pipefail
file=${1:?usage: $0 <app.apk|app.aab>}
build_tools=$(ls -d "${ANDROID_HOME:-$HOME/Android/Sdk}"/build-tools/* | sort -V | tail -1)
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
case "$file" in
  *.aab) unzip -q -o "$file" 'base/dex/*.dex' -d "$tmp" ;;
  *.apk) unzip -q -o "$file" '*.dex' -d "$tmp" ;;
  *) echo "Expected an .apk or .aab" >&2; exit 2 ;;
esac
dump=$(for dex in $(find "$tmp" -name '*.dex'); do "$build_tools/dexdump" "$dex"; done)

# class|method: each must exist under its original name.
required=(
  'TauriActivity|getPluginManager'
  'WryActivity|setWebView'
  'RustWebView|evalScript'
  'RustWebView|loadUrlMainThread'
  'Ipc|postMessage'
  'WorkoutBridge|showWorkout'
  'WorkoutBridge|clearWorkout'
)
failed=0
for entry in "${required[@]}"; do
  class=${entry%%|*}; method=${entry##*|}
  if ! awk -v c="Luk/co/patchinlabs/repfoundry/$class;" -v m="$method" '
      /Class descriptor/ { inside = index($0, "\x27" c "\x27") > 0 }
      inside && /name/ && index($0, "\x27" m "\x27") { found = 1 }
      END { exit !found }' <<<"$dump"; then
    echo "MISSING: $class.$method" >&2; failed=1
  fi
done
[ "$failed" = 0 ] && echo "OK: all methods called by name are present in $file"
exit "$failed"
