# Smart Campus Platform

A production-oriented foundation for a multi-tenant Smart Campus / Unified Campus Intelligence Platform.

## Current foundation

- TypeScript + Fastify API
- PostgreSQL + Prisma data model
- Tenant-scoped identity, RBAC roles and audit events
- Campus hierarchy: campus → building → floor → room
- Academic structure: department → program → course → section → enrollment
- Attendance and scheduling primitives
- Device and asset registry primitives
- Health/readiness endpoints
- Validation, security headers, CORS and rate limiting
- Docker Compose development stack

## Local development

Requirements: Node 20+, Docker.

```bash
cp .env.example .env
npm install
npm run db:generate
docker compose up -d postgres
npm run db:migrate
npm run db:seed
npm run dev
```

API: `http://localhost:3000`

Health: `GET /health`
Readiness: `GET /ready`

## Authentication in development

Development currently uses an opaque `dev_<userId>` bearer token so the domain and authorization layers can be developed without embedding production credentials. This is deliberately not production authentication.

Production work must replace this boundary with OIDC/OAuth 2.1, PKCE for browser clients, token validation, session revocation, MFA/enterprise SSO as required, and persisted authorization policy.

## Architecture

```text
Web / Mobile / Integrations
          |
       API v1
          |
  Authentication boundary
          |
 Tenant + Authorization
          |
  Domain services/repositories
          |
      PostgreSQL
          |
 Async events / jobs / telemetry (next phase)
```

## Product roadmap

1. Production identity and tenant administration
2. Organization and academic management
3. Scheduling and attendance engine
4. Notifications, reporting and audit/compliance
5. Device/asset telemetry and realtime events
6. Authorized location intelligence and geofencing
7. Enterprise integrations and mobile clients
8. Observability, SRE, compliance and production hardening

See `docs/` for architecture, security, tenancy, API and roadmap decisions.
