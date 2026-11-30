#!/usr/bin/env bash
set -euo pipefail

# Publish the exact CI-verified main commit through the approved SSH host.
root=$(git -C "$(dirname "${BASH_SOURCE[0]}")" rev-parse --show-toplevel)
cd "$root"
[[ $# == 0 ]] || exit 64
[[ -z "$(git status --porcelain)" ]] || { echo 'Clean checkout required.' >&2; exit 1; }
git fetch origin main
revision=$(git rev-parse HEAD)
[[ "$revision" == "$(git rev-parse origin/main)" ]] || { echo 'Release must equal origin/main.' >&2; exit 1; }
export RADAR_RELEASE_SHA="$revision"
node --input-type=module <<'VERIFY'
import {execFileSync} from 'node:child_process';
const sha = process.env.RADAR_RELEASE_SHA;
const result = JSON.parse(execFileSync('gh', ['api', `repos/magnetix-cgn/radar/commits/${sha}/check-runs?per_page=100`], {encoding:'utf8'}));
const checks = result.check_runs.filter(check => check.name === 'verify' && check.app?.slug === 'github-actions');
if (!checks.some(check => check.head_sha === sha && check.status === 'completed' && check.conclusion === 'success')) {
  throw new Error('Successful Radar verification is required for the exact release SHA.');
}
console.log(`Exact-commit CI passed: ${sha}`);
VERIFY
node scripts/build.mjs
(cd .runtime/dist && sha256sum --check --status SHA256SUMS)
archive="$root/.runtime/release.tar.gz"
tar --create --gzip --file "$archive" --directory .runtime/dist --verbatim-files-from --files-from <(find .runtime/dist -type f -printf '%P\n' | LC_ALL=C sort)
checksum=$(sha256sum "$archive" | cut -d ' ' -f 1)
staging=$(ssh -o BatchMode=yes root@ai mktemp -d /tmp/radar-release.XXXXXXXX)
[[ "$staging" =~ ^/tmp/radar-release\.[A-Za-z0-9]+$ ]] || exit 1
cleanup() { ssh -o BatchMode=yes root@ai rm -rf -- "$staging"; }
trap cleanup EXIT
scp -q "$archive" scripts/install-release.sh "root@ai:$staging/"
ssh -o BatchMode=yes root@ai bash "$staging/install-release.sh" "$revision" "$staging/release.tar.gz" "$checksum"
echo "Static package activated: $revision. Verify HTTPS/version/assets/feed separately."
