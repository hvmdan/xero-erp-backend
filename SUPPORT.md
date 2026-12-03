# Support

This project is self-hosted and self-supported: you run the software, so you own the operational relationship with your users. This document describes how to get help with the code and what a reasonable support commitment looks like. Adjust the details to match your own organisation.

## Getting help with the software

| Need | Channel |
| --- | --- |
| Bug or unexpected behaviour | Open an issue using the bug-report template in the relevant repository (`xero-erp-backend` / `xero-erp-frontend`). |
| Feature request | Open an issue using the feature-request template. |
| Security vulnerability | **Do not** open a public issue. Report privately as described in [SECURITY.md](../SECURITY.md). |
| Operational problem with a running instance | Follow [TROUBLESHOOTING.md](TROUBLESHOOTING.md) first, then raise an issue with logs and the `x-request-id`. |

When reporting a problem, include: what you did, what you expected, what happened, the relevant `x-request-id`, and whether it reproduces after a clean restart.

## Severity levels and target response times

If you offer support to end users, the following severity model is a reasonable starting point. Times are *targets for acknowledgement and mitigation*, not guarantees, and should be agreed contractually if you are supporting paying customers.

| Severity | Definition | Examples | Target acknowledgement | Target workaround/mitigation |
| --- | --- | --- | --- | --- |
| **Sev 1 — Critical** | The service is unusable or data is at risk. | API down for all users; data loss or corruption; security breach; backups failing. | 1 hour | 4 hours |
| **Sev 2 — High** | A core workflow is broken with no workaround. | Cannot post invoices or payments; login failing for a group of users. | 4 hours | 1 business day |
| **Sev 3 — Medium** | A workflow is degraded but workarounds exist. | A report is wrong; an integration is intermittent. | 1 business day | Next release cycle |
| **Sev 4 — Low** | Cosmetic or minor. | UI text, layout, non-blocking bug. | 3 business days | Backlog |

## Operational expectations

- **Availability** — the software has no built-in SLA. Your uptime target is a function of your deployment: run more than one API replica, a managed PostgreSQL with automated backups, and Redis, behind a load balancer with TLS.
- **Data protection** — you are the data controller. Define a retention policy, honour data-subject deletion requests, and keep a processing agreement with any subprocessors you use. See the production-readiness checklist item 22.
- **Backups and recovery** — schedule backups and prove restores with `npm run db:drill`; know and document your RPO/RTO. See [BACKUP_RESTORE.md](BACKUP_RESTORE.md).
- **Upgrades** — follow [RELEASING.md](RELEASING.md) and [DEPLOYMENT.md](DEPLOYMENT.md); apply migrations with `prisma migrate deploy` and keep a rollback plan.
- **Security patching** — subscribe to Dependabot alerts on your fork and apply dependency updates promptly.

## Escalation

1. Check [TROUBLESHOOTING.md](TROUBLESHOOTING.md) and the logs.
2. Search existing issues for a match.
3. Open a new issue with the details above (or use your private security channel for vulnerabilities).
4. For Sev 1/Sev 2, page your on-call owner directly rather than relying on issue triage.
