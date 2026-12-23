# ICAROS Web

This repository contains the public web and CMS. The API lives in a separate repository:

| Path | Purpose |
| --- | --- |
| `apps/web` | Public Next.js static export from a pinned content snapshot |
| `apps/cms` | Static administrator editor and preview |
| [`ICAROS-api`](https://github.com/ESSENTIA-Science/ICAROS-api) | Authenticated content and publication API for Lambda |
| `packages/contracts` | CMS wire types mirrored by the API repository |
| `legacy` | Preserved, buildable Next.js application and migrations |

The public `/missions` section records launch outcomes separately from `/posts`. Local development seeds the ICX-1A and RAON launch records from dated legacy articles; later Mission edits use their own records.

The [master history](docs/ICAROS-WEB-HISTORY.md) traces the site from the 2025 React app through the October 2026 production publishing changes, with the complete Git commit index. [`ICAROS-web-architecture.md`](ICAROS-web-architecture.md) is the September 30 design proposal, not a description of the current deployment. The production public routes now use the G snapshot runtime from `feature/open-next-publishing-20261005`; this branch still contains the earlier static export implementation. Production cutover, migration, and AWS changes require a separate decision.

## Local development (`./dev.sh`)

```bash
./dev.sh          # local DB (127.0.0.1:5435) + Next dev server, compose project icaros-dev
./dev.sh down     # stop the containers; DB data and node_modules volumes are kept
```

Open `http://127.0.0.1:4200/`. The web container installs dependencies with `npm ci` into a named volume on first run, builds a snapshot from the local DB with `ICAROS_DEV_SKIP_MEDIA=1` (placeholder files from `apps/web/public`; no storage is read), and starts `next dev`. `scripts/dev-seed.sql` fills local-only display values: position titles for department leads, an example sponsor list, and a placeholder PDF on the latest mission. `DEV_YOUTUBE_ID=<id> ./dev.sh` also sets the home, latest mission and first vehicle video. The DB must already hold the restored clone with migrations 014 and 015. See `./dev.sh --help`.

## Local preview (static site, local API and CMS)

```bash
npm ci
cd ../ICAROS-api && npm ci && cd ../ICAROS-web
./dev-static.sh
```

Open the public site at `http://127.0.0.1:5174/` and CMS at `http://127.0.0.1:5175/admin/`. The script reads local PostgreSQL on 5435, starts local MinIO on 9010, downloads media referenced by published content with the `essentia` AWS profile, builds the static site, and starts the real API handler on 5176. CMS saves to the local DB; a successful local publish builds a versioned static release and switches the served release link. CMS login uses Cognito managed login after `docs/.local/cognito.env` is configured. No production DB or S3 write occurs. Press Ctrl+C to stop the servers. See `docs/local-build-pipeline.md` and `docs/cognito-local.md` for local verification and authentication setup.

The imported local development DB has the local-only migrations `../ICAROS-api/local-migrations/` applied. A fresh local import must apply them in order before `./dev-static.sh`. They create the department assignments, publication ledger, declared upload size, and independent Mission records in the `icaros` schema. These files are not operating DB migrations.

Use `npm run typecheck`, `npm run lint`, and `npm run test` at the workspace root after installing workspace dependencies. `npm run build:web:fixture` checks the public export with synthetic content. A real public build requires `ICAROS_SNAPSHOT` and its `ICAROS_SNAPSHOT_SHA256`; it must not silently publish a fixture or empty content. The archived application has independent `npm run legacy:typecheck`, `npm run legacy:lint`, and `npm run legacy:build` commands. A content edit becomes public only after its publish job successfully builds and releases new HTML. The CMS preview can display the saved draft earlier.
