# Product Roadmap

The roadmap is ordered by dependency, security, and customer value. A milestone is complete only when implementation, tests, documentation, and security review are complete.

## Phase 0 — Foundation (in progress)

- [x] TypeScript/Fastify API foundation
- [x] PostgreSQL/Prisma domain model
- [x] Tenant-scoped core entities
- [x] Campus, academic, attendance, device, asset and audit primitives
- [x] Validation, security headers and rate limiting baseline
- [x] Development seed data
- [x] Docker and CI baseline
- [x] Pagination for high-volume directory endpoints
- [x] Notification persistence and read-state API
- [x] Audit creation for core administrative writes
- [ ] First Prisma migration committed to repository
- [ ] Runtime CI integration tests against PostgreSQL

## Phase 1 — Critical production platform

- [ ] OIDC/OAuth 2.1 authentication with PKCE
- [ ] Persistent sessions, refresh-token rotation and revocation
- [ ] MFA and enterprise SSO/SAML boundary
- [ ] Formal permission matrix and authorization policy engine
- [ ] Cross-tenant isolation test suite
- [ ] PostgreSQL migrations and backup/restore procedures
- [ ] OpenAPI 3.1 contract
- [ ] Generated typed API client
- [ ] Structured logs, metrics and distributed tracing
- [ ] Production configuration and secrets management
- [ ] Full admin web application

## Phase 2 — Core campus operations

- [ ] Organization/campus/building/floor/room CRUD
- [ ] Academic years, semesters, programs and enrollment workflows
- [ ] Timetable and scheduling conflict detection
- [ ] Attendance policies, corrections, approvals and analytics
- [ ] Notification templates and email/push adapters
- [ ] Device registry and authenticated telemetry ingestion
- [ ] Asset assignment, movement and maintenance lifecycle
- [ ] Compliance/audit export

## Phase 3 — Intelligence and realtime

- [ ] Realtime event transport
- [ ] Live operations dashboard
- [ ] Reporting engine and scheduled reports
- [ ] Import/export framework
- [ ] Enterprise integrations and webhooks
- [ ] Indoor maps
- [ ] Authorized geofencing and consent controls

## Phase 4 — Product expansion

- [ ] Student/faculty/operations mobile applications
- [ ] Advanced analytics and forecasting
- [ ] Event streaming for high-volume telemetry
- [ ] Analytics warehouse
- [ ] Integration marketplace/plugin ecosystem

## Release gates

Every phase must pass:

1. Typecheck and lint
2. Unit and integration tests
3. Authorization and tenant-isolation tests
4. Security review
5. Database migration verification
6. Documentation synchronization
7. Deployment verification
