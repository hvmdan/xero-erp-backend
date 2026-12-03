import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PERMISSION_CATALOGUE } from '../src/auth/auth.constants';

const prisma = new PrismaClient();

async function main(): Promise<void> {
  for (const { resource, actions } of PERMISSION_CATALOGUE) {
    for (const action of actions) {
      const name = `${resource}:${action}`;
      await prisma.permission.upsert({
        where: { name },
        update: {},
        create: { name, resource, action, description: `${action} on ${resource}` },
      });
    }
  }

  const slug = process.env.SEED_TENANT_SLUG ?? 'demo';
  let tenant = await prisma.tenant.findUnique({ where: { slug } });
  if (!tenant) {
    tenant = await prisma.tenant.create({
      data: {
        name: process.env.SEED_TENANT_NAME ?? 'Demo ERP',
        slug,
        status: 'ACTIVE',
        plan: 'demo',
      },
    });
  }

  const allPermissions = await prisma.permission.findMany({ select: { id: true, name: true } });
  const adminRole = await prisma.role.upsert({
    where: { tenantId_name: { tenantId: tenant.id, name: 'ADMIN' } },
    update: {},
    create: {
      tenantId: tenant.id,
      name: 'ADMIN',
      isSystem: true,
      description: 'Full unrestricted access',
      permissions: { connect: allPermissions.map((permission) => ({ id: permission.id })) },
    },
  });
  await prisma.role.upsert({
    where: { tenantId_name: { tenantId: tenant.id, name: 'ACCOUNTANT' } },
    update: {},
    create: {
      tenantId: tenant.id,
      name: 'ACCOUNTANT',
      isSystem: true,
      description: 'Finance, invoicing and reporting',
      permissions: {
        connect: allPermissions
          .filter((permission) => {
            const [resource, action] = permission.name.split(':');
            const finance = ['accounts', 'journals', 'expenses', 'invoices', 'payments', 'supplier-payments', 'reports', 'audit'];
            return finance.includes(resource) || action === 'read';
          })
          .map((p) => ({ id: p.id })),
      },
    },
  });
  await prisma.role.upsert({
    where: { tenantId_name: { tenantId: tenant.id, name: 'VIEWER' } },
    update: {},
    create: {
      tenantId: tenant.id,
      name: 'VIEWER',
      isSystem: true,
      description: 'Read-only access',
      permissions: {
        connect: allPermissions
          .filter((permission) => permission.name.endsWith(':read'))
          .map((p) => ({ id: p.id })),
      },
    },
  });

  const email = process.env.SEED_ADMIN_EMAIL ?? 'admin@demo.local';
  const password = process.env.SEED_ADMIN_PASSWORD ?? 'Admin123!';
  const passwordHash = await bcrypt.hash(password, 10);
  await prisma.user.upsert({
    where: { tenantId_email: { tenantId: tenant.id, email } },
    update: { passwordHash },
    create: {
      tenantId: tenant.id,
      email,
      passwordHash,
      firstName: 'Demo',
      lastName: 'Admin',
      status: 'ACTIVE',
      emailVerifiedAt: new Date(),
      roles: { connect: [{ id: adminRole.id }] },
    },
  });

  const warehouseCount = await prisma.warehouse.count({ where: { tenantId: tenant.id } });
  if (!warehouseCount) {
    await prisma.warehouse.create({
      data: { tenantId: tenant.id, code: 'WH-MAIN', name: 'Main Warehouse' },
    });
  }

  const accountCount = await prisma.account.count({ where: { tenantId: tenant.id } });
  if (!accountCount) {
    const chart: { code: string; name: string; type: 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE' }[] = [
      { code: '1000', name: 'Cash', type: 'ASSET' },
      { code: '1100', name: 'Accounts Receivable', type: 'ASSET' },
      { code: '1200', name: 'Inventory', type: 'ASSET' },
      { code: '2000', name: 'Accounts Payable', type: 'LIABILITY' },
      { code: '2100', name: 'Tax Payable', type: 'LIABILITY' },
      { code: '3000', name: "Owner's Equity", type: 'EQUITY' },
      { code: '4000', name: 'Sales Revenue', type: 'REVENUE' },
      { code: '5000', name: 'Cost of Goods Sold', type: 'EXPENSE' },
      { code: '5100', name: 'Salaries Expense', type: 'EXPENSE' },
      { code: '5200', name: 'Rent Expense', type: 'EXPENSE' },
    ];
    await prisma.account.createMany({
      data: chart.map((account) => ({ tenantId: tenant.id, ...account })),
    });
  }

  const uomCount = await prisma.unitOfMeasure.count({ where: { tenantId: tenant.id } });
  if (!uomCount) {
    await prisma.unitOfMeasure.createMany({
      data: [
        { tenantId: tenant.id, code: 'EA', name: 'Each' },
        { tenantId: tenant.id, code: 'KG', name: 'Kilogram' },
        { tenantId: tenant.id, code: 'L', name: 'Litre' },
        { tenantId: tenant.id, code: 'BOX', name: 'Box' },
      ],
    });
  }

  // eslint-disable-next-line no-console
  console.log(
    `Seed complete. Tenant: ${slug}, admin: ${email}. Set SEED_ADMIN_PASSWORD explicitly before seeding outside local development.`,
  );
}

void main()
  .catch((error) => {
    // eslint-disable-next-line no-console
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
