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

# Isolated offline artwork review on the already verified clean emulator.
for width in 360 390 412 600 768; do
  adb shell wm size "$((width*2))x$((width*3+600))"
  sleep 1
  for rows in 1 2; do
    adb shell am force-stop "$pkg"
    now=$(adb shell date +%s | tr -d '\r')
    {
      echo '<map><boolean name="profile:nameConfigured" value="true"/><boolean name="notificationPrompted" value="true"/>'
      echo "<long name=\"timer:end:manual-chicken\" value=\"$((now*1000+558000))\"/>"
      echo '<long name="timer:duration:manual-chicken" value="720000"/><int name="timer:recipe:manual-chicken" value="3"/>'
      if [[ $rows == 2 ]]; then
        echo "<long name=\"timer:end:manual-ribs\" value=\"$((now*1000+4550000))\"/>"
        echo '<long name="timer:duration:manual-ribs" value="7200000"/><int name="timer:recipe:manual-ribs" value="10"/>'
      fi
      echo '</map>'
    } | adb shell "run-as $pkg sh -c 'cat > shared_prefs/chef.xml'"
    adb shell am start -W -n "$pkg/home.gnome.chef.MainActivity"
    sleep 4
    adb exec-out screencap -p > "captures/card-$width-$rows.png"
    # Live updates prevent UiAutomator from observing an idle second.
    # Capture the running card first, then inspect the same recipes paused.
    adb shell am force-stop "$pkg"
    {
      echo '<map><boolean name="profile:nameConfigured" value="true"/><boolean name="notificationPrompted" value="true"/>'
      echo '<long name="timer:end:manual-chicken" value="1900000000000"/><long name="timer:paused:manual-chicken" value="558000"/><long name="timer:duration:manual-chicken" value="720000"/><int name="timer:recipe:manual-chicken" value="3"/>'
      if [[ $rows == 2 ]]; then
        echo '<long name="timer:end:manual-ribs" value="1900000000000"/><long name="timer:paused:manual-ribs" value="4550000"/><long name="timer:duration:manual-ribs" value="7200000"/><int name="timer:recipe:manual-ribs" value="10"/>'
      fi
      echo '</map>'
    } | adb shell "run-as $pkg sh -c 'cat > shared_prefs/chef.xml'"
    adb shell am start -W -n "$pkg/home.gnome.chef.MainActivity"
    sleep 2
    adb exec-out screencap -p > "captures/paused-$width-$rows.png"
    adb shell rm -f /sdcard/card.xml
    adb shell uiautomator dump /sdcard/card.xml
    adb exec-out cat /sdcard/card.xml > "captures/card-$width-$rows.xml"
    test "$(grep -o 'content-desc="Активные таймеры"' "captures/card-$width-$rows.xml" | wc -l)" = 1
  done
done
adb shell am force-stop "$pkg"
now=$(adb shell date +%s | tr -d '\r')
echo "<map><boolean name=\"profile:nameConfigured\" value=\"true\"/><boolean name=\"notificationPrompted\" value=\"true\"/><long name=\"timer:end:manual-last\" value=\"$((now*1000+13000))\"/></map>" | adb shell "run-as $pkg sh -c 'cat > shared_prefs/chef.xml'"
adb shell am start -W -n "$pkg/home.gnome.chef.MainActivity"
sleep 3
adb exec-out screencap -p > captures/before.png
sleep 2
adb exec-out screencap -p > captures/ticking.png
sleep 12
adb shell uiautomator dump /sdcard/after.xml
adb exec-out cat /sdcard/after.xml > captures/after.xml
grep -q "$pkg" captures/after.xml
if grep -q 'Активные таймеры' captures/after.xml; then exit 1; fi
adb exec-out screencap -p > captures/after.png

python3 -m pip install --disable-pip-version-check Pillow
python3 - <<'PY'
from PIL import Image, ImageChops
def card(name):
    im=Image.open('captures/'+name+'.png').convert('RGB')
    w,h=im.size
    return im.crop((0,int(.40*w),w,int(.94*w)))
before=card('before')
ticking=card('ticking')
assert ImageChops.difference(before,ticking).getbbox(), 'Countdown did not change'
assert sum(v for i,v in enumerate(ImageChops.difference(ticking,card('after')).convert('L').histogram()) if i>30)>10000, 'Card did not disappear'
PY
