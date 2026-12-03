# Database

## Prisma schema

`prisma/schema.prisma` defines a PostgreSQL datasource (`DATABASE_URL`, `provider = "postgresql"`) and a `prisma-client-js` generator. Every tenant-scoped table carries `tenantId`.

### Model groups

| Group | Models |
|---|---|
| Core & identity | `Tenant`, `User`, `Role`, `Permission`, `Session`, `RefreshToken`, `PasswordResetToken`, `EmailVerificationToken`, `TwoFactorRecoveryCode`, `Department`, `AuditLog`, `EmailMessage` |
| Partners | `Customer`, `Supplier` |
| Catalog | `ProductCategory`, `UnitOfMeasure`, `Product` |
| Inventory | `Warehouse`, `StockItem`, `StockMovement`, `InventoryAdjustment` |
| Sales | `SalesOrder`, `SalesOrderLine`, `Delivery`, `DeliveryLine`, `SalesInvoice`, `SalesInvoiceLine`, `CustomerPayment` |
| Purchasing | `PurchaseOrder`, `PurchaseOrderLine`, `GoodsReceipt`, `GoodsReceiptLine`, `PurchaseInvoice`, `PurchaseInvoiceLine`, `SupplierPayment` |
| Finance | `Account`, `JournalEntry`, `JournalLine`, `Expense` |
| Manufacturing | `BillOfMaterial`, `BomComponent`, `WorkOrder` |
| HR & payroll | `Employee`, `Attendance`, `LeaveRequest`, `PayrollRun`, `Payslip` |
| Enterprise & platform | `Company`, `Currency`, `ExchangeRate`, `Notification`, `Attachment`, `ApiKey`, `WebhookEndpoint`, `WebhookDelivery`, `AiConversation`, `AiMessage` |

Notes:

- `Permission` is a **global** (tenant-independent) table with a unique `name` (`resource:action`); roles connect to it.
- `Role` is tenant-scoped (`@@unique([tenantId, name])`).
- `Product`, `Customer`, `Supplier`, `Warehouse`, `UnitOfMeasure` and `Account` use tenant-scoped unique keys (for example `@@unique([tenantId, sku])`, `@@unique([tenantId, code])`).
- `StockItem` is unique per `(productId, warehouseId)`; `Attendance` is unique per `(employeeId, date)`.
- Money uses `Decimal(14,2)`; quantities use `Decimal(14,3)`; unit costs use `Decimal(14,4)`; tax rates use `Decimal(5,2)`.
- Rounding-safe: services convert Prisma `Decimal` values with `Number(...)` and round to 2 decimals in reporting.

### Enums

`TenantStatus`, `UserStatus`, `PartnerStatus`, `PartnerType`, `ProductType`, `ProductStatus`, `StockMovementType`, `OrderStatus`, `DocumentStatus`, `InvoiceStatus`, `PaymentMethod`, `AccountType`, `JournalStatus`, `ExpenseStatus`, `WorkOrderStatus`, `EmploymentType`, `EmployeeStatus`, `AttendanceStatus`, `LeaveType`, `RequestStatus`, `PayrollStatus`, `PayslipStatus`, `AuditAction`, `NotificationLevel`, `WebhookDeliveryStatus`.

Highlights:

- `OrderStatus`: `DRAFT`, `CONFIRMED`, `PARTIALLY_FULFILLED`, `FULFILLED`, `INVOICED`, `CANCELLED`, `CLOSED`.
- `InvoiceStatus`: `DRAFT`, `ISSUED`, `PARTIALLY_PAID`, `PAID`, `OVERDUE`, `CANCELLED`, `VOID`.
- `StockMovementType`: `RECEIPT`, `ISSUE`, `TRANSFER_IN`, `TRANSFER_OUT`, `ADJUSTMENT`, `PRODUCTION_IN`, `PRODUCTION_OUT`, `RETURN_IN`, `RETURN_OUT`.
- `AccountType`: `ASSET`, `LIABILITY`, `EQUITY`, `REVENUE`, `EXPENSE`.
- `JournalStatus`: `DRAFT`, `POSTED`, `VOID`.
- `WorkOrderStatus`: `DRAFT`, `RELEASED`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED`.
- `AuditAction` includes both CRUD (`CREATE`/`UPDATE`/`DELETE`), auth (`LOGIN`, `LOGOUT`, `LOGIN_FAILED`, `PASSWORD_CHANGE`, `PASSWORD_RESET`, `TOKEN_REFRESH`, `TWO_FACTOR_ENABLE`, `TWO_FACTOR_DISABLE`) and document actions (`EXPORT`, `POST`, `VOID`).

## Migrations

Two migrations exist in `prisma/migrations/`:

```text
prisma/migrations/20260101000000_init/migration.sql                 # base ERP schema
prisma/migrations/20261203002558_enterprise_upgrade/migration.sql   # enterprise & platform tables
prisma/migrations/migration_lock.toml                               # provider = "postgresql"
```

Workflow:

```bash
npm run prisma:generate        # generate the Prisma Client after install
npm run prisma:migrate         # interactive dev migration (prisma migrate dev)
npm run prisma:migrate:deploy  # apply migrations (production / CI)
npx prisma validate            # validate the schema
npx prisma migrate status      # show applied/pending migrations
```

Docker Compose runs `npx prisma migrate deploy` in a one-shot `migrate` service that gates `app` and `worker`. **No seed service is defined in Compose**; run the seed explicitly (see below).

## Seeding

`npm run prisma:seed` runs `prisma/seed.ts` (also wired to `prisma.seed` for `prisma db seed`). It:

1. Upserts the permission catalogue (`PERMISSION_CATALOGUE` from `src/auth/auth.constants.ts`).
2. Creates the tenant from `SEED_TENANT_SLUG`/`SEED_TENANT_NAME` if missing.
3. Upserts the `ADMIN`, `ACCOUNTANT` and `VIEWER` system roles.
4. Upserts the administrator from `SEED_ADMIN_EMAIL` and **re-hashes the password** to `SEED_ADMIN_PASSWORD` on every run.
5. Seeds a default warehouse, a starter chart of accounts and units of measure when absent.

The seed prints the admin email only, never the password. Do not rerun it against a database whose admin password you want to preserve.

`POST /auth/register` performs its own tenant bootstrap instead of running this script, seeding the `ADMIN`, `MANAGER` and `VIEWER` roles.

## Backup and restore

The repository ships **no backup/restore scripts**. Use the standard PostgreSQL `pg_dump`/`pg_restore` binaries directly against the database (or the Compose `postgres` service). See [BACKUP_RESTORE.md](BACKUP_RESTORE.md).

## Safety notes

- `AllExceptionsFilter` maps Prisma known-request errors (`P2002` → 409, `P2025` → 404, `P2003`/`P2014` → 400) to safe messages; column names and internal meta are not returned to clients outside development.
- Multi-row mutations (registration, token rotation, logout, password reset, inventory posting, payables/receivables updates) run inside `PrismaService.transaction`.
- Posting a delivery issues stock movements; posting a goods receipt receives stock; both are tenant-scoped.
