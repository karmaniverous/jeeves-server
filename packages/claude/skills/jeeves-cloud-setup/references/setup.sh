#!/bin/bash
# Jeeves plugins, drafted by jeeves-cloud-setup. Never fails: a failing setup script stops sessions from starting.

# Node for the hooks: they need Node 24.14.0 or later and turn themselves off below it.
# Sessions and hooks find node in /opt/node22/bin (early on PATH; the tool shell skips
# /etc/profile.d), so point that folder's node commands at Node 24: the image's /opt/node24
# when new enough, else Node 24.22.2 (linux-x64) from nodejs.org. The claude binary there is
# native and unaffected. Links nothing unless that Node 24 runs. When the script already
# links Node 24.14.0 or later into /opt/node22/bin, keep only, inside this subshell and log
# with N set to that Node's folder: the chown, if it unpacks its own Node; and the prefix
# line at the end, unless `npm prefix -g` prints /opt/node22.
(
  N=/opt/node24
  OK='const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>24||(a==24&&b>=14)?0:1)'
  if ! "$N/bin/node" -e "$OK"; then
    V=24.22.2; N=/opt/node-v$V-linux-x64
    [ -x "$N/bin/node" ] || curl -fsSL "https://nodejs.org/dist/v$V/node-v$V-linux-x64.tar.xz" | tar -xJ -C /opt
    # The tarball unpacks owned by its packager's account; tools that check that node
    # can't be altered by another user refuse it, so own it as root.
    chown -R root:root "$N"
  fi
  "$N/bin/node" -e "$OK" || exit 1
  F=
  for b in node npm npx corepack; do
    [ ! -d /opt/node22/bin ] || ln -sf "$N/bin/$b" "/opt/node22/bin/$b" || exit 1
    ln -sf "$N/bin/$b" "/usr/local/bin/$b" || F=1
  done
  [ -z "${F-}" ] || exit 1
  [ ! -d /opt/node22/bin ] || /opt/node22/bin/node -e "$OK" || exit 1
  # npm takes its global prefix from the node it runs on: keep it at /opt/node22, so
  # `npm i -g` still puts commands on PATH and the image's globals stay listed.
  [ ! -d /opt/node22/bin ] || "$N/bin/node" "$N/bin/npm" config set prefix /opt/node22 --location=global
) > /var/tmp/jeeves-node.log 2>&1 || echo "node: Node 24 setup failed; see /var/tmp/jeeves-node.log"

{ claude plugin marketplace add <claude.marketplaceUrl>
  claude plugin install jeeves-<instance>@jeeves-<instance> -y
  claude plugin install jeeves-skills@jeeves-<instance> -y
} > /var/tmp/jeeves-setup.log 2>&1 || true
