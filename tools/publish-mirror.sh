#!/usr/bin/env bash
# Points the SourceForge mirror's latest.json at a release that is already on GitHub. The release's files
# reach the mirror by themselves: SourceForge's GitHub Releases integration (a webhook of the repository,
# set up 21.12.2026) copies every published release into a folder of its tag. Nothing is built or signed
# again. The release workflow runs it after every release (mirror.yml); by hand, when that job failed or
# GitHub's actions are away (Git Bash on Windows; needs gh or a folder of the files):
#
#   SOURCEFORGE_USER=<login> tools/publish-mirror.sh v1.0.0 [folder with the release's files]
#
# FILES=1 uploads the release's files too, for a release the integration missed (made while it was off, or
# files added after publishing, which GitHub does not report).
#
# The SSH key: the one ssh finds by itself, or SOURCEFORGE_KEY_FILE=<private key file>.
# DRY_RUN=1 prepares and checks the files and stops before the upload.
#
# The app asks <mirror>/latest.json when GitHub does not answer (plugins.updater.endpoints in
# tauri.conf.json) and takes <mirror>/v<version>/<installer> when GitHub's download stops
# (src-tauri/src/updates.rs). latest.json goes up last, once the mirror really serves the installer.
set -euo pipefail

PROJECT=price-of-exile
REPO=ArtemNA/price-of-exile
HOST=frs.sourceforge.net
# https://sourceforge.net/p/forge/documentation/SSH%20Key%20Fingerprints/ (ED25519, read 2026-12-18)
HOST_KEY=SHA256:209BDmH3jsRyO9UeGPPgLWPSegKmYCBIya0nR/AWWCY
DOWNLOADS="https://downloads.sourceforge.net/project/$PROJECT"
# A new file takes a while to reach the mirrors.
TRIES=${TRIES:-80}
PAUSE=${PAUSE:-15}

tag=${1:?usage: publish-mirror.sh v<version> [folder]}
[[ $tag =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "not a release tag: $tag" >&2; exit 1; }
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir "$work/$tag"

if [[ -n ${2:-} ]]; then
  cp "$2"/*.exe "$2"/*.sig "$2"/SHA256SUMS.txt "$2"/latest.json "$work/$tag/"
else
  gh release download "$tag" --repo "$REPO" --dir "$work/$tag"
fi

cd "$work/$tag"
# The checksums file is written on Windows.
tr -d '\r' < SHA256SUMS.txt > "$work/sums"
sha256sum -c "$work/sums"
setup=$(awk '/-setup\.exe$/ { print $2 }' "$work/sums")
sum=$(awk '/-setup\.exe$/ { print $1 }' "$work/sums")

# The same version, notes and signature; only the installer's address is the mirror's.
github="https://github.com/$REPO/releases/download/$tag/"
grep -q "\"version\": *\"${tag#v}\"" latest.json || { echo "latest.json is not of $tag" >&2; exit 1; }
[[ $(grep -c "$github$setup" latest.json) -ge 1 ]] || { echo "latest.json does not name $github$setup" >&2; exit 1; }
sed "s|$github|$DOWNLOADS/$tag/|g" latest.json > "$work/latest.json"
rm latest.json
cd "$work"
echo "ready: $(ls "$tag" | tr '\n' ' ')"
if [[ -n ${DRY_RUN:-} ]]; then cat latest.json; exit 0; fi

: "${SOURCEFORGE_USER:?set SOURCEFORGE_USER}"
ssh-keyscan -T 20 -t ed25519 "$HOST" > known_hosts || true
[[ $(ssh-keygen -lf known_hosts 2> /dev/null | awk '{ print $2 }') == "$HOST_KEY" ]] || { echo "$HOST did not answer, or not with its published key" >&2; exit 1; }
options=(-b - -o BatchMode=yes -o StrictHostKeyChecking=yes -o "UserKnownHostsFile=$work/known_hosts")
[[ -n ${SOURCEFORGE_KEY_FILE:-} ]] && options+=(-o IdentitiesOnly=yes -i "$SOURCEFORGE_KEY_FILE")
upload() { sftp "${options[@]}" "$SOURCEFORGE_USER@$HOST"; }

root="/home/frs/project/$PROJECT"
if [[ -n ${FILES:-} ]]; then
  {
    echo "-mkdir $root/$tag" # there already when the upload is repeated
    for file in "$tag"/*; do echo "put \"$file\" \"$root/$file\""; done
  } | upload
fi

for ((try = 1; ; try++)); do
  if curl -fsSL -m 60 -A "$PROJECT-mirror-check" -o check.exe "$DOWNLOADS/$tag/$setup" && echo "$sum  check.exe" | sha256sum -c --status; then break; fi
  if ((try >= TRIES)); then echo "the mirror does not serve $setup yet; latest.json left as it was, run this again later (FILES=1 uploads the files too)" >&2; exit 1; fi
  sleep "$PAUSE"
done
echo "the mirror serves $setup"

echo "put latest.json $root/latest.json" | upload
echo "done: https://sourceforge.net/projects/$PROJECT/files/$tag/"
