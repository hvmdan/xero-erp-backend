import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { OrderStatus, InvoiceStatus } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { EventBusService } from '@/common/events/event-bus.service';
import { CACHE_KEYS, CacheService } from '@/redis/cache.service';

const OPEN_ORDER_STATUSES: OrderStatus[] = [
  OrderStatus.DRAFT,
  OrderStatus.CONFIRMED,
  OrderStatus.PARTIALLY_FULFILLED,
];
const OPEN_INVOICE_STATUSES: InvoiceStatus[] = [
  InvoiceStatus.ISSUED,
  InvoiceStatus.PARTIALLY_PAID,
  InvoiceStatus.OVERDUE,
];

@Injectable()
export class DashboardService implements OnModuleInit, OnModuleDestroy {
  private readonly disposers: (() => void)[] = [];

  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly events: EventBusService,
  ) {}

  onModuleInit(): void {
    // Any audited mutation invalidates the tenant's cached dashboard snapshot so
    // KPIs and recent activity stay fresh without polling the database on read.
    this.disposers.push(
      this.events.onAny((event) => {
        void this.cache.invalidate(CACHE_KEYS.dashboardSummary(event.tenantId));
      }),
    );
  }

  onModuleDestroy(): void {
    for (const dispose of this.disposers) dispose();
    this.disposers.length = 0;
  }

  async summary(tenantId: string) {
    return this.cache.remember(CACHE_KEYS.dashboardSummary(tenantId), () =>
      this.computeSummary(tenantId),
    );
  }

  private async computeSummary(tenantId: string) {
    const [
      customers,
      suppliers,
      products,
      employees,
      openSalesOrders,
      openPurchaseOrders,
      receivable,
      payable,
      recentSalesOrders,
      recentDeliveries,
      lowStock,
      monthlySales,
    ] = await Promise.all([
      this.prisma.customer.count({ where: { tenantId } }),
      this.prisma.supplier.count({ where: { tenantId } }),
      this.prisma.product.count({ where: { tenantId } }),
      this.prisma.employee.count({ where: { tenantId } }),
      this.prisma.salesOrder.count({ where: { tenantId, status: { in: OPEN_ORDER_STATUSES } } }),
      this.prisma.purchaseOrder.count({ where: { tenantId, status: { in: OPEN_ORDER_STATUSES } } }),
      this.prisma.salesInvoice.aggregate({
        where: { tenantId, status: { in: OPEN_INVOICE_STATUSES } },
        _sum: { total: true, amountPaid: true },
      }),
      this.prisma.purchaseInvoice.aggregate({
        where: { tenantId, status: { in: OPEN_INVOICE_STATUSES } },
        _sum: { total: true, amountPaid: true },
      }),
      this.prisma.salesOrder.findMany({
        where: { tenantId },
        orderBy: { createdAt: 'desc' },
        take: 5,
        include: { customer: { select: { id: true, name: true } } },
      }),
      this.prisma.delivery.findMany({
        where: { tenantId },
        orderBy: { createdAt: 'desc' },
        take: 5,
        include: { customer: { select: { id: true, name: true } } },
      }),
      this.countLowStock(tenantId),
      this.monthlySalesSeries(tenantId),
    ]);

    return {
      counts: {
        customers,
        suppliers,
        products,
        employees,
        openSalesOrders,
        openPurchaseOrders,
        lowStock,
      },
      finance: {
        receivables: round2(
          Number(receivable._sum.total ?? 0) - Number(receivable._sum.amountPaid ?? 0),
        ),
        payables: round2(Number(payable._sum.total ?? 0) - Number(payable._sum.amountPaid ?? 0)),
      },
      recentSalesOrders,
      recentDeliveries,
      monthlySales,
    };
  }

  private async countLowStock(tenantId: string): Promise<number> {
    const grouped = await this.prisma.stockItem.groupBy({
      by: ['productId'],
      where: { tenantId },
      _sum: { quantity: true },
    });
    if (!grouped.length) return 0;
    const products = await this.prisma.product.findMany({
      where: { tenantId, id: { in: grouped.map((row) => row.productId) } },
      select: { id: true, reorderLevel: true, trackInventory: true },
    });
    const levels = new Map(products.map((product) => [product.id, product]));
    return grouped.filter((row) => {
      const product = levels.get(row.productId);
      if (!product?.trackInventory) return false;
      return Number(row._sum.quantity ?? 0) <= product.reorderLevel;
    }).length;
  }

  private async monthlySalesSeries(
    tenantId: string,
  ): Promise<{ month: string; total: number }[]> {
    const since = new Date();
    since.setMonth(since.getMonth() - 5);
    since.setDate(1);
    since.setHours(0, 0, 0, 0);

    const invoices = await this.prisma.salesInvoice.findMany({
      where: { tenantId, issueDate: { gte: since }, status: { not: InvoiceStatus.VOID } },
      select: { issueDate: true, total: true },
    });

    const buckets = new Map<string, number>();
    for (let index = 0; index < 6; index += 1) {
      const date = new Date(since);
      date.setMonth(since.getMonth() + index);
      buckets.set(monthKey(date), 0);
    }
    for (const invoice of invoices) {
      const key = monthKey(invoice.issueDate);
      if (buckets.has(key)) buckets.set(key, round2((buckets.get(key) ?? 0) + Number(invoice.total)));
    }
    return [...buckets.entries()].map(([month, total]) => ({ month, total }));
  }
}

function monthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}
