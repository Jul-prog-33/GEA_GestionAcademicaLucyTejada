# Backend implementation status

Integration branch `desarrollo/backend-final`. The official Vision and Scope and Architectural Design PDFs are preserved. The corrective changes use forward-only PostgreSQL migrations 012–018.

| Area | Delivered |
| --- | --- |
| Guardian and academic reads | Guardian-owned minor registration, per-minor versioned authorization, restricted personal edits, age-based access revocation, scoped enrollment and tracking reads, and IT-only audit and notification monitoring. |
| Lifecycle and scheduling | Transactional dependency checks, profile synchronization, physical classroom occupancy for recurring and concrete schedules, and conflict checks on reassignment and activation. |
| Attendance and history | Timestamp-based eligibility before and after withdrawal, explicit unregistered states and denominators, and audited IT linkage of normalized historical identities. |
| Reporting | Persisted requester, role, group, and report type. Dirección receives aggregate-only data. The restricted report worker rechecks scope and exports CSV, XLSX, and PDF. |
| Notifications and credentials | Revision identifiers and recipient-level reminder deduplication, eligibility checks before delivery, encrypted credential mail, single-use invitations, and protection of the last verified IT administrator. |
| Operations | Separate database permissions for the API, report worker, and notification worker, bounded expiration cleanup, production configuration, updated OpenAPI, and backup and restore checks. |

## Verification

- Dependency installation, the application build, and the dependency audit passed. PostgreSQL 17 accepted all 18 migrations on a fresh database. An existing migrated database retained its two current and three historical enrollments during upgrade. The demo seed ran successfully twice.
- Vitest passed 23 API tests and 14 React tests. OpenAPI validation passed with two path-layout warnings on the existing session routes.
- Docker Compose reached readiness with two API replicas. Direct requests to both replicas confirmed shared sessions, revocation and rate limits.
- A new PostgreSQL database restored 190 current and 800 historical enrollment records in 7.311 seconds. The API returned HTTP 200 for readiness, sign-in, and a dashboard that counted all 990 records on the restored database.
- The first 200-user run passed the HTTP thresholds but missed the four-second end-to-end report threshold at 14.18 s p95. Reusing warmed rendering threads and processing two jobs concurrently brought the repeated workload below the threshold.

- Stopping the report worker left academic queries available. The queued PDF completed after restart. A real SMTP socket failure left API readiness available, and one protected activation arrived in Mailpit after its scheduled retry.

## Repeated 200-user workload

The fixture started with 180 current and 800 fictional historical enrollments. Twenty applicants competed for ten remaining seats. Exactly ten succeeded and ten received the expected no-seat response. All four aggregate exports completed and were downloaded. The workload generated 13,744 requests at 206.23 requests per second, with a 0% HTTP failure rate.

| Measurement | p95 | Maximum |
| --- | ---: | ---: |
| All HTTP requests | 1.05 s | 3.22 s |
| Sign-in | 1.98 s | 3.22 s |
| Dashboard | 679 ms | 1.76 s |
| Enrollment attempts | 1.08 s | 1.10 s |
| Report requests | 387 ms | 402 ms |
| Report downloads | 379 ms | 414 ms |
| Report submission to availability | 1.24 s | 1.24 s |

## Deployment verification pending

Production deployment, external SMTP, off-host backup retention, and production-scale recovery and availability remain unmeasured. The 24-hour RPO, four-hour RTO, and 99.9% monthly availability remain operational objectives.
