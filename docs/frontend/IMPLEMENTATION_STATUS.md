# Frontend implementation status

Branch `desarrollo/frontend-final`. Reviewed baseline `485127a`.

## Integrated in this revision

- Administrative and strategic dashboards now use the approved metric cards, charts, geographic rankings, and six-indicator composition. Period and program filters call the real dashboard API, and Dirección retains aggregate report access.
- Administrative student and guardian directories use server-side search, status filters and pagination. The forms implement assisted registration and permitted profile changes. The student form supports a guardian selector and the adulthood invitation workflow.
- Program and group management use the approved table and dialog components. Program deactivation requires confirmation. Groups support creation, editing, activation and structured weekly schedules. Educators can view their assigned groups. Scheduling and capacity decisions remain on the API.
- Student and guardian landing pages use the supplied welcome composition. Upcoming classes come from the scoped sessions endpoint, and guardians can select a represented minor.
- The profile uses the approved profile banner and personal and contact sections. The sidebar uses role-specific navigation groups and is excluded from keyboard navigation while closed on mobile.

## Verification

- The full suite passed 23 backend tests and 15 frontend tests with a disposable PostgreSQL database. The dependency audit found zero vulnerabilities. Vite production build passed. OpenAPI validation passed with three warnings on the existing metadata and health operations.
- Chromium signed in as all six roles and verified protected routes on direct navigation and refresh, mobile menu open and close with Escape, and no document overflow at 1440, 768 and 390 px. It also exercised guardian selection and the program and group dialogs. The test completed without page exceptions. Mutations were exercised by the integration suites where covered.
- The `gea-final` development stack used the existing PostgreSQL volume and passed readiness checks at port 8080. Chromium loaded the rebuilt bundle. Screenshots are in [capturas](capturas/) and comparison status is in the [67-reference checklist](ACEPTACION_VISUAL.md).
- The mixed k6 workload used a disposable PostgreSQL database, a local API and the separate reporting process. It reached 200 users, executed 6,423 HTTP requests with no unexpected status, downloaded four detailed and aggregate reports, and confirmed ten enrollments while rejecting ten for capacity. HTTP p95 was 3.78 s, dashboard p95 1.19 s, and report completion p95 3.43 s. Login p95 was 5.01 s and exceeded its 4 s threshold. The workload and thresholds were unchanged.

## Remaining

- Complete the remaining screen-by-screen design migration and visual comparisons. The dashboard comparison found remaining differences in typography and graphic details. Several legacy screens still depend on the previous CSS.
- Finish enrollment administration and per-minor offer, the detailed group and educator session, attendance and evaluation interfaces, academic histories, remaining academic settings, report layouts, and TI user, privacy and historical reconciliation screens.
- Finish authentication lifecycle screens including MFA QR, recovery codes and their browser acceptance. Complete end-to-end mutation verification for all roles.
- Investigate login latency under concurrent load and repeat the load acceptance on the target deployment.
