# Administration guide

A task-oriented onboarding guide for the first administrator of a self-hosted Xero ERP instance. It covers the one-time setup that turns a fresh deployment into a working company, plus the routine administration tasks you will repeat.

For installation, see [INSTALLATION.md](INSTALLATION.md) and [DEPLOYMENT.md](DEPLOYMENT.md). For the permission model, see [PERMISSIONS.md](PERMISSIONS.md).

## 1. Sign in as the seed administrator

The seed creates the first administrator from `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`. Sign in to the web UI with those credentials, then immediately change the password from **Profile**.

> Re-running `npm run prisma:seed` resets the administrator password and the demo tenant. Never run it against a database you intend to keep.

## 2. Establish the organisational structure

Work top-down so later records can reference the structure you create:

1. **Companies** — if you operate more than one legal entity, create each company under administration. Records are scoped to a company.
2. **Departments** — create the departments your people belong to.
3. **Currencies** — set the base (reporting) currency, then add any transaction currencies and their exchange rates.
4. **Units of measure** — define the units your products are bought and sold in.
5. **Warehouses** — create at least one warehouse to hold stock.

## 3. Configure the chart of accounts

Finance depends on a chart of accounts before you can post journals, expenses or sales/purchase entries.

1. Confirm the seeded starter chart of accounts matches your accounting needs, adding or renaming accounts as required.
2. Confirm account types (asset, liability, equity, income, expense) are correct — journal entries are validated for balance and account validity, so wrong types surface as posting errors.

## 4. Create users, roles and permissions

1. Create a **role** (or review the seeded ADMIN / ACCOUNTANT / VIEWER roles) and attach the `resource:action` permissions it grants (for example `customers:read`, `sales:write`).
2. Invite **users** and assign each a role and a department. Users verify their email before first sign-in.
3. Encourage every user to enable **two-factor authentication (TOTP)** from their profile.

The backend enforces permissions on every request; the web UI mirrors them to hide what a user cannot do. Client-side gating is for usability only.

## 5. Load master data

Create your suppliers and customers (partners), then your product catalogue (categories and products). You can enter records by hand or use **CSV import**; the same area supports **CSV export** for reporting and migration.

## 6. Wire up the developer platform

1. Create **API keys** (scoped) for any external integration that calls the API directly.
2. Create **webhooks** (HMAC-signed) to push events to an external system, and review the **delivery log** to confirm deliveries.

## 7. Confirm operations are healthy

- **Observability** — confirm your monitoring scrapes `GET /api/v1/metrics` and that alerts from `deploy/observability/alerts.yml` are wired to a notification channel. See [OBSERVABILITY.md](OBSERVABILITY.md).
- **Backups** — schedule `npm run db:backup` and periodically run `npm run db:drill` to prove a backup restores. See [BACKUP_RESTORE.md](BACKUP_RESTORE.md).
- **Audit logs** — review the audit log under administration to see who changed what.

## Routine tasks

| Task | Where |
| --- | --- |
| Add or deactivate a user | Administration → Users |
| Adjust a role's permissions | Administration → Roles & permissions |
| Add a currency or exchange rate | Administration → Currencies |
| Create an API key or webhook | Developer platform |
| Export data | The module's list view, or Administration → Data transfer |
| Review recent activity | Administration → Audit logs |
