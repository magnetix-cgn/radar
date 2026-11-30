# Radar deployment runbook

Target: https://radar.eventhacker.de/
Task: https://github.com/magnetix-cgn/radar/issues/1

The operator approved the dedicated DNS, Apache/TLS and immutable static-release
setup on 30 November 2026 after reviewing the original proposal. This authorization
covers Radar hosting and deployment; separate application follow-up PRs retain
their own review scope.

## Release

Develop locally, run the model/access-boundary checks and shell syntax checks,
then commit and push through the existing guarded Git Skill. Its configuration
policy and checksum-pinned secret scan must pass for outgoing commits. Preserve
branch protection and require successful Radar verification for the exact main
commit. A green verification run builds the package; it does not deploy it.

From a clean checkout at the pushed main commit, with the existing authenticated
GitHub CLI and root SSH access to `ai`:

```sh
bash scripts/deploy-to-ai.sh
```

The command verifies exact-commit CI, builds only the public asset allowlist,
checks package checksums and stages the committed installer and archive over SSH.
The installer locks deployment, rejects unmanaged roots and changed current
releases, validates archive contents/checksums/version, installs an immutable
`/var/www/radar/releases/<full-commit-sha>/` and atomically replaces `current`.
The previous release is retained. Activation is recorded in `/var/www/radar/deploy.log`.
The checkout, operator server, tests, credentials and reports are never published.
There is no background push-to-production watcher.

## Initial hosting

Use the existing Eventhacker Apache host, verified IPv4 `94.130.7.235`.
Before DNS mutation export the authoritative Hetzner zone and record the previous
Radar A/AAAA/CNAME state. Create only the approved `radar` A RRSet with that IPv4
and TTL 300. Preserve unrelated records; stop for conflicting existing records.
Verify authoritative DNS and public resolution before certificate issuance.

After the static package is activated, use the committed XvX hosting skill:

```sh
# execute as root on the SSH target through the release wrapper
HOSTING_RELEASE=<verified-pushed-XvX-commit> bash skills-available/hosting_hetzner/scripts/deploy-letsencrypt.sh \
  radar.eventhacker.de /var/www/radar/current magnetix@eventhacker.de root@ai
```

The wrapper requires its exact committed installer files to match the pushed
XvX workflow. It provisions the dedicated Apache HTTP/HTTPS virtual hosts, uses
the existing Certbot and HTTP-01 workflow, retains configuration backups and
installs a renewal reload hook. Do not modify unrelated XvX work to run it.
The public package supplies Apache security headers, JavaScript MIME types,
no-cache release metadata and disabled directory indexes through `.htaccess`.

## Acceptance and rollback

Verify public A/AAAA/CNAME, HTTP redirect, TLS hostname/chain/dates, HTTPS 200,
exact `version.json` commit and every public asset hash. Check `.mjs` MIME type,
security headers, denied hidden/source paths and the public Map feed/CORS.
Use the live browser to check successful data loading, desktop/mobile layout,
search, urgency filter, detail links and console errors. Source limitations must
remain visible; do not claim private-source coverage.

The previous immutable release remains available. For rollback, prepare and push
a focused revert commit and deploy it through the same guarded exact-commit path.
Never edit a live release or replace a symlink around deployment checks.

After acceptance, update issue 1 and its public-safe Map Loadsheet through the
established Map release workflow, verify the published revision and send the
standing-authorized localmail completion notification. Report application
activation, HTTPS verification and Loadsheet publication separately.

## Original observation

On 29 November 2026 the repository had no hosting workflow. On 30 November 2026,
authoritative DNS returned NXDOMAIN and the intended host had no exact Radar
Apache site, release root or certificate configuration. The earlier successful
Radar verification runs had not deployed an application. The dedicated setup
was approved after this distinction was confirmed.
