# Security Policy

## Supported versions

Security fixes are prepared on the latest `master` commit. No older releases are maintained yet; this project has not been publicly released.

## Reporting a vulnerability

Use GitHub's private vulnerability reporting ("Security" tab -> "Report a vulnerability") on the repository where the issue was found. Do **not** open a public issue for a security vulnerability and do not disclose details publicly before a fix is available. No private email address is published for this project.

Include:

- Affected component and version/commit.
- Reproduction steps or proof of concept.
- Impact assessment.
- Any suggested mitigation.
- Whether the issue affects tenant isolation, authentication, authorization, secrets or production configuration validation.

You should receive an acknowledgement once the report is triaged. Please allow time for a fix before disclosure.

## Scope

Report issues in authentication and sessions, RBAC and permissions, tenant isolation, encryption of secrets at rest, trusted proxy/CORS handling, and production config validation.

## Known limitations (not vulnerabilities to report as new)

These are documented, unresolved limitations, not hidden issues:

1. Background queue workers act as tenant-wide system actors when processing jobs.
2. Email messages are persisted to the database and delivered through the queue; no external SMTP provider is configured.
3. Docker runtime is not verified in every environment.
4. Redis 6.2+ compatibility is not verified on every host.
5. TOTP 2FA is reserved in the schema but has no enrolment or challenge endpoints yet.

## Secrets

Never include real credentials in issues, pull requests or documentation. Use placeholders and describe the affected variable name only.
