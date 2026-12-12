#!/usr/bin/env bash
set -euo pipefail
pkg=home.gnome.chef.review.home
test "$(adb shell getprop ro.kernel.qemu | tr -d '\r')" = 1
adb shell svc wifi disable
adb shell svc data disable
adb install -r app-review.apk
mkdir -p captures
adb shell run-as "$pkg" mkdir -p shared_prefs
# Only a clean CI emulator. No user, server session or incoming object is fabricated.
for mode in phone tablet; do
  adb shell am force-stop "$pkg"
  if [[ $mode == phone ]]; then adb shell wm size 720x1600; else adb shell wm size 1536x2048; fi
  adb shell wm density 320
  sleep 2
  cat <<'XML' | adb shell "run-as $pkg sh -c 'cat > shared_prefs/chef.xml'"
<map>
<boolean name="profile:nameConfigured" value="true"/>
<boolean name="notificationPrompted" value="true"/>
<long name="timer:end:manual-qa" value="1900000000000"/>
<long name="timer:duration:manual-qa" value="600000"/>
<long name="timer:paused:manual-qa" value="300000"/>
<string name="timer:label:manual-qa">Таймер проверки</string>
</map>
XML
  adb shell am start -W -n "$pkg/home.gnome.chef.MainActivity"
  sleep 6
  adb shell pidof "$pkg"
  adb exec-out screencap -p > "captures/$mode.png"
  adb shell uiautomator dump /sdcard/top.xml
  adb exec-out cat /sdcard/top.xml > "captures/$mode.xml"
  adb shell input swipe 360 1300 360 210 350
  sleep 2
  adb exec-out screencap -p > "captures/$mode-bottom.png"
  adb shell uiautomator dump /sdcard/bottom.xml
  adb exec-out cat /sdcard/bottom.xml > "captures/$mode-bottom.xml"
  grep -q "$pkg" "captures/$mode.xml"
  # The approved ribbon uses natural Russian singular/plural, not the old label.
  grep -Eq '1 активный таймер|Активные таймеры' captures/"$mode"*.xml || {
    echo "::error::Active timer card not found on $mode"
    exit 1
  }
  grep -q 'Таймер проверки' captures/"$mode"*.xml || {
    echo "::error::Timer title not found on $mode"
    exit 1
  }
  if grep -Eq 'С вами поделились|Семейные секреты|Фильтры рецептов' captures/"$mode"*.xml; then exit 1; fi
done
