#!/usr/bin/env bash
# What the page /download proposes, in a folder that stands beside the site's releases: publishing the site (front.sh) never touches it, and this never touches the site.
# Usage (from the repository root):
#   bash deploy/desktop.sh             signs the packages of desktop/out (Linux and Windows, of the same version) and puts them online
#                                      Before it: pnpm desktop:build:windows:linux.
#   bash deploy/desktop.sh --withdraw  deletes every package from the VPS; the page then says that the application is not available yet
set -euo pipefail

HOST=anoria-deploy   # the Host alias of ~/.ssh/config, as in front.sh
DIR=/var/www/anoria/downloads
# The public half of the key that signs, for anybody to check a package with. The private half stays on this computer, never on the VPS: whoever breaks into the VPS can
# replace a package there, not sign it.
PUBLIC_KEY=desktop/urbanicompta-signing-key.asc

if [[ ${1:-} == --withdraw ]]; then
  # The page first: it must not offer what is being deleted.
  printf '{ "published": false }\n' | ssh "$HOST" "install -d -m 755 $DIR && cat > $DIR/latest.json && chmod 644 $DIR/latest.json && find $DIR -type f ! -name latest.json -delete && ls -l $DIR"
  echo "No package is online any more."
  exit 0
fi
[[ $# -eq 0 ]] || { echo "usage: bash deploy/desktop.sh [--withdraw]" >&2; exit 1; }

[[ -f $PUBLIC_KEY ]] || { echo "$PUBLIC_KEY is missing: a package is never put online unsigned. To make the key: docs/DESKTOP_APP.md, « Signer les paquets »." >&2; exit 1; }

PACKAGES=$(node desktop/describePackages.mjs)
{ read -r LINUX; read -r WINDOWS; } <<< "$PACKAGES"

FINGERPRINT=$(gpg --show-keys --with-colons "$PUBLIC_KEY" | awk -F: '$1 == "fpr" { print $10; exit }')
KEYRING=$(mktemp)
trap 'rm -f "$KEYRING"' EXIT
gpg --dearmor < "$PUBLIC_KEY" > "$KEYRING"
for package in "$LINUX" "$WINDOWS"; do
  gpg --yes --armor --local-user "$FINGERPRINT" --detach-sign "desktop/out/$package"
  # Checked as a player would, with the public key alone.
  gpgv --keyring "$KEYRING" "desktop/out/$package.asc" "desktop/out/$package"
done

ssh "$HOST" "install -d -m 755 $DIR"
# --partial: a connection cut half-way goes on from there the next time.
rsync -a --partial --progress --chmod=F644 "desktop/out/$LINUX" "desktop/out/$LINUX.asc" "desktop/out/$WINDOWS" "desktop/out/$WINDOWS.asc" "$HOST:$DIR/"
# Last, once the packages it names are there; only then do the older ones go.
rsync -a --chmod=F644 desktop/out/latest.json "$HOST:$DIR/"
ssh "$HOST" "find $DIR -type f ! -name '$LINUX' ! -name '$LINUX.asc' ! -name '$WINDOWS' ! -name '$WINDOWS.asc' ! -name latest.json -delete"

echo "Online and signed: $LINUX, $WINDOWS"
