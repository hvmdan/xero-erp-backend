import { Injectable, NotFoundException } from '@nestjs/common';
import { InvoiceStatus } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { DemandForecastQueryDto, InventoryForecastQueryDto } from './dto/ai.dto';

export interface ForecastPoint {
  period: string;
  value: number;
}

export interface DemandForecast {
  product: { id: string; sku: string; name: string } | null;
  method: string;
  confidence: 'low' | 'medium' | 'high';
  trend: 'up' | 'down' | 'flat';
  trendPct: number;
  averageMonthly: number;
  history: ForecastPoint[];
  forecast: ForecastPoint[];
}

export interface InventoryRecommendation {
  product: { id: string; sku: string; name: string };
  onHand: number;
  reorderLevel: number;
  monthlyVelocity: number;
  daysOfCover: number | null;
  recommendedOrder: number;
  urgency: 'critical' | 'warning' | 'healthy';
}

const VELOCITY_WINDOW_DAYS = 90;
const LEAD_TIME_DAYS = 30;
const SAFETY_DAYS = 15;

@Injectable()
export class ForecastService {
  constructor(private readonly prisma: PrismaService) {}

  async demand(tenantId: string, query: DemandForecastQueryDto): Promise<DemandForecast> {
    let product: { id: string; sku: string; name: string } | null = null;
    if (query.productId) {
      const found = await this.prisma.product.findFirst({
        where: { id: query.productId, tenantId },
        select: { id: true, sku: true, name: true },
      });
      if (!found) throw new NotFoundException('Product not found.');
      product = found;
    }

    const start = startOfMonth(addMonths(new Date(), -(query.history - 1)));
    const lines = await this.prisma.salesInvoiceLine.findMany({
      where: {
        tenantId,
        ...(query.productId ? { productId: query.productId } : {}),
        invoice: {
          tenantId,
          status: { not: InvoiceStatus.VOID },
          issueDate: { gte: start },
        },
      },
      select: { quantity: true, invoice: { select: { issueDate: true } } },
    });

    const buckets = new Map<string, number>();
    for (const line of lines) {
      const key = monthKey(line.invoice.issueDate);
      buckets.set(key, (buckets.get(key) ?? 0) + Number(line.quantity));
    }

    const history: ForecastPoint[] = [];
    for (let offset = query.history - 1; offset >= 0; offset -= 1) {
      const date = addMonths(new Date(), -offset);
      const key = monthKey(date);
      history.push({ period: key, value: round2(buckets.get(key) ?? 0) });
    }

    const values = history.map((point) => point.value);
    const observed = values.filter((value) => value > 0).length;
    const confidence = observed >= 12 ? 'high' : observed >= 6 ? 'medium' : 'low';
    const mean = values.length > 0 ? sum(values) / values.length : 0;

    const { slope, intercept } = linearRegression(values);
    const seasonal = seasonalIndexes(history);
    const trendPct = mean > 0 ? round2((slope / mean) * 100) : 0;
    const trend: DemandForecast['trend'] = slope > mean * 0.02 ? 'up' : slope < -mean * 0.02 ? 'down' : 'flat';

    const forecast: ForecastPoint[] = [];
    for (let step = 1; step <= query.horizon; step += 1) {
      const date = addMonths(new Date(), step);
      const index = values.length - 1 + step;
      const base = Math.max(0, intercept + slope * index);
      const factor = seasonal[date.getMonth()] ?? 1;
      forecast.push({ period: monthKey(date), value: round2(base * factor) });
    }

    return {
      product,
      method: 'trend + seasonality (least squares)',
      confidence,
      trend,
      trendPct,
      averageMonthly: round2(mean),
      history,
      forecast,
    };
  }

  async inventory(tenantId: string, query: InventoryForecastQueryDto): Promise<InventoryRecommendation[]> {
    const since = new Date(Date.now() - VELOCITY_WINDOW_DAYS * 24 * 60 * 60 * 1000);
    const [stock, velocityRows, products] = await Promise.all([
      this.prisma.stockItem.groupBy({ by: ['productId'], where: { tenantId }, _sum: { quantity: true } }),
      this.prisma.salesInvoiceLine.groupBy({
        by: ['productId'],
        where: {
          tenantId,
          productId: { not: null },
          invoice: { tenantId, status: { not: InvoiceStatus.VOID }, issueDate: { gte: since } },
        },
        _sum: { quantity: true },
      }),
      this.prisma.product.findMany({
        where: { tenantId, trackInventory: true },
        select: { id: true, sku: true, name: true, reorderLevel: true },
      }),
    ]);

    const onHand = new Map(stock.map((row) => [row.productId, Number(row._sum.quantity ?? 0)]));
    const velocity = new Map(
      velocityRows.map((row) => [row.productId as string, Number(row._sum.quantity ?? 0)]),
    );

    const recommendations = products.map((product) => {
      const available = onHand.get(product.id) ?? 0;
      const monthlyVelocity = (velocity.get(product.id) ?? 0) / (VELOCITY_WINDOW_DAYS / 30);
      const dailyVelocity = monthlyVelocity / 30;
      const daysOfCover = dailyVelocity > 0 ? Math.round(available / dailyVelocity) : null;
      const target = monthlyVelocity * ((LEAD_TIME_DAYS + SAFETY_DAYS) / 30);
      const recommendedOrder = Math.max(0, Math.ceil(target - available));
      const urgency: InventoryRecommendation['urgency'] =
        available <= product.reorderLevel || (daysOfCover !== null && daysOfCover <= LEAD_TIME_DAYS)
          ? 'critical'
          : daysOfCover !== null && daysOfCover <= LEAD_TIME_DAYS + SAFETY_DAYS
            ? 'warning'
            : 'healthy';
      return {
        product: { id: product.id, sku: product.sku, name: product.name },
        onHand: round2(available),
        reorderLevel: product.reorderLevel,
        monthlyVelocity: round2(monthlyVelocity),
        daysOfCover,
        recommendedOrder,
        urgency,
      };
    });

    return recommendations
      .filter((row) => query.includeAll || row.urgency !== 'healthy')
      .sort((a, b) => urgencyRank(a.urgency) - urgencyRank(b.urgency) || a.onHand - b.onHand);
  }
}

function urgencyRank(urgency: InventoryRecommendation['urgency']): number {
  return urgency === 'critical' ? 0 : urgency === 'warning' ? 1 : 2;
}

function monthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function addMonths(date: Date, months: number): Date {
  return new Date(date.getFullYear(), date.getMonth() + months, 1);
}

function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function linearRegression(values: number[]): { slope: number; intercept: number } {
  const n = values.length;
  if (n < 2) return { slope: 0, intercept: values[0] ?? 0 };
  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumXX = 0;
  values.forEach((value, index) => {
    sumX += index;
    sumY += value;
    sumXY += index * value;
    sumXX += index * index;
  });
  const denominator = n * sumXX - sumX * sumX;
  const slope = denominator === 0 ? 0 : (n * sumXY - sumX * sumY) / denominator;
  return { slope, intercept: (sumY - slope * sumX) / n };
}

function seasonalIndexes(history: ForecastPoint[]): number[] {
  const byMonth = new Map<number, number[]>();
  history.forEach((point) => {
    const month = Number(point.period.split('-')[1]) - 1;
    byMonth.set(month, [...(byMonth.get(month) ?? []), point.value]);
  });
  const overall = history.length > 0 ? sum(history.map((point) => point.value)) / history.length : 0;
  const indexes = new Array<number>(12).fill(1);
  if (overall <= 0) return indexes;
  byMonth.forEach((samples, month) => {
    const average = sum(samples) / samples.length;
    indexes[month] = Math.min(2, Math.max(0.5, average / overall));
  });
  return indexes;
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}
