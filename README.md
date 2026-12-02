# Project radar

A buildless public Flight Map radar. Public hosting reads only the public Map
feed. The local operator server uses the existing protected XvX Core mirror for
all indexed public and private `magnetix-cgn` repositories. It does not publish
private data or store credentials in this repository. Issues are projected
through the existing Map service, preserving its stage and urgency semantics.
Automation records are excluded from repository coverage.

Start from the XvX workspace with its existing virtual environment:

```sh
xvx-venv/bin/python externals/radar-issue-1/local_server.py \
  --xvx-root /home/magnetix/projects/xvx \
  --map-root /home/magnetix/projects/xvx/externals/eventhacker-website
```

Open http://127.0.0.1:8765/. The local adapter requires PHP and the existing Map
checkout dependencies. It reads the existing protected mirror client reference
under `settings/`; no secret value reaches the browser. It binds only IPv4
loopback, validates Host and Origin, blocks cross-site fetches, serves only a
fixed asset list and sets private no-store responses. Do not proxy or publish
this local operator server. Public deployment serves only the static assets.
The local adapter has the same trust boundary as the local workstation account.

The source inventory can be incomplete or stale. The view reports source status
and timestamps, refreshes once per minute and shows the last successful data
as stale after failed refresh. It never falls back from a failed private feed
to misleading public-only coverage. Radar positions are symbolic.

Aircraft face outward. Source stages progress from the centre through backlog,
preparation, work, approval and deployment to landed at the edge. HOLD, paused,
diverted and unknown stages have no confirmed progress and share the inner area.
Spiral spacing within a stage is only for legibility, not a completion percentage.
Filters use the full feed layout so remaining markers keep their coordinates.
Fresh, open, unblocked tasks gently drift within their stage; this is illustrative
and does not imply execution or advance a stage. Stale, held and completed tasks
stay still. Pause motion and reduced-motion preferences stop aircraft and sweep.
Crowded views show issue numbers; hover, keyboard focus or tapping opens the full
task identity, which is also available in the searchable task list.

Run model checks with `node --test tests/model.test.mjs`.
Deployment and Loadsheet publication remain separate release steps.

## Public display and identity

The interface is English. Known Map status descriptions are translated without
changing their meaning, and supplied English task titles/missions take priority.
Original source titles remain unchanged when the source supplies no English
translation. Unknown status text is preserved rather than reclassified.

The UI reuses the existing Eventhacker Display and Montserrat WOFF2 files and
the shared brand stylesheet from the Eventhacker website. The original custom
display face is Eventhacker's own design. Montserrat's included SIL Open Font
License is retained. Assets are served from the same origin; no font CDN is used.

For a public-only local preview, use a static server and open its `localhost`
hostname. The `127.0.0.1` hostname selects the separate local operator adapter.
Never publish or proxy that adapter.

## Packaging and release

Requires Node.js 20 or newer, without dependencies:

```sh
node --check radar.mjs
node --check model.mjs
node tests/model.test.mjs
```

After committing, `node scripts/build.mjs` rejects a dirty checkout and writes
only static public assets, font license, version.json and SHA256SUMS to the
ignored `.runtime/dist/` directory. It excludes the operator adapter, tests,
documentation and Git metadata. Never use the repository root as a public
production document root.

Task: https://github.com/magnetix-cgn/radar/issues/1

See [docs/deployment.md](docs/deployment.md) for the concrete hosting proposal
and exact-commit verification gates. Source preparation and local tests do not
establish DNS propagation, deployment or live verification.
