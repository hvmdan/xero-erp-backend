import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { ADMIN_ROLES } from '@/common/decorators/access.decorator';

export interface SearchHit {
  id: string;
  type: string;
  title: string;
  subtitle?: string;
  url: string;
}

export interface SearchGroup {
  type: string;
  label: string;
  hits: SearchHit[];
}

export interface SearchActor {
  roles: string[];
  permissions: string[];
}

@Injectable()
export class SearchService {
  constructor(private readonly prisma: PrismaService) {}

  async search(
    tenantId: string,
    term: string,
    limit: number,
    actor: SearchActor,
  ): Promise<SearchGroup[]> {
    const contains: Prisma.StringFilter = { contains: term, mode: 'insensitive' };
    const take = limit;

    const tasks: (Promise<SearchGroup> | null)[] = [
      this.canRead(actor, 'customers:read')
        ? this.prisma.customer
            .findMany({
              where: { tenantId, OR: [{ name: contains }, { code: contains }, { email: contains }] },
              take,
              select: { id: true, name: true, code: true, email: true },
            })
            .then((rows) => group('customer', 'Customers', rows.map((row) => ({
              id: row.id,
              type: 'customer',
              title: row.name,
              subtitle: row.code ?? row.email ?? undefined,
              url: `/customers?q=${encodeURIComponent(row.name)}`,
            }))))
        : null,
      this.canRead(actor, 'suppliers:read')
        ? this.prisma.supplier
            .findMany({
              where: { tenantId, OR: [{ name: contains }, { code: contains }, { email: contains }] },
              take,
              select: { id: true, name: true, code: true, email: true },
            })
            .then((rows) => group('supplier', 'Suppliers', rows.map((row) => ({
              id: row.id,
              type: 'supplier',
              title: row.name,
              subtitle: row.code ?? row.email ?? undefined,
              url: `/suppliers?q=${encodeURIComponent(row.name)}`,
            }))))
        : null,
      this.canRead(actor, 'products:read')
        ? this.prisma.product
            .findMany({
              where: { tenantId, OR: [{ name: contains }, { sku: contains }] },
              take,
              select: { id: true, name: true, sku: true },
            })
            .then((rows) => group('product', 'Products', rows.map((row) => ({
              id: row.id,
              type: 'product',
              title: row.name,
              subtitle: row.sku,
              url: `/products?q=${encodeURIComponent(row.sku)}`,
            }))))
        : null,
      this.canRead(actor, 'sales-orders:read')
        ? this.prisma.salesOrder
            .findMany({
              where: { tenantId, number: contains },
              take,
              select: { id: true, number: true, status: true, customer: { select: { name: true } } },
            })
            .then((rows) => group('sales-order', 'Sales orders', rows.map((row) => ({
              id: row.id,
              type: 'sales-order',
              title: row.number,
              subtitle: `${row.customer.name} · ${row.status}`,
              url: `/sales-orders?q=${encodeURIComponent(row.number)}`,
            }))))
        : null,
      this.canRead(actor, 'invoices:read')
        ? this.prisma.salesInvoice
            .findMany({
              where: { tenantId, number: contains },
              take,
              select: { id: true, number: true, status: true, customer: { select: { name: true } } },
            })
            .then((rows) => group('sales-invoice', 'Invoices', rows.map((row) => ({
              id: row.id,
              type: 'sales-invoice',
              title: row.number,
              subtitle: `${row.customer.name} · ${row.status}`,
              url: `/sales-invoices?q=${encodeURIComponent(row.number)}`,
            }))))
        : null,
      this.canRead(actor, 'purchase-orders:read')
        ? this.prisma.purchaseOrder
            .findMany({
              where: { tenantId, number: contains },
              take,
              select: { id: true, number: true, status: true, supplier: { select: { name: true } } },
            })
            .then((rows) => group('purchase-order', 'Purchase orders', rows.map((row) => ({
              id: row.id,
              type: 'purchase-order',
              title: row.number,
              subtitle: `${row.supplier.name} · ${row.status}`,
              url: `/purchase-orders?q=${encodeURIComponent(row.number)}`,
            }))))
        : null,
      this.canRead(actor, 'employees:read')
        ? this.prisma.employee
            .findMany({
              where: {
                tenantId,
                OR: [
                  { firstName: contains },
                  { lastName: contains },
                  { employeeNumber: contains },
                  { email: contains },
                ],
              },
              take,
              select: { id: true, firstName: true, lastName: true, employeeNumber: true },
            })
            .then((rows) => group('employee', 'Employees', rows.map((row) => ({
              id: row.id,
              type: 'employee',
              title: `${row.firstName} ${row.lastName}`,
              subtitle: row.employeeNumber,
              url: `/employees?q=${encodeURIComponent(row.firstName)}`,
            }))))
        : null,
      this.canRead(actor, 'work-orders:read')
        ? this.prisma.workOrder
            .findMany({
              where: { tenantId, number: contains },
              take,
              select: { id: true, number: true, status: true, product: { select: { name: true } } },
            })
            .then((rows) => group('work-order', 'Work orders', rows.map((row) => ({
              id: row.id,
              type: 'work-order',
              title: row.number,
              subtitle: `${row.product.name} · ${row.status}`,
              url: `/work-orders?q=${encodeURIComponent(row.number)}`,
            }))))
        : null,
    ];

    const groups = await Promise.all(tasks);
    return groups.filter(
      (value): value is SearchGroup => value !== null && value.hits.length > 0,
    );
  }

  private canRead(actor: SearchActor, permission: string): boolean {
    if (actor.roles.some((role) => ADMIN_ROLES.includes(role))) return true;
    const resource = permission.split(':')[0];
    return (
      actor.permissions.includes(permission) ||
      actor.permissions.includes('*') ||
      actor.permissions.includes('*:*') ||
      actor.permissions.includes(`${resource}:*`)
    );
  }
}

function group(type: string, label: string, hits: SearchHit[]): SearchGroup {
  return { type, label, hits };
}
