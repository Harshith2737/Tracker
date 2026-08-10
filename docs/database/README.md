# Database Architecture

The production persistence layer uses PostgreSQL through Prisma. The schema is tenant-aware: product records that belong to an institution carry `tenantId`, and application queries must always derive tenant scope from the authenticated principal rather than request input.

## Migration policy

- Development: `npm run db:migrate`
- CI/production: `npm run db:deploy`
- Client generation: `npm run db:generate`
- Never edit an applied migration. Create a new migration for schema changes.

## Isolation rules

1. Never accept a tenant ID from a normal client as an authorization boundary.
2. Validate every referenced resource belongs to the authenticated tenant.
3. Add tenant-aware unique indexes where identifiers are institution-scoped.
4. Add integration tests for cross-tenant reads and writes for every new domain module.
5. Privileged exports and destructive actions must create audit events.

## Initial domains

Identity, tenant/campus structure, academics, people, attendance, devices, assets, notifications, and audit events are represented in `prisma/schema.prisma`.

## Production hardening still required

- Managed PostgreSQL with encrypted connections
- Automated backups and restore drills
- Point-in-time recovery
- Database monitoring and slow-query alerts
- Migration approval process
- Optional PostgreSQL row-level security for defense in depth
- Data retention/archival jobs
- Encryption/key management strategy
