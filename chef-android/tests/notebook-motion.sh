#!/usr/bin/env bash
set -euo pipefail
test "$(adb shell getprop ro.kernel.qemu | tr -d '\r')" = 1
pkg=home.gnome.chef.curltest
mkdir -p motion
adb shell svc wifi disable
adb shell svc data disable
adb install -r app-debug.apk
python3 -m pip install --disable-pip-version-check imageio-ffmpeg
ffmpeg=$(python3 -c 'import imageio_ffmpeg as m; print(m.get_ffmpeg_exe())')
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
  "$ffmpeg" -loglevel error -i "motion/$mode.mp4" -vf "fps=4,scale=480:-2,tile=5x4" -frames:v 1 -q:v 2 "motion/$mode-arrows.jpg"
  "$ffmpeg" -loglevel error -ss 5 -i "motion/$mode.mp4" -vf "fps=3,scale=480:-2,tile=4x4" -frames:v 1 -q:v 2 "motion/$mode-gesture.jpg"
  adb logcat -d -s PaperTest:I AndroidRuntime:E > "motion/$mode.log"
  cat "motion/$mode.log"
  grep -q 'PASS disposed' "motion/$mode.log"
done
for scale in animator_duration_scale transition_animation_scale window_animation_scale; do
  adb shell settings put global "$scale" 0
done
