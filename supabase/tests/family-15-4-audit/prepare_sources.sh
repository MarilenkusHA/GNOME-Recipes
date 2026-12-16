#!/usr/bin/env bash
set -euo pipefail
out="$1"
mkdir -p "$out/java/home/gnome/chef" "$out/classes" "$out/pwa"
root=chef-android/app/src/main/java/home/gnome/chef
for f in FamilyProtocol FamilySelection FamilyFailure FamilyCloud; do
  git show 8a90fc9f23b62d98deaea9dda0330bc6058739f6:$root/$f.java > "$out/java/home/gnome/chef/$f.java"
done
git show 8a90fc9f23b62d98deaea9dda0330bc6058739f6:$root/MainActivity.java > "$out/AndroidActivity.java"
git show ed4ab19b9edb92109078c48b8dfa709e6211fba7:$root/MainActivity.java > "$out/LegacyActivity.java"
git show ed4ab19b9edb92109078c48b8dfa709e6211fba7:$root/FamilyCloud.java > "$out/LegacyCloud.java"
for f in family-v2.js family-ui.js app.js; do git show 6067b9b5f35191f0867742c40c03824c9093e6dd:chef/$f > "$out/pwa/$f"; done
curl --fail --silent --show-error --retry 2 --max-time 25 -o "$out/json.jar" https://repo.maven.apache.org/maven2/org/json/json/20240303/json-20240303.jar
javac -encoding UTF-8 -cp "$out/json.jar" -d "$out/classes" "$out/java/home/gnome/chef/FamilyProtocol.java" "$out/java/home/gnome/chef/FamilySelection.java" "$out/java/home/gnome/chef/FamilyFailure.java" supabase/tests/family-15-4-audit/AndroidLive.java
