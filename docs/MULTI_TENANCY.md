# Multi-tenancy

## Tenant isolation

Registration (`POST /auth/register`) creates a `Tenant` plus its permission catalogue and system roles in one transaction. Every tenant-scoped Prisma model carries `tenantId`; services include it in **all** reads and writes.

The tenant id is taken from the validated JWT — never from the request body or query string:

```ts
// Controllers receive the tenant id resolved from the access token.
findAll(@TenantId() tenantId: string, @Query() query: CustomerQueryDto) {
  return this.partnersService.findAllCustomers(tenantId, query);
}
```

`TenantId` and `CurrentUser` are custom parameter decorators in `src/common/decorators/current-user.decorator.ts`:

- `@TenantId()` returns `request.user.tenantId`.
- `@CurrentUser('id')`, `@CurrentUser('roles')`, etc. return a single field, or the whole `AuthenticatedUser` when called with no argument.

`AuthenticatedUser` shape:

```ts
interface AuthenticatedUser {
  id: string;
  tenantId: string;
  email: string;
  firstName: string;
  lastName: string;
  roles: string[];
  permissions: string[];
  status: string;
  sessionId?: string;            // present on access tokens
  emailVerifiedAt?: Date | string | null;
}
```

## Enforcement on every request

`JwtStrategy.validate` (used by `JwtAuthGuard`) resolves the caller from the database on **every** request and rejects the request unless all of the following hold:

- the token `type` is `access`;
- a `User` with `id = sub` and `tenantId = tid` exists with `status = ACTIVE`;
- the tenant status is `TRIAL` or `ACTIVE`;
- a `Session` with `id = jti` exists, is not revoked and is not expired.

Because the user, roles and permissions are re-read from the database, tenant suspension, session revocation and role changes take effect without waiting for token expiry. A user who is not `ACTIVE`, or whose tenant is `SUSPENDED`, cannot authenticate or hold a live session.

## Cross-tenant safety

- Lookups are always scoped by `tenantId`, so a record id from another tenant behaves like a missing record.
- Prisma unique constraints are scoped per tenant (for example `@@unique([tenantId, code])`, `@@unique([tenantId, email])`), so the same code/email can exist in different tenants without collisions.
- Sensitive relations cascade from `Tenant` (`onDelete: Cascade`) for the identity tables and from the parent record for domain tables.

## Tenant creation paths

Two paths create a tenant:

1. Self-service `POST /auth/register` — creates a `TRIAL` tenant, seeds the permission catalogue and the `ADMIN`/`MANAGER`/`VIEWER` system roles, and assigns the registrant the `ADMIN` role.
2. `npm run prisma:seed` — creates (or reuses) the seeded tenant, the permission catalogue, the `ADMIN`/`ACCOUNTANT`/`VIEWER` system roles, a default warehouse, a starter chart of accounts and units of measure, and the seed administrator.

There is no cross-tenant administration endpoint and no super-tenant user model; each user belongs to exactly one tenant (`@@unique([tenantId, email])`).

## System actors

The queue worker (`src/worker.ts`) processes jobs with the `tenantId` carried in the job payload; it is not bound to a user session. Report exports and email delivery are therefore tenant-scoped by data, not by user, and are documented as such.
