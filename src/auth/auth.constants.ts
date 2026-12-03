/** Canonical permission catalogue. Seeded once globally; roles connect to these records. */
export const PERMISSION_CATALOGUE: { resource: string; actions: string[] }[] = [
  { resource: 'users', actions: ['read', 'write', 'delete'] },
  { resource: 'roles', actions: ['read', 'write'] },
  { resource: 'departments', actions: ['read', 'write', 'delete'] },
  { resource: 'customers', actions: ['read', 'write', 'delete'] },
  { resource: 'suppliers', actions: ['read', 'write', 'delete'] },
  { resource: 'products', actions: ['read', 'write', 'delete'] },
  { resource: 'categories', actions: ['read', 'write', 'delete'] },
  { resource: 'units', actions: ['read', 'write', 'delete'] },
  { resource: 'warehouses', actions: ['read', 'write', 'delete'] },
  { resource: 'inventory', actions: ['read', 'write'] },
  { resource: 'sales-orders', actions: ['read', 'write', 'delete'] },
  { resource: 'deliveries', actions: ['read', 'write', 'delete'] },
  { resource: 'invoices', actions: ['read', 'write', 'delete'] },
  { resource: 'payments', actions: ['read', 'write', 'delete'] },
  { resource: 'purchase-orders', actions: ['read', 'write', 'delete'] },
  { resource: 'goods-receipts', actions: ['read', 'write', 'delete'] },
  { resource: 'purchase-invoices', actions: ['read', 'write', 'delete'] },
  { resource: 'supplier-payments', actions: ['read', 'write', 'delete'] },
  { resource: 'accounts', actions: ['read', 'write', 'delete'] },
  { resource: 'journals', actions: ['read', 'write', 'delete'] },
  { resource: 'expenses', actions: ['read', 'write', 'delete'] },
  { resource: 'boms', actions: ['read', 'write', 'delete'] },
  { resource: 'work-orders', actions: ['read', 'write', 'delete'] },
  { resource: 'employees', actions: ['read', 'write', 'delete'] },
  { resource: 'attendance', actions: ['read', 'write', 'delete'] },
  { resource: 'leave', actions: ['read', 'write', 'delete'] },
  { resource: 'payroll', actions: ['read', 'write', 'delete'] },
  { resource: 'reports', actions: ['read'] },
  { resource: 'audit', actions: ['read'] },
  { resource: 'settings', actions: ['read', 'write'] },
  { resource: 'notifications', actions: ['read', 'write', 'delete'] },
  { resource: 'attachments', actions: ['read', 'write', 'delete'] },
  { resource: 'api-keys', actions: ['read', 'write', 'delete'] },
  { resource: 'webhooks', actions: ['read', 'write', 'delete'] },
  { resource: 'companies', actions: ['read', 'write', 'delete'] },
  { resource: 'currencies', actions: ['read', 'write', 'delete'] },
  { resource: 'ai', actions: ['read', 'write'] },
];

export const MAX_LOGIN_ATTEMPTS = 5;
export const LOCK_DURATION_MINUTES = 15;

/** Only canonical catalogue entries may be created through the API. Wildcards are never allowed. */
export const PERMISSION_NAME_PATTERN = /^[a-z][a-z0-9-]*:(read|write|delete)$/;

export function canonicalPermissionNames(): string[] {
  return PERMISSION_CATALOGUE.flatMap(({ resource, actions }) =>
    actions.map((action) => `${resource}:${action}`),
  );
}

export function isCanonicalPermissionName(name: string): boolean {
  return canonicalPermissionNames().includes(name);
}
