# Permissions

## Permission catalogue

Permissions are named `resource:action`, where `action` is one of `read`, `write`, `delete`. The canonical catalogue (`PERMISSION_CATALOGUE`) lives in `src/auth/auth.constants.ts` and is seeded globally (the `Permission` table is tenant-independent; roles connect to it).

| Resource | Actions |
|---|---|
| `users` | read, write, delete |
| `roles` | read, write |
| `departments` | read, write, delete |
| `customers` | read, write, delete |
| `suppliers` | read, write, delete |
| `products` | read, write, delete |
| `categories` | read, write, delete |
| `units` | read, write, delete |
| `warehouses` | read, write, delete |
| `inventory` | read, write |
| `sales-orders` | read, write, delete |
| `deliveries` | read, write, delete |
| `invoices` | read, write, delete |
| `payments` | read, write, delete |
| `purchase-orders` | read, write, delete |
| `goods-receipts` | read, write, delete |
| `purchase-invoices` | read, write, delete |
| `supplier-payments` | read, write, delete |
| `accounts` | read, write, delete |
| `journals` | read, write, delete |
| `expenses` | read, write, delete |
| `boms` | read, write, delete |
| `work-orders` | read, write, delete |
| `employees` | read, write, delete |
| `attendance` | read, write, delete |
| `leave` | read, write, delete |
| `payroll` | read, write, delete |
| `reports` | read |
| `audit` | read |
| `settings` | read, write |
| `notifications` | read, write, delete |
| `attachments` | read, write, delete |
| `api-keys` | read, write, delete |
| `webhooks` | read, write, delete |
| `companies` | read, write, delete |
| `currencies` | read, write, delete |
| `ai` | read, write |

The valid name pattern is `^[a-z][a-z0-9-]*:(read|write|delete)$`. Only catalogue entries may be created through the API — wildcards are never allowed.

## Roles

| Role | Origin | Access |
|---|---|---|
| `ADMIN` | seeded by `register` and `prisma/seed` | Full unrestricted access; **bypasses permission checks**. |
| `SUPER_ADMIN` | reserved | Also bypasses permission checks (`ADMIN_ROLES`), but is not created by the bootstrap paths. |
| `MANAGER` | seeded by `register` | All catalogue permissions except `audit:*` and `roles:*`. |
| `ACCOUNTANT` | seeded by `prisma/seed` | Finance resources (`accounts`, `journals`, `expenses`, `invoices`, `payments`, `supplier-payments`, `reports`, `audit`) plus every `*:read` permission. |
| `VIEWER` | seeded by `register` and `prisma/seed` | Every `*:read` permission. |

Roles are tenant-scoped (`@@unique([tenantId, name])`). Custom roles can be created through `/roles`; they may only grant permissions that exist in the catalogue.

### API-key principals

Machine clients authenticate with the `x-api-key` header instead of a JWT (`JwtAuthGuard` resolves the key before the Bearer token). Each API key carries a set of permission scopes using the same `resource:action` names; an **empty** scope list grants the key full tenant access (`*`). The key's scopes are evaluated by `RbacGuard` exactly like a user's permissions.

## Enforcement

`RbacGuard` runs in the global guard chain (after `JwtAuthGuard` and `EmailVerificationGuard`). On each request it:

1. Skips `@Public()` routes.
2. Reads `@Roles()`/`@Permissions()` metadata from the handler and class.
3. If the user holds an `ADMIN`/`SUPER_ADMIN` role, allows the request (bypass).
4. Otherwise requires the user to hold at least one of the declared roles and **every** declared permission (a `resource:*` grant satisfies `resource:action`; `*`/`*:*` wildcards in stored permissions also satisfy any requirement).
5. Throws `403 Forbidden` when a requirement is not met.

Permissions and roles are resolved from the **database on every request** by `JwtStrategy` (via the user's role permissions), so role or permission changes take effect without a new token.

Controllers declare requirements declaratively:

```ts
@Get()
@Permissions('customers:read')
findAll(@TenantId() tenantId: string, @Query() query: CustomerQueryDto) { ... }
```

## Privileged role protection

`src/common/guards/privileged-role.util.ts` provides `assertCanManagePrivilegedRoles(actorRoles, targetRoleNames)`: only an administrator (a caller holding `ADMIN`/`SUPER_ADMIN`) may assign or modify the privileged `ADMIN`/`SUPER_ADMIN` roles. User and role management endpoints pass the actor's DB-sourced roles so this is enforced server-side.

## Audit

Role assignments, permission grants, user lifecycle changes and authentication events are written to the tenant-scoped `AuditLog` (`AuditAction` values). See [DATABASE.md](DATABASE.md) and [AUTHENTICATION.md](AUTHENTICATION.md).
