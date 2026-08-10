# System Architecture

## Principles

The platform is a modular, multi-tenant SaaS. Domain boundaries are explicit; identity is separated from academic profiles; operational data is separated from location intelligence.

## Domains

- Identity & Access
- Tenant / Organization
- Campus & Spaces
- Academic Structure
- Scheduling
- Attendance
- Devices & Telemetry
- Assets
- Notifications
- Location & Geofencing
- Reporting & Analytics
- Audit & Compliance
- Integrations

## Tenant isolation

Every tenant-owned record carries `tenantId` directly or is reachable through a tenant-owned parent. API handlers derive tenant context from the authenticated principal. Client-supplied tenant identifiers are never trusted for authorization.

## Evolution path

The initial deployment is a modular monolith backed by PostgreSQL. This minimizes distributed-system complexity while preserving boundaries. High-volume telemetry and asynchronous workflows can later move behind an event bus without changing domain contracts.

## Data principles

- PostgreSQL is the transactional source of truth.
- Migrations are versioned and reviewed.
- Audit events are append-oriented.
- Location data is purpose-limited and retention-controlled.
- Analytics should not overload transactional tables; aggregates/materialized views are introduced when justified by measured workload.
