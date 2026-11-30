# GEA · Gestión Académica Lucy Tejada

GEA manages the academic offer, enrollment, attendance, evaluations, observations, notifications, strategic indicators, and historical records for the Centro Cultural Lucy Tejada.

[OpenAPI 3.1](docs/backend/openapi.json) · [Backend implementation status](docs/backend/IMPLEMENTATION_STATUS.md) · [Frontend implementation status](docs/frontend/IMPLEMENTATION_STATUS.md) · [Visual acceptance checklist](docs/frontend/ACEPTACION_VISUAL.md)

## Development

```sh
docker compose -p gea-final up --build -d --force-recreate --wait
docker compose -p gea-final --profile demo run --rm seed
curl -fsS http://localhost:8080/api/ready
```

GEA is available at http://localhost:8080 and Mailpit at http://localhost:8025. Both bind to loopback. Copy `.env.example` to `.env` to override local settings. The fictional seed is idempotent and refuses production mode.

| Role | Demo account |
| --- | --- |
| `estudiante` | `estudiante.adulto@ejemplo.com` |
| `acudiente` | `acudiente@ejemplo.com` |
| `educador` | `educador.danza@lucytejada.gov.co` or `educador.teatro@lucytejada.gov.co` |
| `administrativo` | `admin@lucytejada.gov.co` |
| `ti` | `ti@lucytejada.gov.co` |
| `direccion` | `direccion@lucytejada.gov.co` |

The development-only password and TOTP seeds are in [seed.js](api/src/db/seed.js). The active demo period is 2026-2. TOTP codes can be used once per account and time step.

### Browser acceptance

Run the reusable Chromium harness with Playwright installed. It verifies all role entry points, route refreshes and responsive navigation. For example:

```sh
npm install --no-save --package-lock=false playwright
npx playwright install chromium
node infra/browser/acceptance.mjs
```

Set `GEA_BROWSER_URL` to the isolated application URL and `GEA_DISPOSABLE_MUTATIONS=1` only with a disposable database and fictional seed. Set `GEA_MAILPIT_URL` to the isolated Mailpit instance to exercise invitation acceptance, MFA enrollment and replacement. Set `GEA_REPORTING_ACCEPTANCE=1` to verify the three aggregate downloads with the isolated reporting worker running. Set `GEA_BROWSER_CAPTURES` to capture role entry screens. The script never captures login, MFA, or recovery screens.

## Academic API

- PostgreSQL stores academic records, login sessions, consent, audit events, import batches, notification jobs, and report artifacts. The API, notification worker, and report worker run independently behind Nginx.
- `GET /api/health` checks liveness. `GET /api/ready` checks database access and migrations.
- Academic scheduling uses `America/Bogota`. Group eligibility uses age at the start of the period, while legal representation uses current age. Active enrollments determine occupied capacity.
- Record acceptance of the current privacy policy through `POST /api/privacidad/aceptar`. Assisted accounts receive a one-time invitation. The recipient supplies the token and a new password to `POST /api/auth/activar`. Public registrants can activate with their existing code.
- `POST /api/reportes/trabajos` queues a report. Poll the job URL returned in `Location` and append `/archivo` when the job is ready. Jobs are private to the requester. Reports support up to 1,000 enrollments. The system stores up to 100 artifacts of 2 MiB each and removes expired jobs as requests arrive.
- The notification worker uses bounded retries and recovers expired job leases. A crash after SMTP accepts a message can cause redelivery. Each queued message uses a stable Message-ID.
- Historical imports accept CSV and XLSX for a closed period. Use the [CSV](docs/backend/examples/historico.csv) or [XLSX](docs/backend/examples/historico.xlsx) example with demo period `2026-1`. The staging endpoints return row errors and accept corrections. TI reconciles validated rows. IT can inspect unresolved historical identities and explicitly link them in `/api/migracion/identidades`. Linkage checks normalized document type and number, birth date, and overlapping academic records. Guardians authorize the current privacy version per minor through `POST /api/mi/estudiantes/{id}/autorizar`.

## Production

Store the deployment settings in a protected environment file. Set the four database passwords, the Outbox encryption key, JWT signing secret, SMTP configuration, and TLS directory. Use unique URL-safe database passwords and a random JWT secret of at least 32 bytes. The TLS directory must contain `fullchain.pem` and `privkey.pem`. See [environment variables](.env.example).

```sh
docker compose --env-file .env.production -f compose.yaml -f compose.prod.yaml up --build -d --wait
```

Run `node api/src/db/bootstrap.js` inside the API container with `BOOTSTRAP_CORREO`, `BOOTSTRAP_NOMBRES`, and `BOOTSTRAP_APELLIDOS` as environment variables. Verify the mailbox out of band and pass the initial password over stdin. On first sign-in, enroll a TOTP device, store the one-time recovery codes offline, and change the bootstrap password. Create a second TI operator through `POST /api/usuarios` with role `ti`. Have that operator accept the invitation and confirm TOTP enrollment before making account changes. Publish the approved institutional privacy policy before opening enrollment.

If both operators lose access and recovery codes are unavailable, an authorized deployment operator can run the bootstrap procedure with `--recuperar` and a new, verified institutional mailbox. Supply the password through stdin. This creates a separate, audited TI recovery account. Verify that the recovery account can sign in before resetting other accounts or revoking their sessions.

Set the same `OUTBOX_ENCRYPTION_KEY` on API replicas and the notification worker. Use a separate random value of at least 32 bytes. Drain credential deliveries before changing the key, or have recipients request new codes. The corrective migration revokes legacy pending activation and recovery codes and removes their old message bodies. Affected recipients can request replacements through `POST /api/auth/recuperar`.

Only Nginx publishes production ports. Migrations run separately and provision distinct database roles. The reporting role can read approved reporting data and update report jobs. The worker role can claim notification jobs, check delivery eligibility, and clean up expired records. It has no access to password hashes or MFA secrets. Configure external SMTP to use TLS.

## Backup and recovery

Daily PostgreSQL archives remain in the private `backups` volume for 14 days. Use the deployment's Compose flags to run these commands against production.

```sh
docker compose exec -T backup /bin/sh /scripts/backup.sh
docker compose exec -T backup ls -lt /backups
docker compose exec -T backup /bin/sh /scripts/restore.sh /backups/gea-YYYYMMDDTHHMMSSZ.dump gea_restore_drill
```

Restore into a fresh database. Verify the migration history, record counts, privileges, and API before switching traffic. For a replacement PostgreSQL cluster, provision the runtime passwords again. Store encrypted copies off-host according to the deployment's backup policy. The 24-hour RPO and four-hour RTO are operational targets. Measure 99.9% availability through production monitoring.

## Tests and load

Use Node.js 24 and a fresh, disposable PostgreSQL 17 database. Set `DATABASE_URL` and `TEST_DATABASE_URL` to its owner connection. Set `JWT_SECRET`, `RUNTIME_DB_PASSWORD`, `REPORTING_DB_PASSWORD`, and `REPORTING_DATABASE_URL` for the isolated test database. The reporting URL uses the `gea_reporter` role.

```sh
npm ci
npm run migrate -w api
node api/src/db/provision-roles.js
npm run seed -w api
npm test
npm run build
```

The k6 scenario covers 200 fictional users, 800 historical enrollments, 180 pre-existing current enrollments, dashboard reads, 20 contenders for 10 seats, and four asynchronous downloads across Dirección aggregate reports and educator reports for an assigned group. It measures report completion from submission until availability. The four-second p95 thresholds apply separately to HTTP and completion latency. Set DATABASE_URL to a disposable database with the demo seed already applied. Run a separate API and report worker against that database and point BASE_URL at that API.

```sh
node api/src/db/seed-load.js
BASE_URL=http://localhost:8080 k6 run infra/load/academico.js
```
