# Radar deployment proposal and release gates

Target: https://radar.eventhacker.de/
Task: https://github.com/magnetix-cgn/radar/issues/1

## Observed state, 29 November 2026

The repository had one README commit, no deployment workflow and no Pages site.
Read-only inspection of the authorized Apache host found no dedicated Radar
virtual host or `/var/www/radar` root. Matches for EventRadar are a different
application. The exact Radar hostname failed resolution from the checking host;
global authoritative DNS state is not established.

No hosting mechanism, DNS record or Apache configuration has been activated.
Canonical HTKI rules require approval to establish a missing release mechanism.

## Proposed setup to approve

Use the existing Eventhacker Apache host (`ai`, observed IPv4 94.130.7.235).
Verify authoritative DNS and current records before mutation. Propose an A record
`radar.eventhacker.de` to that verified host only if DNS inspection confirms this
target is appropriate. Preserve unrelated records, including AAAA/CNAME.

Create a dedicated static Apache virtual host with document root
`/var/www/radar/current`. Keep immutable releases in
`/var/www/radar/releases/<full-commit-sha>/` and a deployment log outside the public
root. Provision a certificate for the exact hostname through the existing
certificate workflow after DNS/HTTP-01 readiness. Do not weaken TLS or access.

The release mechanism should consume the clean repository's `.runtime/dist/`
artifact for the verified commit, validate SHA256SUMS/version.json, acquire a
dedicated server lock, check the existing release for unexpected changes, and
atomically replace `current` after validation. Retain the previous release for
explicit rollback. Never publish the checkout, tests, reports or credentials.
Never edit application source directly on the target server.

Implement and install this mechanism as a reviewed repository commit after setup
approval, through the infrastructure release workflow. This proposal is not an
already-established deployment command.

## Release checks

1. Confirm native Secret Scanning and Push Protection. Both reported enabled at
   preflight. They cover supported patterns, not every arbitrary secret.
2. Scan staged Git objects and outgoing history using the existing credential
   policy and Gitleaks. Keep findings private. Current fetched history coverage
   excludes deleted/unreachable refs and non-Git surfaces.
3. Require `verify` (Radar verification) on the release branch, including for
   administrators. Verify the actual configuration, not merely a workflow file.
4. Require a successful `verify` result for the exact release SHA before deploy.
   Native protection, local review and post-push Actions are separate layers.
5. Run model tests, browser checks, failure/staleness checks, keyboard/dialog/
   search checks and static package checksum validation.
6. Verify HTTPS, exact version.json commit, assets, public-feed access, task status
   and coverage warnings. Report deployment/live verification separately.
7. Publish/update and verify this issue's Loadsheet through the existing Map
   workflow. Issue creation alone is not Loadsheet publication verification.
8. Update issue 1 with verified evidence and URLs. Send the authorized completion
   email through localmail, accurately stating pending steps.

Set security headers, allow only the public Map API in CSP connect-src, serve
`.mjs` as JavaScript, disable indexes and deny framing. HTML has a baseline CSP;
Apache should also set frame-ancestors, nosniff and a suitable referrer policy.
