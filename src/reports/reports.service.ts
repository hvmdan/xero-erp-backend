import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { AccountType, InvoiceStatus, JournalStatus } from '@prisma/client';
import { Job } from 'bullmq';
import { PrismaService } from '@/prisma/prisma.service';
import { EmailService } from '@/email/email.service';
import { EventBusService } from '@/common/events/event-bus.service';
import { QueueService } from '@/queue/queue.service';
import { JOBS, QUEUES } from '@/queue/queue.constants';
import { CACHE_KEYS, CacheService } from '@/redis/cache.service';
import { ReportExportDto, ReportRangeQueryDto, ReportType } from './dto/reports.dto';

export interface GenerateReportJobData {
  tenantId: string;
  report: ReportType;
  recipient: string;
  from?: string;
  to?: string;
  limit?: number;
}

@Injectable()
export class ReportsService implements OnModuleInit, OnModuleDestroy {
  private readonly disposers: (() => void)[] = [];

  constructor(
    private readonly prisma: PrismaService,
    private readonly email: EmailService,
    private readonly queue: QueueService,
    private readonly cache: CacheService,
    private readonly events: EventBusService,
  ) {}

  onModuleInit(): void {
    // Report aggregates are read-heavy; purge a tenant's cached reports whenever
    // it records a mutation so the next read reflects the change.
    this.disposers.push(
      this.events.onAny((event) => {
        void this.cache.invalidatePattern(CACHE_KEYS.reportPattern(event.tenantId));
      }),
    );
  }

  onModuleDestroy(): void {
    for (const dispose of this.disposers) dispose();
    this.disposers.length = 0;
  }

  async sales(tenantId: string, query: ReportRangeQueryDto) {
    return this.cache.remember(CACHE_KEYS.report(tenantId, 'sales', rangeVariant(query)), () =>
      this.computeSales(tenantId, query),
    );
  }

  private async computeSales(tenantId: string, query: ReportRangeQueryDto) {
    const where = {
      tenantId,
      status: { not: InvoiceStatus.VOID },
      ...(range(query) ? { issueDate: range(query) } : {}),
    };
    const invoices = await this.prisma.salesInvoice.findMany({
      where,
      select: { issueDate: true, subtotal: true, taxTotal: true, total: true },
      orderBy: { issueDate: 'asc' },
    });
    return {
      totals: {
        count: invoices.length,
        subtotal: round2(sum(invoices.map((invoice) => Number(invoice.subtotal)))),
        tax: round2(sum(invoices.map((invoice) => Number(invoice.taxTotal)))),
        total: round2(sum(invoices.map((invoice) => Number(invoice.total)))),
      },
      series: dailySeries(invoices.map((invoice) => ({ date: invoice.issueDate, value: Number(invoice.total) }))),
    };
  }

  async purchases(tenantId: string, query: ReportRangeQueryDto) {
    return this.cache.remember(CACHE_KEYS.report(tenantId, 'purchases', rangeVariant(query)), () =>
      this.computePurchases(tenantId, query),
    );
  }

  private async computePurchases(tenantId: string, query: ReportRangeQueryDto) {
    const where = {
      tenantId,
      status: { not: InvoiceStatus.VOID },
      ...(range(query) ? { issueDate: range(query) } : {}),
    };
    const invoices = await this.prisma.purchaseInvoice.findMany({
      where,
      select: { issueDate: true, total: true },
      orderBy: { issueDate: 'asc' },
    });
    return {
      totals: {
        count: invoices.length,
        total: round2(sum(invoices.map((invoice) => Number(invoice.total)))),
      },
      series: dailySeries(invoices.map((invoice) => ({ date: invoice.issueDate, value: Number(invoice.total) }))),
    };
  }

  async topProducts(tenantId: string, query: ReportRangeQueryDto) {
    return this.cache.remember(CACHE_KEYS.report(tenantId, 'top-products', rangeVariant(query)), () =>
      this.computeTopProducts(tenantId, query),
    );
  }

  private async computeTopProducts(tenantId: string, query: ReportRangeQueryDto) {
    const where = {
      tenantId,
      productId: { not: null },
      invoice: {
        tenantId,
        status: { not: InvoiceStatus.VOID },
        ...(range(query) ? { issueDate: range(query) } : {}),
      },
    };
    const grouped = await this.prisma.salesInvoiceLine.groupBy({
      by: ['productId'],
      where,
      _sum: { quantity: true, lineTotal: true },
      orderBy: { _sum: { lineTotal: 'desc' } },
      take: query.limit,
    });
    const products = await this.prisma.product.findMany({
      where: { tenantId, id: { in: grouped.map((row) => row.productId as string) } },
      select: { id: true, sku: true, name: true },
    });
    const catalogue = new Map(products.map((product) => [product.id, product]));
    return grouped.map((row) => ({
      product: catalogue.get(row.productId as string) ?? null,
      quantity: Number(row._sum.quantity ?? 0),
      revenue: round2(Number(row._sum.lineTotal ?? 0)),
    }));
  }

  async inventoryValuation(tenantId: string) {
    return this.cache.remember(CACHE_KEYS.report(tenantId, 'inventory-valuation', 'all'), () =>
      this.computeInventoryValuation(tenantId),
    );
  }

  private async computeInventoryValuation(tenantId: string) {
    const stockItems = await this.prisma.stockItem.findMany({
      where: { tenantId },
      include: {
        product: { select: { id: true, sku: true, name: true, costPrice: true } },
        warehouse: { select: { id: true, code: true, name: true } },
      },
      orderBy: { quantity: 'desc' },
    });
    const items = stockItems.map((item) => {
      const unitCost = Number(item.avgCost) || Number(item.product.costPrice);
      return {
        product: item.product,
        warehouse: item.warehouse,
        quantity: Number(item.quantity),
        unitCost: round2(unitCost),
        value: round2(Number(item.quantity) * unitCost),
      };
    });
    return { totalValue: round2(sum(items.map((item) => item.value))), items };
  }

  async lowStock(tenantId: string) {
    return this.cache.remember(CACHE_KEYS.report(tenantId, 'low-stock', 'all'), () =>
      this.computeLowStock(tenantId),
    );
  }

  private async computeLowStock(tenantId: string) {
    const grouped = await this.prisma.stockItem.groupBy({
      by: ['productId'],
      where: { tenantId },
      _sum: { quantity: true },
    });
    const products = await this.prisma.product.findMany({
      where: { tenantId, trackInventory: true, id: { in: grouped.map((row) => row.productId) } },
      select: { id: true, sku: true, name: true, reorderLevel: true },
    });
    const onHand = new Map(grouped.map((row) => [row.productId, Number(row._sum.quantity ?? 0)]));
    return products
      .map((product) => ({
        product,
        onHand: onHand.get(product.id) ?? 0,
        reorderLevel: product.reorderLevel,
      }))
      .filter((row) => row.onHand <= row.reorderLevel)
      .sort((a, b) => a.onHand - b.onHand);
  }

  async profitAndLoss(tenantId: string, query: ReportRangeQueryDto) {
    return this.cache.remember(
      CACHE_KEYS.report(tenantId, 'profit-and-loss', rangeVariant(query)),
      () => this.computeProfitAndLoss(tenantId, query),
    );
  }

  private async computeProfitAndLoss(tenantId: string, query: ReportRangeQueryDto) {
    const lines = await this.prisma.journalLine.findMany({
      where: {
        tenantId,
        entry: {
          tenantId,
          status: JournalStatus.POSTED,
          ...(range(query) ? { entryDate: range(query) } : {}),
        },
      },
      include: { account: { select: { id: true, code: true, name: true, type: true } } },
    });
    const revenueLines = lines.filter((line) => line.account.type === AccountType.REVENUE);
    const expenseLines = lines.filter((line) => line.account.type === AccountType.EXPENSE);
    const revenue = round2(
      sum(revenueLines.map((line) => Number(line.credit) - Number(line.debit))),
    );
    const expenses = round2(
      sum(expenseLines.map((line) => Number(line.debit) - Number(line.credit))),
    );
    return {
      revenue,
      expenses,
      netIncome: round2(revenue - expenses),
      accounts: byAccount([...revenueLines, ...expenseLines]),
    };
  }

  /** Enqueues an async report export that is generated and emailed by the worker. */
  async requestExport(
    tenantId: string,
    report: ReportType,
    dto: ReportExportDto,
  ): Promise<{ jobId: string }> {
    const jobId = await this.queue.add(QUEUES.REPORTS, JOBS.GENERATE_REPORT, {
      tenantId,
      report,
      recipient: dto.recipient,
      from: dto.from?.toISOString(),
      to: dto.to?.toISOString(),
      limit: dto.limit,
    } satisfies GenerateReportJobData);
    return { jobId };
  }

  /** Processor for the erp-reports queue; invoked by the worker process. */
  async processReport(job: Job<GenerateReportJobData>): Promise<{ report: ReportType; deliveredTo: string }> {
    const { tenantId, report, recipient, from, to, limit } = job.data;
    const query = Object.assign(new ReportRangeQueryDto(), {
      from: from ? new Date(from) : undefined,
      to: to ? new Date(to) : undefined,
      limit: limit ?? 10,
    });
    const result = await this.generate(report, tenantId, query);
    await this.email.enqueue(tenantId, {
      to: recipient,
      subject: `Xero ERP ${report} report`,
      html: renderReportEmail(report, result),
    });
    return { report, deliveredTo: recipient };
  }

  private generate(report: ReportType, tenantId: string, query: ReportRangeQueryDto): Promise<unknown> {
    switch (report) {
      case 'sales':
        return this.sales(tenantId, query);
      case 'purchases':
        return this.purchases(tenantId, query);
      case 'top-products':
        return this.topProducts(tenantId, query);
      case 'inventory-valuation':
        return this.inventoryValuation(tenantId);
      case 'low-stock':
        return this.lowStock(tenantId);
      case 'profit-and-loss':
        return this.profitAndLoss(tenantId, query);
    }
  }
}

function renderReportEmail(report: string, data: unknown): string {
  return `<p>Your requested <strong>${escapeHtml(report)}</strong> report is below.</p><pre>${escapeHtml(
    JSON.stringify(data, null, 2),
  )}</pre>`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Stable cache-key fragment describing the report's date range and limit. */
function rangeVariant(query: ReportRangeQueryDto): string {
  const from = query.from ? new Date(query.from).toISOString() : 'open';
  const to = query.to ? new Date(query.to).toISOString() : 'open';
  return `${from}_${to}_${query.limit ?? 'default'}`;
}

function range(query: ReportRangeQueryDto): { gte?: Date; lte?: Date } | undefined {
  if (!query.from && !query.to) return undefined;
  return {
    ...(query.from ? { gte: query.from } : {}),
    ...(query.to ? { lte: query.to } : {}),
  };
}

function dailySeries(points: { date: Date; value: number }[]): { date: string; value: number }[] {
  const buckets = new Map<string, number>();
  for (const point of points) {
    const key = point.date.toISOString().slice(0, 10);
    buckets.set(key, round2((buckets.get(key) ?? 0) + point.value));
  }
  return [...buckets.entries()]
    .map(([date, value]) => ({ date, value }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

function byAccount(
  lines: { accountId: string; debit: unknown; credit: unknown; account: { code: string; name: string; type: AccountType } }[],
): { accountId: string; code: string; name: string; type: AccountType; amount: number }[] {
  const buckets = new Map<
    string,
    { accountId: string; code: string; name: string; type: AccountType; amount: number }
  >();
  for (const line of lines) {
    const debit = Number(line.debit);
    const credit = Number(line.credit);
    const amount = line.account.type === AccountType.REVENUE ? credit - debit : debit - credit;
    const existing = buckets.get(line.accountId);
    if (existing) existing.amount = round2(existing.amount + amount);
    else
      buckets.set(line.accountId, {
        accountId: line.accountId,
        code: line.account.code,
        name: line.account.name,
        type: line.account.type,
        amount: round2(amount),
      });
  }
  return [...buckets.values()].sort((a, b) => b.amount - a.amount);
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}
