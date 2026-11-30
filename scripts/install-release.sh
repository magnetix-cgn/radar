#!/usr/bin/env bash
set -euo pipefail

# Install only a verified public package; Apache/TLS use the hosting skill.
[[ $# == 3 && $EUID == 0 ]] || exit 64
revision=$1
archive=$2
checksum=$3
[[ "$revision" =~ ^[a-f0-9]{40}$ && "$checksum" =~ ^[a-f0-9]{64}$ ]] || exit 64
[[ "$archive" =~ ^/tmp/radar-release\.[A-Za-z0-9]+/release.tar.gz$ && -f "$archive" && ! -L "$archive" ]] || exit 64
[[ "$(sha256sum "$archive" | cut -d ' ' -f 1)" == "$checksum" ]] || { echo 'Package checksum mismatch.' >&2; exit 1; }
exec 9>/var/lock/radar-release.lock
flock -n 9 || { echo 'Another Radar deployment is running.' >&2; exit 1; }
root=/var/www/radar
for path in "$root" "$root/releases"; do
    [[ ! -L "$path" && ( ! -e "$path" || -d "$path" ) ]] || exit 1
done
if [[ -e "$root" ]]; then
    [[ -f "$root/.managed-by-radar-release" ]] || { echo 'Unmanaged Radar root.' >&2; exit 1; }
else
    install -d -m 0755 "$root"
    touch "$root/.managed-by-radar-release"
fi
install -d -m 0755 "$root/releases"
expected=$(cat <<'FILES'
.htaccess
SHA256SUMS
assets/brand-typography.css
assets/fonts/eventhacker-display-bold.woff2
assets/fonts/montserrat-OFL.txt
assets/fonts/montserrat-variable.woff2
index.html
model.mjs
radar.css
radar.mjs
version.json
FILES
)
[[ "$(tar -tzf "$archive" | LC_ALL=C sort)" == "$expected" ]] || { echo 'Unexpected package entries.' >&2; exit 1; }
verify_tree() {
    local directory=$1
    [[ -f "$directory/SHA256SUMS" && -z "$(find "$directory" -mindepth 1 ! -type f ! -type d -print -quit)" ]] || return 1
    [[ "$(cd "$directory" && find . -type f -printf '%P\n' | LC_ALL=C sort)" == "$expected" ]] || return 1
    (cd "$directory" && sha256sum --check --status SHA256SUMS)
}
previous=
if [[ -e "$root/current" || -L "$root/current" ]]; then
    [[ -L "$root/current" ]] || { echo 'Current release is not a managed symlink.' >&2; exit 1; }
    previous=$(readlink -f "$root/current")
    [[ "$previous" =~ ^/var/www/radar/releases/[a-f0-9]{40}$ ]] || exit 1
    verify_tree "$previous" || { echo 'Existing release has unexpected changes.' >&2; exit 1; }
fi
release="$root/releases/$revision"
staging=$(mktemp -d "$root/releases/.incoming-XXXXXXXX")
cleanup() { rm -rf -- "$staging"; }
trap cleanup EXIT
tar --extract --gzip --file "$archive" --directory "$staging" --no-same-owner --no-same-permissions
verify_tree "$staging" || { echo 'Package manifest validation failed.' >&2; exit 1; }
grep -Fxq "  \"commit\": \"$revision\"" "$staging/version.json" || exit 1
grep -Fxq '  "repository": "magnetix-cgn/radar",' "$staging/version.json" || exit 1
find "$staging" -type d -exec chmod 0755 {} +
find "$staging" -type f -exec chmod 0644 {} +
if [[ -e "$release" || -L "$release" ]]; then
    [[ ! -L "$release" ]] && verify_tree "$release" && cmp "$staging/SHA256SUMS" "$release/SHA256SUMS" || { echo 'Existing release differs.' >&2; exit 1; }
else
    mv "$staging" "$release"
fi
temporary_link="$root/.current-$revision"
[[ ! -e "$temporary_link" && ! -L "$temporary_link" ]] || exit 1
ln -s "releases/$revision" "$temporary_link"
mv -Tf "$temporary_link" "$root/current"
printf '%s previous=%s target=%s status=activated\n' "$(date -u +%FT%TZ)" "${previous:-none}" "$revision" >>"$root/deploy.log"
printf 'Activated Radar release %s; previous=%s\n' "$revision" "${previous:-none}"
