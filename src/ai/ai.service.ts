import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EmployeeStatus, InvoiceStatus, OrderStatus, Prisma } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { buildPaginatedResult } from '@/common/dto/pagination.dto';
import { ChatDto, ConversationQueryDto } from './dto/ai.dto';

export interface BusinessSnapshot {
  generatedAt: string;
  window: { currentFrom: string; previousFrom: string; to: string; days: number };
  revenue: { current: number; previous: number; changePct: number };
  salesOrders: { open: number };
  receivables: { outstanding: number; overdueCount: number; overdueAmount: number };
  payables: { outstanding: number };
  inventory: { lowStockCount: number; inventoryValue: number };
  topProducts: { name: string; quantity: number; revenue: number }[];
  topCustomers: { name: string; revenue: number }[];
  headcount: number;
}

export interface CopilotReply {
  conversationId: string;
  provider: string;
  intent: string;
  content: string;
  message: {
    id: string;
    role: string;
    content: string;
    meta: Prisma.JsonValue;
    createdAt: Date;
  };
}

const WINDOW_DAYS = 30;
const OPEN_ORDER_STATUSES: OrderStatus[] = [
  OrderStatus.DRAFT,
  OrderStatus.CONFIRMED,
  OrderStatus.PARTIALLY_FULFILLED,
];
const OUTSTANDING_INVOICE_STATUSES: InvoiceStatus[] = [
  InvoiceStatus.ISSUED,
  InvoiceStatus.PARTIALLY_PAID,
  InvoiceStatus.OVERDUE,
];

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async listConversations(tenantId: string, userId: string, query: ConversationQueryDto) {
    const where: Prisma.AiConversationWhereInput = { tenantId, userId };
    const [items, total] = await Promise.all([
      this.prisma.aiConversation.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        include: { _count: { select: { messages: true } } },
      }),
      this.prisma.aiConversation.count({ where }),
    ]);
    return buildPaginatedResult(items, total, query.page, query.limit);
  }

  async getConversation(tenantId: string, userId: string, id: string) {
    const conversation = await this.prisma.aiConversation.findFirst({
      where: { id, tenantId, userId },
      include: { messages: { orderBy: { createdAt: 'asc' } } },
    });
    if (!conversation) throw new NotFoundException('Conversation not found.');
    return conversation;
  }

  async deleteConversation(tenantId: string, userId: string, id: string) {
    const conversation = await this.prisma.aiConversation.findFirst({ where: { id, tenantId, userId } });
    if (!conversation) throw new NotFoundException('Conversation not found.');
    await this.prisma.aiConversation.delete({ where: { id } });
    return { deleted: true, id };
  }

  async snapshot(tenantId: string): Promise<BusinessSnapshot> {
    const now = new Date();
    const currentFrom = new Date(now.getTime() - WINDOW_DAYS * 24 * 60 * 60 * 1000);
    const previousFrom = new Date(now.getTime() - 2 * WINDOW_DAYS * 24 * 60 * 60 * 1000);

    const [
      currentRevenue,
      previousRevenue,
      openOrders,
      outstandingInvoices,
      overdueInvoices,
      payableInvoices,
      stockByProduct,
      products,
      invoiceLines,
      headcount,
    ] = await Promise.all([
      this.revenueBetween(tenantId, currentFrom, now),
      this.revenueBetween(tenantId, previousFrom, currentFrom),
      this.prisma.salesOrder.count({ where: { tenantId, status: { in: OPEN_ORDER_STATUSES } } }),
      this.prisma.salesInvoice.findMany({
        where: { tenantId, status: { in: OUTSTANDING_INVOICE_STATUSES } },
        select: { total: true, amountPaid: true, dueDate: true },
      }),
      this.prisma.salesInvoice.count({
        where: { tenantId, status: InvoiceStatus.OVERDUE },
      }),
      this.prisma.purchaseInvoice.findMany({
        where: { tenantId, status: { in: OUTSTANDING_INVOICE_STATUSES } },
        select: { total: true, amountPaid: true },
      }),
      this.prisma.stockItem.groupBy({ by: ['productId'], where: { tenantId }, _sum: { quantity: true } }),
      this.prisma.product.findMany({
        where: { tenantId, trackInventory: true },
        select: { id: true, name: true, reorderLevel: true },
      }),
      this.prisma.salesInvoiceLine.findMany({
        where: {
          tenantId,
          productId: { not: null },
          invoice: { tenantId, status: { not: InvoiceStatus.VOID }, issueDate: { gte: currentFrom } },
        },
        select: { productId: true, quantity: true, lineTotal: true, invoice: { select: { customer: { select: { name: true } } } } },
      }),
      this.prisma.employee.count({ where: { tenantId, status: { not: EmployeeStatus.TERMINATED } } }),
    ]);

    const onHand = new Map(stockByProduct.map((row) => [row.productId, Number(row._sum.quantity ?? 0)]));
    const lowStockCount = products.filter(
      (product) => (onHand.get(product.id) ?? 0) <= product.reorderLevel,
    ).length;

    const inventoryValue = await this.inventoryValue(tenantId);

    const productTotals = new Map<string, { name: string; quantity: number; revenue: number }>();
    const customerTotals = new Map<string, number>();
    for (const line of invoiceLines) {
      if (line.productId) {
        const existing = productTotals.get(line.productId) ?? { name: '', quantity: 0, revenue: 0 };
        existing.quantity += Number(line.quantity);
        existing.revenue += Number(line.lineTotal);
        productTotals.set(line.productId, existing);
      }
      const customerName = line.invoice.customer.name;
      customerTotals.set(customerName, (customerTotals.get(customerName) ?? 0) + Number(line.lineTotal));
    }
    const productNames = new Map(products.map((product) => [product.id, product.name]));
    const extraIds = [...productTotals.keys()].filter((id) => !productNames.has(id));
    if (extraIds.length > 0) {
      const extra = await this.prisma.product.findMany({
        where: { tenantId, id: { in: extraIds } },
        select: { id: true, name: true },
      });
      extra.forEach((product) => productNames.set(product.id, product.name));
    }

    const topProducts = [...productTotals.entries()]
      .map(([id, totals]) => ({
        name: productNames.get(id) ?? 'Unknown product',
        quantity: round2(totals.quantity),
        revenue: round2(totals.revenue),
      }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);

    const topCustomers = [...customerTotals.entries()]
      .map(([name, revenue]) => ({ name, revenue: round2(revenue) }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);

    const outstanding = round2(
      sum(outstandingInvoices.map((invoice) => Number(invoice.total) - Number(invoice.amountPaid))),
    );
    const overdueAmount = round2(
      sum(
        outstandingInvoices
          .filter((invoice) => invoice.dueDate < now)
          .map((invoice) => Number(invoice.total) - Number(invoice.amountPaid)),
      ),
    );

    return {
      generatedAt: now.toISOString(),
      window: {
        currentFrom: currentFrom.toISOString(),
        previousFrom: previousFrom.toISOString(),
        to: now.toISOString(),
        days: WINDOW_DAYS,
      },
      revenue: {
        current: round2(currentRevenue),
        previous: round2(previousRevenue),
        changePct: previousRevenue > 0 ? round2(((currentRevenue - previousRevenue) / previousRevenue) * 100) : 0,
      },
      salesOrders: { open: openOrders },
      receivables: { outstanding, overdueCount: overdueInvoices, overdueAmount },
      payables: {
        outstanding: round2(
          sum(payableInvoices.map((invoice) => Number(invoice.total) - Number(invoice.amountPaid))),
        ),
      },
      inventory: { lowStockCount, inventoryValue },
      topProducts,
      topCustomers,
      headcount,
    };
  }

  async insights(tenantId: string): Promise<{ snapshot: BusinessSnapshot; insights: string[] }> {
    const snapshot = await this.snapshot(tenantId);
    return { snapshot, insights: buildInsights(snapshot) };
  }

  async chat(tenantId: string, userId: string, dto: ChatDto): Promise<CopilotReply> {
    const conversation = dto.conversationId
      ? await this.requireConversation(tenantId, userId, dto.conversationId)
      : await this.prisma.aiConversation.create({
          data: { tenantId, userId, title: titleFrom(dto.message) },
        });

    const userMessage = await this.prisma.aiMessage.create({
      data: { tenantId, conversationId: conversation.id, role: 'user', content: dto.message },
    });

    const history = await this.prisma.aiMessage.findMany({
      where: { tenantId, conversationId: conversation.id },
      orderBy: { createdAt: 'asc' },
      take: 20,
      select: { role: true, content: true },
    });

    const snapshot = await this.snapshot(tenantId);
    const heuristic = heuristicReply(snapshot, dto.message);

    const provider = this.config.get<string>('ai.provider') ?? 'heuristic';
    let content = heuristic.content;
    let intent = heuristic.intent;

    if (provider === 'openai') {
      const remote = await this.openAiReply(snapshot, history.slice(0, -1), dto.message);
      if (remote) {
        content = remote;
        intent = 'openai';
      }
    }

    const assistant = await this.prisma.aiMessage.create({
      data: {
        tenantId,
        conversationId: conversation.id,
        role: 'assistant',
        content,
        meta: { provider: intent === 'openai' ? 'openai' : 'heuristic', intent, userMessageId: userMessage.id },
      },
    });
    await this.prisma.aiConversation.update({
      where: { id: conversation.id },
      data: { updatedAt: new Date() },
    });

    return {
      conversationId: conversation.id,
      provider: intent === 'openai' ? 'openai' : 'heuristic',
      intent,
      content,
      message: {
        id: assistant.id,
        role: assistant.role,
        content: assistant.content,
        meta: assistant.meta,
        createdAt: assistant.createdAt,
      },
    };
  }

  private async requireConversation(tenantId: string, userId: string, id: string) {
    const conversation = await this.prisma.aiConversation.findFirst({ where: { id, tenantId, userId } });
    if (!conversation) throw new NotFoundException('Conversation not found.');
    return conversation;
  }

  private async revenueBetween(tenantId: string, from: Date, to: Date): Promise<number> {
    const result = await this.prisma.salesInvoice.aggregate({
      where: { tenantId, status: { not: InvoiceStatus.VOID }, issueDate: { gte: from, lt: to } },
      _sum: { total: true },
    });
    return Number(result._sum.total ?? 0);
  }

  private async inventoryValue(tenantId: string): Promise<number> {
    const stockItems = await this.prisma.stockItem.findMany({
      where: { tenantId },
      select: { quantity: true, avgCost: true, product: { select: { costPrice: true } } },
    });
    return round2(
      sum(
        stockItems.map((item) => {
          const unitCost = Number(item.avgCost) || Number(item.product.costPrice);
          return Number(item.quantity) * unitCost;
        }),
      ),
    );
  }

  /** Calls an OpenAI-compatible chat-completions endpoint; returns null when unavailable. */
  private async openAiReply(
    snapshot: BusinessSnapshot,
    history: { role: string; content: string }[],
    message: string,
  ): Promise<string | null> {
    const apiKey = this.config.get<string>('ai.apiKey');
    if (!apiKey) return null;
    const baseUrl = this.config.get<string>('ai.baseUrl') ?? 'https://api.openai.com/v1';
    const model = this.config.get<string>('ai.model') ?? 'gpt-4o-mini';
    const maxTokens = this.config.get<number>('ai.maxTokens') ?? 1024;

    try {
      const response = await fetch(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model,
          max_tokens: maxTokens,
          temperature: 0.2,
          messages: [
            { role: 'system', content: SYSTEM_PROMPT(snapshot) },
            ...history.map((entry) => ({
              role: entry.role === 'assistant' ? 'assistant' : 'user',
              content: entry.content,
            })),
            { role: 'user', content: message },
          ],
        }),
      });
      if (!response.ok) {
        this.logger.warn(`AI provider responded ${response.status}; falling back to heuristic engine.`);
        return null;
      }
      const body = (await response.json()) as { choices?: { message?: { content?: string } }[] };
      const content = body.choices?.[0]?.message?.content?.trim();
      return content && content.length > 0 ? content : null;
    } catch (error) {
      this.logger.warn(`AI provider request failed; falling back to heuristic engine: ${String(error)}`);
      return null;
    }
  }
}

function titleFrom(message: string): string {
  const trimmed = message.trim().replace(/\s+/g, ' ');
  return trimmed.length > 60 ? `${trimmed.slice(0, 57)}…` : trimmed || 'New conversation';
}

function SYSTEM_PROMPT(snapshot: BusinessSnapshot): string {
  return [
    'You are the Xero ERP business copilot. Answer questions using ONLY the live metrics below.',
    'Be concise and specific, quote figures with currency symbols, and suggest a next action.',
    'If the data does not cover the question, say so plainly instead of inventing numbers.',
    '',
    `Live metrics (window: last ${snapshot.window.days} days):`,
    JSON.stringify(snapshot, null, 2),
  ].join('\n');
}

function buildInsights(snapshot: BusinessSnapshot): string[] {
  const insights: string[] = [];
  const direction = snapshot.revenue.changePct >= 0 ? 'up' : 'down';
  insights.push(
    `Revenue over the last ${snapshot.window.days} days is ${money(snapshot.revenue.current)} (${direction} ${Math.abs(
      snapshot.revenue.changePct,
    )}% vs the prior period).`,
  );
  if (snapshot.receivables.overdueCount > 0) {
    insights.push(
      `${snapshot.receivables.overdueCount} invoice(s) are overdue, representing ${money(
        snapshot.receivables.overdueAmount,
      )} to collect.`,
    );
  } else {
    insights.push(`No overdue invoices — ${money(snapshot.receivables.outstanding)} is outstanding but current.`);
  }
  if (snapshot.inventory.lowStockCount > 0) {
    insights.push(
      `${snapshot.inventory.lowStockCount} product(s) are at or below their reorder level; replenishment is recommended.`,
    );
  } else {
    insights.push('All tracked products are above their reorder levels.');
  }
  if (snapshot.topProducts.length > 0) {
    const leader = snapshot.topProducts[0];
    insights.push(`Top seller this period: ${leader.name} (${money(leader.revenue)}).`);
  }
  insights.push(`Open sales orders in the pipeline: ${snapshot.salesOrders.open}.`);
  return insights;
}

function heuristicReply(snapshot: BusinessSnapshot, message: string): { intent: string; content: string } {
  const text = message.toLowerCase();
  const has = (...keys: string[]) => keys.some((key) => text.includes(key));

  if (has('help', 'what can you', 'what do you do', 'capabilit')) {
    return {
      intent: 'help',
      content: [
        'I can answer questions about your live ERP data. Try:',
        '• "How is revenue trending?"',
        '• "Which invoices are overdue?"',
        '• "What stock do I need to reorder?"',
        '• "Who are my top customers?"',
        '• "Forecast demand for the next 3 months"',
      ].join('\n'),
    };
  }

  if (has('forecast', 'predict', 'projection', 'next month', 'demand')) {
    return {
      intent: 'forecast',
      content: `Demand forecasting is available on the Forecast tab. Based on the last ${snapshot.window.days} days you are averaging ${money(
        snapshot.revenue.current,
      )} in sales; open the forecast view and pick a product to project the next months of demand.`,
    };
  }

  if (has('overdue', 'receivable', 'unpaid', 'outstanding', 'collect', 'owes', 'owed')) {
    return {
      intent: 'receivables',
      content: `You have ${money(snapshot.receivables.outstanding)} in outstanding receivables, of which ${money(
        snapshot.receivables.overdueAmount,
      )} across ${snapshot.receivables.overdueCount} invoice(s) is overdue. Prioritise the overdue accounts to improve cash flow.`,
    };
  }

  if (has('payable', 'supplier bill', 'owe supplier', 'bills to pay')) {
    return {
      intent: 'payables',
      content: `Outstanding payables total ${money(snapshot.payables.outstanding)}. Review due dates to schedule supplier payments.`,
    };
  }

  if (has('stock', 'inventory', 'reorder', 'replenish', 'out of')) {
    if (snapshot.inventory.lowStockCount === 0) {
      return {
        intent: 'inventory',
        content: `Inventory looks healthy — no products are at or below their reorder level. Total inventory value is ${money(
          snapshot.inventory.inventoryValue,
        )}.`,
      };
    }
    return {
      intent: 'inventory',
      content: `${snapshot.inventory.lowStockCount} product(s) need replenishment (at or below reorder level). Current inventory value is ${money(
        snapshot.inventory.inventoryValue,
      )}. Check the Forecast tab for recommended order quantities.`,
    };
  }

  if (has('top product', 'best sell', 'best-sell', 'popular product', 'selling product')) {
    if (snapshot.topProducts.length === 0) {
      return { intent: 'top-products', content: 'There is no invoiced product activity in the current period yet.' };
    }
    const lines = snapshot.topProducts
      .map((product, index) => `${index + 1}. ${product.name} — ${money(product.revenue)} (${product.quantity} units)`)
      .join('\n');
    return { intent: 'top-products', content: `Top products by revenue this period:\n${lines}` };
  }

  if (has('customer', 'buyer', 'client')) {
    if (snapshot.topCustomers.length === 0) {
      return { intent: 'customers', content: 'No customer invoicing activity has been recorded in this period yet.' };
    }
    const lines = snapshot.topCustomers
      .map((customer, index) => `${index + 1}. ${customer.name} — ${money(customer.revenue)}`)
      .join('\n');
    return { intent: 'customers', content: `Top customers by revenue this period:\n${lines}` };
  }

  if (has('revenue', 'sales', 'turnover', 'profit', 'income', 'money', 'earn')) {
    const direction = snapshot.revenue.changePct >= 0 ? 'up' : 'down';
    return {
      intent: 'revenue',
      content: `Revenue over the last ${snapshot.window.days} days is ${money(
        snapshot.revenue.current,
      )}, ${direction} ${Math.abs(snapshot.revenue.changePct)}% versus the prior period (${money(
        snapshot.revenue.previous,
      )}). You have ${snapshot.salesOrders.open} open sales order(s) in the pipeline.`,
    };
  }

  if (has('order', 'pipeline', 'fulfil', 'deliver')) {
    return {
      intent: 'orders',
      content: `There are ${snapshot.salesOrders.open} open sales order(s). Combined receivables stand at ${money(
        snapshot.receivables.outstanding,
      )}.`,
    };
  }

  if (has('employee', 'staff', 'headcount', 'hr', 'team')) {
    return {
      intent: 'hr',
      content: `Headcount is ${snapshot.headcount} active employee(s). Ask about sales, inventory, receivables or top customers for operational detail.`,
    };
  }

  return {
    intent: 'overview',
    content: [
      `Here is your business at a glance (last ${snapshot.window.days} days):`,
      `• Revenue: ${money(snapshot.revenue.current)} (${snapshot.revenue.changePct >= 0 ? '+' : ''}${
        snapshot.revenue.changePct
      }% vs prior)`,
      `• Receivables outstanding: ${money(snapshot.receivables.outstanding)} (${snapshot.receivables.overdueCount} overdue)`,
      `• Low-stock products: ${snapshot.inventory.lowStockCount}`,
      `• Open sales orders: ${snapshot.salesOrders.open}`,
      '',
      'Ask me about revenue trends, overdue invoices, inventory replenishment, top products or customers.',
    ].join('\n'),
  };
}

function money(value: number): string {
  return `$${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}
