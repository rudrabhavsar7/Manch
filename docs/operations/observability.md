# Local observability

This checkout has an optional, local Grafana, Loki and Alloy stack. It creates no cloud account, paid service, hosted collector or production deployment. Use Docker Desktop with its Linux engine running and Docker Compose v2 available. The project name is `manch-observability`; do not run two checkouts of this stack concurrently because their project name and ports are shared.

## Setup and start

Run these commands from the repository root:

```sh
node tooling/observability-setup.mjs
docker compose -f observability/compose.yaml config --quiet
docker compose -f observability/compose.yaml up -d
docker compose -f observability/compose.yaml ps
```

The setup script creates only `.superpowers/observability/`, its `logs/` directory, an empty `logs/manch.jsonl` when absent, and a random Grafana password in `grafana-admin.secret`. Existing contents are preserved. All are ignored by Git. It does not start Docker or containers. On POSIX, setup enforces a private `0700` observability parent, a `0755` log directory, and `0644` log and secret files. Other host users cannot traverse the private parent. Alloy runs as UID/GID `473:473`, reads its explicit read-only log mount, and writes only its dedicated state volume, with all capabilities dropped. Setup repairs older restrictive log permissions after rejecting symbolic links. Windows uses inherited user ACLs. Keep this checkout inside your private user directory and restrict its ACLs if other local users have access. The secret file is readable by Grafana's container user through a Docker secret mount; do not copy it to a shared location.

Open [Grafana](http://localhost:3300), sign in as `admin`, and copy the password from the local secret file directly into the password field. Do not paste the password into chat, logs, screenshots or issue reports. Anonymous access and account signup are disabled. The initial password is consumed when Grafana creates its persisted database; changing the secret file later does not reset an existing account. Use Grafana's account settings to change the password.

On Windows, if Docker is absent from `PATH`, the installed executable may be at `$env:LOCALAPPDATA\Programs\DockerDesktop\resources\bin\docker.exe`. Use PowerShell's call operator `&` with that double-quoted path before the same Compose arguments. Start Docker Desktop manually if the engine is stopped; a successful `compose config` does not prove that containers can run.

## Capture and queries

Start the application with the repository's observability launcher (`pnpm dev:observability`). The launcher copies only strictly validated, reconstructed JSON records into `.superpowers/observability/logs/manch.jsonl`. Normal terminal output stays in the terminal. Ordinary `pnpm dev` does not capture a file. Browser console messages are not exported.

Alloy reads only that exact file through a read-only mount of the dedicated log directory. It rejects malformed JSON and records without the expected schema, service, event, level or environment. It reconstructs the approved fields before forwarding; extra keys cannot enter Loki. Alloy usage reporting is disabled with `--disable-reporting`; Loki and Grafana reporting are also disabled. The launcher remains the strict value-validation boundary; do not append arbitrary console output or untrusted JSON directly to the file.

The envelope is `schemaVersion: 1`, ISO `time`, `level`, fixed `event`, `service: "manch"`, `environment`, `appVersion`, `apiVersion`, `syncProtocolVersion`, `commit`, and `sourceDirty`. Optional safe context is `requestId`, `route`, `method`, `status`, `durationMs`, `outcome`, `transport`, and `code`. Do not record credentials, PINs, song content, user payloads, request URLs or query strings. Request IDs are parsed fields, never stream labels.

Grafana provisions datasource UID `manch-loki` and the **Manch / Manch local observability** dashboard. It shows recent logs, error count, request duration p95, and observed application/API/protocol versions and commits. Only `service_name="manch"`, `environment` and `level` are indexed stream labels. Version and commit fields are parsed at query time.

Useful Explore queries:

```logql
{service_name="manch"} | json
{service_name="manch",level="error"} | json
{service_name="manch"} | json | event="http.request.completed"
{service_name="manch"} | json | appVersion="0.1.0"
```

## Runtime verification

Compose syntax validation is separate from runtime proof. After starting the stack, check [Loki readiness](http://localhost:3101/ready) and [Grafana health](http://localhost:3300/api/health). Loki can take a short time to become ready. Confirm Grafana redirects unauthenticated dashboard requests to login and that the provisioned dashboard and datasource appear after login.

Start the launcher and make a local request to `/api/version` or an admission request to `/api/v1/gigs/join`. Query `{service_name="manch"} | json` in Explore and confirm the matching event, current version metadata and safe context. Test an error response too. Query Loki's `/loki/api/v1/labels` and confirm no request IDs, versions or commits became labels. A synthetic safe record proves collector transport only; an application event proves the complete application-to-file-to-Loki path. Do not claim ingestion works from `compose config` alone.

If logs are absent, check the file exists and contains structured records, the application uses the launcher, and `docker compose -f observability/compose.yaml logs --tail=50 alloy loki` reports no processing errors. Container logs are bounded, but still review locally before sharing. A changed Alloy configuration requires restarting Alloy. Loki rejects records older than 24 hours.

## Resource bounds, retention and stop

All published ports bind IPv4 loopback: Grafana `127.0.0.1:3300`, Loki `127.0.0.1:3101`. Alloy's diagnostic listener is container-loopback only and is not published. Loki has no built-in authentication in this single-tenant local setup; loopback access is available to other local processes. Do not expose or proxy Loki to a network. No Docker socket, host networking, privileged mode or repository-wide mount is used.

Container memory limits total 832 MiB: Loki 384 MiB, Alloy 192 MiB, Grafana 256 MiB, plus Docker engine overhead. Docker container logs are capped at two 5 MiB files per service. Loki's filesystem store uses a 24-hour retention policy with a compactor; deletions are asynchronous with a two-hour delay. Retention is not an exact disk quota. The host JSONL file is separate from Loki retention; the launcher rotates at 10 MiB and keeps one `.1` backup, for at most 20 MiB of captured application records. Alloy tails the current file only. Watch local disk usage during long sessions.

Stop only this project, preserving its named data volumes:

```sh
docker compose -f observability/compose.yaml down
```

Do not add `--volumes`, prune Docker, or delete unrelated resources as routine cleanup. Grafana, Loki and Alloy data use named project volumes. Rollback is stopping this project and reverting the feature; it does not require database changes.

## Pinned versions and references

Images are pinned to stable release tags verified against official release metadata on 2026-12-11: Grafana `13.4.0`, Loki `3.7.11`, Alloy `v1.22.1`. Review release notes and rerun runtime ingestion checks before updating pins. Tags constrain versions but are not immutable image digests.

- [Grafana stable releases](https://github.com/grafana/grafana/releases)
- [Loki stable releases](https://github.com/grafana/loki/releases)
- [Alloy stable releases](https://github.com/grafana/alloy/releases)
- [Grafana Docker secret configuration](https://grafana.com/docs/grafana/latest/setup-grafana/configure-docker/)
- [Loki retention and compactor](https://grafana.com/docs/loki/latest/operations/storage/retention/)
- [Alloy JSON, matching, output and label processing stages](https://grafana.com/docs/alloy/latest/reference/components/loki/loki.process/)
- [Alloy usage reporting and opt-out](https://grafana.com/docs/alloy/latest/data-collection/)
