# Security & Privacy Baseline

## Current state

The development API has authentication and tenant-scoped authorization seams, security headers, rate limiting, validation and audit-event storage. Development bearer tokens are intentionally non-production.

## Production requirements

- OIDC/OAuth 2.1 with authorization-code + PKCE for browser clients
- Optional SAML enterprise SSO
- Short-lived access tokens and rotating/revocable sessions
- MFA and step-up authentication for privileged actions
- Server-side RBAC with campus/department scope where required
- Strict tenant isolation and IDOR testing
- Secrets in a managed secret store, never source control
- TLS everywhere in deployed environments
- Encryption at rest for managed infrastructure
- Structured security/audit events
- Rate limiting and abuse protection
- Dependency, container and secret scanning in CI
- Backup encryption and restore testing

## Location privacy

Location is a separate bounded context. Tracking must have a documented purpose, authorized subject scope, retention period, access policy and audit trail. The product must support minimization and deletion/retention policies appropriate to the deployment jurisdiction.

## Threat model

Before production launch, perform a documented threat model covering authentication, tenant isolation, privilege escalation, API abuse, device impersonation, telemetry injection, sensitive-data exposure and supply-chain risks.
