#!/bin/sh
# Read-only administrator check, no deployment, no secret output.
set -eu
[ "$#" -eq 1 ] || { echo "Usage: check-host.sh https://approved-test-domain"; exit 2; }
case "$1" in https://*) ;; *) echo "HTTPS origin required"; exit 2;; esac
node --version
node -e "require('node:sqlite'); if (+process.versions.node.split('.')[0] < 24) process.exit(1)"
git --version
python3 --version
command -v flock >/dev/null
command -v nginx >/dev/null
test -d /var/lib/gnome-chef-red01
test -d /opt/gnome-chef-red01/source
git -C /opt/gnome-chef-red01/source cat-file -e '5ba51a6a2fefc7072ac063ef32a089cb81bc48db^{commit}'
test "$(git -C /opt/gnome-chef-red01/source rev-parse --is-shallow-repository)" = false
if [ -d /var/lib/gnome-chef-red01/state/repo ]; then
  test -z "$(git -C /var/lib/gnome-chef-red01/state/repo remote)"
  test "$(git -C /var/lib/gnome-chef-red01/state/repo branch --show-current)" = red01-isolated
fi
printf '%s\n' 'Host prerequisites checked. No deployment performed.'
