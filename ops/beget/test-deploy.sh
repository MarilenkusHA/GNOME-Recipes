#!/bin/bash
# Restricted SSH entry point. Only the test host's static PWA can be replaced.
set -euo pipefail
case "${SSH_ORIGINAL_COMMAND:-}" in
  gnome-chef-check) printf 'GNOME CHEF SSH OK\n'; exit 0 ;;
  gnome-chef-deploy-test) ;;
  *) exit 126 ;;
esac
umask 077
root="$HOME/test.gnome-chef.ru/public_html"
private="$HOME/.ssh/gnome-chef-test"
[[ -d "$root" && ! -L "$root" && ! -L "$HOME/test.gnome-chef.ru" ]]
mkdir -p "$private"
[[ ! -L "$private" ]]
exec 9>"$private/lock"
/usr/local/bin/flock -n 9
stage="$(mktemp -d "$private/stage.XXXXXXXX")"
public_stage=''
cleanup(){ rm -rf -- "$stage"; if [[ -n "$public_stage" ]]; then rm -rf -- "$public_stage"; fi; }
trap cleanup EXIT
# Bound compressed bytes. The extractor separately bounds the expanded payload.
head -c 268435457 > "$stage/package.zip"
[[ $(wc -c < "$stage/package.zip") -le 268435456 ]]
umask 022
mkdir "$stage/new"
php "$HOME/.ssh/gnome_chef_test_extract.php" "$stage/package.zip" "$stage/new"
# No directory traversal, links, or arbitrary shell commands from the archive.
for name in GNOME-Recipes index.html build.json robots.txt; do
  [[ ! -L "$root/$name" ]]
  if [[ -e "$root/$name" ]]; then
    if [[ "$name" == GNOME-Recipes ]]; then [[ -d "$root/$name" ]]; else [[ -f "$root/$name" ]]; fi
  fi
done
# Beget assigns site-specific ACLs at creation. Never move extracted private
# files into public_html: copy without preserving ACLs, as confirmed on Beget.
# A random 0700 staging directory keeps the validated payload inaccessible
# until the four owned entries are installed.
public_stage="$(mktemp -d "$root/.gnome-chef-stage.XXXXXXXX")"
cp -R -- "$stage/new/GNOME-Recipes" "$stage/new/index.html" "$stage/new/build.json" "$stage/new/robots.txt" "$public_stage/"
# Compare bytes before modifying the live site.
diff -qr -- "$stage/new" "$public_stage"
# Backup only our four explicitly owned paths; cgi-bin and other sites are untouched.
umask 077
backup="$(mktemp -d "$private/backup.XXXXXXXX")"
moved=()
installed=()
rollback(){
  local name
  for name in "${installed[@]}"; do rm -rf -- "$root/$name"; done
  for name in "${moved[@]}"; do mv -- "$backup/$name" "$root/$name"; done
}
trap 'rollback; exit 1' ERR
for name in GNOME-Recipes index.html build.json robots.txt; do
  if [[ -e "$root/$name" ]]; then
    mv -- "$root/$name" "$backup/$name"
    moved+=("$name")
  fi
  mv -- "$public_stage/$name" "$root/$name"
  installed+=("$name")
done
trap - ERR
# Retain exactly one prior deployment, in a non-public directory.
if [[ -d "$private/previous" && ! -L "$private/previous" ]]; then
  rm -rf -- "$private/previous"
fi
mv -- "$backup" "$private/previous"
printf 'GNOME CHEF TEST DEPLOY OK\n'
