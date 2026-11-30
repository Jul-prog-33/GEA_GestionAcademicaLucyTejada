# Backend implementation status

Integration branch `desarrollo/backend-final`. The authoritative Vision and Scope and Architectural Design PDFs are preserved.

| Stage | Delivered |
| --- | --- |
| Repository and PostgreSQL | Removed tracked SQLite artifacts and replaced SQLite access with PostgreSQL 17. Added 11 migrations, a scoped application factory, readiness, demo seed, and isolated process entry points. |
| Identity and privacy | Six roles, PostgreSQL-backed sessions and throttling, verification and password recovery, encrypted TOTP enrollment, single-use MFA recovery, audited account changes, and versioned privacy acceptance. |
| Academic administration | Students, guardians, educators, seven configurable programs, classrooms, period lifecycle, group scheduling, deactivation, and a controlled adulthood transition. |
| Enrollment and tracking | Strategy policies, serialized capacity checks, period uniqueness, historical states, audited exceptions, assigned-educator access, attendance corrections, absence loss, evaluation revisions, observations, and period closure. |
| Notifications | Observer publication, transactional outbox, leased claims, bounded retries, guardian checks, and reminders. |
| Dashboard and reports | Six filtered panels and an independent, restricted reporting worker for private CSV, XLSX, and PDF jobs. |
| Historical imports | CSV and XLSX staging, row errors, corrections, reconciliation, and integrated historical indicators. |
| Integration | Development and production Compose files, Nginx, SMTP and Mailpit configuration, daily PostgreSQL archives, fresh-database restores, a GitHub Actions workflow, k6, and an OpenAPI 3.1 contract. |

## Verification

- `npm test` passed 20 API tests and 14 React tests against disposable PostgreSQL 17. The test suite exercised TOTP enrollment and recovery, shared throttling, ownership, last-seat concurrency, absence loss and correction, period closure, outbox retry and lease recovery, historical reconciliation, reporting permissions, and all three report formats.
- `npm run build`, `npm audit --audit-level=moderate`, and Docker Compose build and readiness passed. The demo seed ran twice successfully.
- The 200-user local k6 run recorded 17,796 requests with zero failures. Overall p95 was 169.69 ms and login p95 was 131.39 ms, within the four-second thresholds.
- A local archive restored 200 enrollment rows into a fresh PostgreSQL database in approximately 0.86 seconds. The verification dataset was small.
- A public registration sent its activation message through the notification worker to Mailpit. The API and dashboard stayed available while the report worker was stopped, and the queued report completed after restart. The OpenAPI description and production Nginx TLS configuration passed validation.

## Deployment verification pending

Production deployment, external SMTP delivery, off-host backup retention, and representative production-scale recovery and uptime measurement remain pending. RPO 24 hours, RTO four hours, and 99.9% availability are deployment objectives.
