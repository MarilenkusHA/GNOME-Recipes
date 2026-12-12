#!/usr/bin/env bash
set -euo pipefail
test "$(adb shell getprop ro.kernel.qemu | tr -d '\r')" = 1
pkg=home.gnome.chef.curltest
mkdir -p motion
adb shell svc wifi disable
adb shell svc data disable
adb install -r app-debug.apk
for scale in animator_duration_scale transition_animation_scale window_animation_scale; do
  adb shell settings put global "$scale" 1.0
done
for mode in phone tablet; do
  if [[ $mode == phone ]]; then size=720x1600; else size=1200x1920; fi
  adb shell am force-stop "$pkg"
  adb shell wm density 320
  adb shell wm size "$size"
  sleep 2
  adb logcat -c
  adb shell am start -W -n "$pkg/home.gnome.chef.MainActivity"
  adb shell screenrecord --bit-rate 5500000 --time-limit 21 /sdcard/"$mode".mp4 &
  recorder=$!
  sleep 7
  adb exec-out screencap -p > "motion/$mode-hold.png"
  wait "$recorder"
  adb pull "/sdcard/$mode.mp4" "motion/$mode.mp4"
  adb logcat -d -s PaperTest:I AndroidRuntime:E > "motion/$mode.log"
  cat "motion/$mode.log"
  grep -q 'PASS disposed' "motion/$mode.log"
done
for scale in animator_duration_scale transition_animation_scale window_animation_scale; do
  adb shell settings put global "$scale" 0
done
