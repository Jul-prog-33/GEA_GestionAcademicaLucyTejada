# Frontend implementation status

Development branch `desarrollo/frontend-final`. Backend baseline `c90655247bc50a4a02614a8fa5827bcd85889611`.

## Integrated

- Supplied visual tokens, branding and icons, authenticated navigation scoped by role, and the supplied split access layout. Login includes password visibility and a direct link to account recovery.
- Expired-session cleanup and cancellable API requests. TI audit and delivery monitoring use real filters and pagination.
- Guardians can register and edit minors, authorize the current privacy policy individually, and view linked academic histories.
- Administrative classroom and educator lists, forms and pagination. Classrooms can be activated and deactivated. Academic periods can be created, edited, activated and closed.
- Educators can request reports for assigned groups. Administrative users can select detailed or aggregate reports, and Dirección receives aggregate reports. Job history and downloads use the report API.

## Backend corrections

- Group capacity edits check enrollments after locking the group. A regression covers concurrent enrollment and capacity reduction.
- A cancelled or rescheduled recurring session frees its original individual occurrence. Migration 019 records the original slot for new reschedules.
- Historical imports use normalized document numbers across staged and existing records. The canonical group sessions endpoint enforces group scope. The legacy URL remains supported.

## Verification

- Migration and seed succeeded on disposable PostgreSQL. The suite passed 23 API tests and 14 frontend tests. Vite production builds and Redocly validation passed. The dependency audit reported zero vulnerabilities.
- Chromium verified login, navigation, resizing to 390, 768 and 1440 CSS pixels, and logout for estudiante, acudiente, educador, administrativo and dirección. The student was denied access to audit. TI login returned HTTP 401 in the regression database. A clean Compose seed verified login with TOTP, access to audit (HTTP 200), and logout (HTTP 204) via the API.
- Docker Compose development build ran npm ci. PostgreSQL, Nginx, API, Mailpit, and both workers reached readiness. GET /api/ready returned HTTP 200.
- k6 reached 200 virtual users. Four aggregate and detailed exports in CSV, XLSX, and PDF downloaded successfully. Ten enrollments succeeded and ten were denied because capacity was reached. The HTTP p95 of 4.31 s and report completion p95 of 9.80 s exceeded the 4 s thresholds.
- Browser captures for login, guardian and Dirección are in [capturas](capturas/). The login captures predate the final visual adjustment. The final login bundle compiled and was served by the development stack.

## Remaining

- Complete the approved screen-by-screen design comparison, student and guardian administration, group and enrollment management, and the rest of the workflow acceptance matrix.
- Complete educator evaluations and revisions, agenda and offer workflows, dashboard filters, MFA setup and recovery UX, and the TI account, privacy and historical reconciliation interfaces.
- Complete the ownership-scoped upcoming-sessions endpoint and the production Compose checks. The load latency thresholds remain open.
