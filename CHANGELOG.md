# Changelog

All notable changes to Xero ERP are documented here. This project adheres to [Semantic Versioning](https://semver.org/) and the format of [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [1.0.0] - 2026-12-03

### Added

- Multi-tenant ERP backend (NestJS 11 + Prisma 5 + PostgreSQL 16) with tenant-scoped data isolation on every domain table.
- JWT access/refresh sessions, session listing, email verification, password reset and account lockout; RBAC with ADMIN/MANAGER/VIEWER roles and a `resource:action` permission catalogue.
- Trading modules: Customers and Suppliers (partners), Catalog (product categories, units of measure, products), Inventory (warehouses, stock items, stock movements, adjustments).
- Sales cycle: sales orders, deliveries, sales invoices and customer payments.
- Purchasing cycle: purchase orders, goods receipts, purchase invoices and supplier payments.
- Finance: chart of accounts, journal entries and expenses.
- Manufacturing: bills of materials and work orders.
- HR: employees, attendance, leave requests, payroll runs and payslips.
- Reports (sales, purchases, top products, inventory valuation, low stock, profit and loss) with asynchronous export delivered through the job queue.
- Dashboard aggregates and audit logs.
- Redis-backed caching and BullMQ queues (`erp-email`, `erp-reports`) with a separate worker process, retry with exponential backoff and graceful shutdown.
- Observability: dependency-free Prometheus registry (`GET /api/v1/metrics`), structured JSON logging (`LOG_FORMAT`), W3C `traceparent` correlation and `x-request-id`, plus liveness/readiness health probes that check PostgreSQL and Redis.
- Fail-fast environment validation, Swagger UI disabled by default in production, helmet, configurable throttling (memory or Redis-backed) and explicit proxy trust.
- Docker multi-stage image, a full-stack `docker-compose.yml` (PostgreSQL, Redis, migrate, API, worker, optional web profile) and GitHub Actions CI plus a tag-driven release workflow.
- Unit tests (Jest) and an end-to-end suite (Supertest) that runs against live PostgreSQL and Redis.

[1.0.0]: https://github.com/hvmdan/xero-erp-backend/releases/tag/v1.0.0
