import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DocumentStatus, InvoiceStatus, OrderStatus, PaymentMethod, Prisma, StockMovementType } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { AuditService } from '@/audit-logs/audit.service';
import { EventBusService } from '@/common/events/event-bus.service';
import { buildPaginatedResult } from '@/common/dto/pagination.dto';
import { nextDocumentNumber } from '@/common/utils/sequence.util';
import { applyStockMovement } from '@/inventory/stock.util';
import {
  CreateCustomerPaymentDto,
  CreateDeliveryDto,
  CreateSalesInvoiceDto,
  CreateSalesOrderDto,
  CustomerPaymentQueryDto,
  DeliveryQueryDto,
  PostDeliveryDto,
  SalesInvoiceLineDto,
  SalesInvoiceQueryDto,
  SalesOrderQueryDto,
  SalesOrderLineDto,
  UpdateSalesOrderDto,
} from './dto/sales.dto';

const round2 = (value: number): number => Math.round(value * 100) / 100;

interface ComputedOrderLine {
  productId: string;
  description?: string;
  quantity: number;
  unitPrice: number;
  taxRate: number;
  discount: number;
  lineTotal: number;
  taxAmount: number;
  position: number;
}

interface ComputedInvoiceLine {
  productId?: string;
  description: string;
  quantity: number;
  unitPrice: number;
  taxRate: number;
  discount: number;
  lineTotal: number;
  taxAmount: number;
  position: number;
}

@Injectable()
export class SalesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly events: EventBusService,
  ) {}

  // ---------------------------------------------------------------- helpers

  private computeOrderLines(lines: SalesOrderLineDto[]): {
    lines: ComputedOrderLine[];
    subtotal: number;
    taxTotal: number;
    total: number;
  } {
    const computed: ComputedOrderLine[] = lines.map((line, index) => {
      const discount = line.discount ?? 0;
      const taxRate = line.taxRate ?? 0;
      const lineTotal = round2(line.quantity * line.unitPrice - discount);
      const taxAmount = round2((lineTotal * taxRate) / 100);
      return {
        productId: line.productId,
        description: line.description,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        taxRate,
        discount,
        lineTotal,
        taxAmount,
        position: index,
      };
    });
    const subtotal = round2(computed.reduce((sum, line) => sum + line.lineTotal, 0));
    const taxTotal = round2(computed.reduce((sum, line) => sum + line.taxAmount, 0));
    return { lines: computed, subtotal, taxTotal, total: round2(subtotal + taxTotal) };
  }

  private computeInvoiceLines(lines: SalesInvoiceLineDto[]): {
    lines: ComputedInvoiceLine[];
    subtotal: number;
    taxTotal: number;
    total: number;
  } {
    const computed = lines.map((line, index) => {
      const taxRate = line.taxRate ?? 0;
      const lineTotal = round2(line.quantity * line.unitPrice);
      const taxAmount = round2((lineTotal * taxRate) / 100);
      return {
        productId: line.productId,
        description: line.description,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        taxRate,
        discount: 0,
        lineTotal,
        taxAmount,
        position: index,
      };
    });
    const subtotal = round2(computed.reduce((sum, line) => sum + line.lineTotal, 0));
    const taxTotal = round2(computed.reduce((sum, line) => sum + line.taxAmount, 0));
    return { lines: computed, subtotal, taxTotal, total: round2(subtotal + taxTotal) };
  }

  private async getCustomerOrThrow(tenantId: string, customerId: string) {
    const customer = await this.prisma.customer.findFirst({ where: { id: customerId, tenantId } });
    if (!customer) throw new BadRequestException('Customer is invalid.');
    return customer;
  }

  private async getSalesOrderOrThrow(tenantId: string, id: string) {
    const order = await this.prisma.salesOrder.findFirst({ where: { id, tenantId } });
    if (!order) throw new NotFoundException('Sales order not found.');
    return order;
  }

  // ---------------------------------------------------------------- sales orders

  async findAllSalesOrders(tenantId: string, query: SalesOrderQueryDto) {
    const where: Prisma.SalesOrderWhereInput = { tenantId };
    if (query.customerId) where.customerId = query.customerId;
    if (query.status) where.status = query.status;
    if (query.search) where.number = { contains: query.search, mode: 'insensitive' };
    const [items, total] = await Promise.all([
      this.prisma.salesOrder.findMany({
        where,
        include: {
          customer: { select: { id: true, name: true } },
          _count: { select: { lines: true } },
        },
        orderBy: { createdAt: query.sortOrder },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.salesOrder.count({ where }),
    ]);
    return buildPaginatedResult(items, total, query.page, query.limit);
  }

  async findOneSalesOrder(tenantId: string, id: string) {
    const order = await this.prisma.salesOrder.findFirst({
      where: { id, tenantId },
      include: {
        customer: { select: { id: true, name: true } },
        lines: { include: { product: { select: { id: true, sku: true, name: true } } } },
      },
    });
    if (!order) throw new NotFoundException('Sales order not found.');
    return order;
  }

  async createSalesOrder(tenantId: string, actorId: string, dto: CreateSalesOrderDto) {
    await this.getCustomerOrThrow(tenantId, dto.customerId);
    const { lines, subtotal, taxTotal, total } = this.computeOrderLines(dto.lines);
    const number = await nextDocumentNumber(this.prisma, tenantId, 'salesOrder', 'SO');

    const order = await this.prisma.transaction((tx) =>
      tx.salesOrder.create({
        data: {
          tenantId,
          number,
          customerId: dto.customerId,
          status: OrderStatus.DRAFT,
          orderDate: dto.orderDate,
          expectedDate: dto.expectedDate,
          currency: dto.currency,
          notes: dto.notes,
          subtotal,
          taxTotal,
          total,
          lines: {
            create: lines.map((line) => ({
              tenantId,
              productId: line.productId,
              description: line.description,
              quantity: line.quantity,
              unitPrice: line.unitPrice,
              taxRate: line.taxRate,
              discount: line.discount,
              lineTotal: line.lineTotal,
              position: line.position,
            })),
          },
        },
        include: { lines: true, customer: { select: { id: true, name: true } } },
      }),
    );

    await this.audit.record({
      tenantId,
      actorId,
      action: 'CREATE',
      entityType: 'SalesOrder',
      entityId: order.id,
    });
    return order;
  }

  async updateSalesOrder(tenantId: string, actorId: string, id: string, dto: UpdateSalesOrderDto) {
    const order = await this.getSalesOrderOrThrow(tenantId, id);
    if (order.status !== OrderStatus.DRAFT) {
      throw new BadRequestException('Only draft orders can be edited.');
    }
    if (dto.customerId) await this.getCustomerOrThrow(tenantId, dto.customerId);

    let totals: { subtotal: number; taxTotal: number; total: number } | undefined;
    let computedLines: ComputedOrderLine[] | undefined;
    if (dto.lines) {
      const computed = this.computeOrderLines(dto.lines);
      totals = { subtotal: computed.subtotal, taxTotal: computed.taxTotal, total: computed.total };
      computedLines = computed.lines;
    }

    const updated = await this.prisma.transaction(async (tx) => {
      if (computedLines) {
        await tx.salesOrderLine.deleteMany({ where: { tenantId, orderId: id } });
      }
      return tx.salesOrder.update({
        where: { id },
        data: {
          ...(dto.customerId ? { customerId: dto.customerId } : {}),
          ...(dto.orderDate ? { orderDate: dto.orderDate } : {}),
          ...(dto.expectedDate ? { expectedDate: dto.expectedDate } : {}),
          ...(dto.currency ? { currency: dto.currency } : {}),
          ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
          ...(totals ?? {}),
          ...(computedLines
            ? {
                lines: {
                  create: computedLines.map((line) => ({
                    tenantId,
                    productId: line.productId,
                    description: line.description,
                    quantity: line.quantity,
                    unitPrice: line.unitPrice,
                    taxRate: line.taxRate,
                    discount: line.discount,
                    lineTotal: line.lineTotal,
                    position: line.position,
                  })),
                },
              }
            : {}),
        },
        include: { lines: true, customer: { select: { id: true, name: true } } },
      });
    });

    await this.audit.record({
      tenantId,
      actorId,
      action: 'UPDATE',
      entityType: 'SalesOrder',
      entityId: id,
      changes: dto as unknown as Record<string, unknown>,
    });
    return updated;
  }

  async confirmSalesOrder(tenantId: string, actorId: string, id: string) {
    const order = await this.getSalesOrderOrThrow(tenantId, id);
    if (order.status !== OrderStatus.DRAFT) {
      throw new BadRequestException('Only draft orders can be confirmed.');
    }
    const updated = await this.prisma.salesOrder.update({
      where: { id },
      data: { status: OrderStatus.CONFIRMED },
    });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'POST',
      entityType: 'SalesOrder',
      entityId: id,
    });
    return updated;
  }

  async cancelSalesOrder(tenantId: string, actorId: string, id: string) {
    const order = await this.getSalesOrderOrThrow(tenantId, id);
    if (order.status === OrderStatus.INVOICED) {
      throw new BadRequestException('Invoiced orders cannot be cancelled.');
    }
    const updated = await this.prisma.salesOrder.update({
      where: { id },
      data: { status: OrderStatus.CANCELLED },
    });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'VOID',
      entityType: 'SalesOrder',
      entityId: id,
    });
    return updated;
  }

  async removeSalesOrder(tenantId: string, actorId: string, id: string) {
    const order = await this.getSalesOrderOrThrow(tenantId, id);
    if (order.status !== OrderStatus.DRAFT) {
      throw new BadRequestException('Only draft orders can be deleted.');
    }
    await this.prisma.salesOrder.delete({ where: { id } });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'DELETE',
      entityType: 'SalesOrder',
      entityId: id,
    });
    return { deleted: true, id };
  }

  // ---------------------------------------------------------------- deliveries

  async findAllDeliveries(tenantId: string, query: DeliveryQueryDto) {
    const where: Prisma.DeliveryWhereInput = { tenantId };
    if (query.customerId) where.customerId = query.customerId;
    if (query.status) where.status = query.status;
    if (query.search) where.number = { contains: query.search, mode: 'insensitive' };
    const [items, total] = await Promise.all([
      this.prisma.delivery.findMany({
        where,
        include: {
          customer: { select: { id: true, name: true } },
          _count: { select: { lines: true } },
        },
        orderBy: { createdAt: query.sortOrder },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.delivery.count({ where }),
    ]);
    return buildPaginatedResult(items, total, query.page, query.limit);
  }

  async findOneDelivery(tenantId: string, id: string) {
    const delivery = await this.prisma.delivery.findFirst({
      where: { id, tenantId },
      include: {
        customer: { select: { id: true, name: true } },
        order: { select: { id: true, number: true, status: true } },
        lines: { include: { product: { select: { id: true, sku: true, name: true } } } },
      },
    });
    if (!delivery) throw new NotFoundException('Delivery not found.');
    return delivery;
  }

  async createDelivery(tenantId: string, actorId: string, dto: CreateDeliveryDto) {
    await this.getCustomerOrThrow(tenantId, dto.customerId);

    let order: Prisma.SalesOrderGetPayload<{ include: { lines: true } }> | null = null;
    if (dto.orderId) {
      order = await this.prisma.salesOrder.findFirst({
        where: { id: dto.orderId, tenantId },
        include: { lines: true },
      });
      if (!order) throw new BadRequestException('Sales order is invalid.');
    }

    const number = await nextDocumentNumber(this.prisma, tenantId, 'delivery', 'DLV');

    const delivery = await this.prisma.transaction(async (tx) => {
      const created = await tx.delivery.create({
        data: {
          tenantId,
          number,
          orderId: dto.orderId,
          customerId: dto.customerId,
          status: DocumentStatus.DRAFT,
          deliveryDate: dto.deliveryDate,
          notes: dto.notes,
          lines: {
            create: dto.lines.map((line, index) => ({
              tenantId,
              productId: line.productId,
              quantity: line.quantity,
              position: index,
            })),
          },
        },
        include: { lines: true },
      });

      if (order && order.status !== OrderStatus.CANCELLED) {
        for (const line of dto.lines) {
          if (!line.orderLineId) continue;
          const orderLine = order.lines.find((candidate) => candidate.id === line.orderLineId);
          if (!orderLine) continue;
          await tx.salesOrderLine.update({
            where: { id: orderLine.id },
            data: { deliveredQty: { increment: line.quantity } },
          });
        }
        const refreshed = await tx.salesOrderLine.findMany({
          where: { tenantId, orderId: order.id },
        });
        if (refreshed.length) {
          const fullyDelivered = refreshed.every(
            (line) => Number(line.deliveredQty) >= Number(line.quantity),
          );
          const partiallyDelivered = refreshed.some((line) => Number(line.deliveredQty) > 0);
          const status = fullyDelivered
            ? OrderStatus.FULFILLED
            : partiallyDelivered
              ? OrderStatus.PARTIALLY_FULFILLED
              : order.status;
          if (status !== order.status) {
            await tx.salesOrder.update({ where: { id: order.id }, data: { status } });
          }
        }
      }

      return created;
    });

    await this.audit.record({
      tenantId,
      actorId,
      action: 'CREATE',
      entityType: 'Delivery',
      entityId: delivery.id,
    });
    return delivery;
  }

  async postDelivery(tenantId: string, actorId: string, id: string, dto: PostDeliveryDto) {
    const delivery = await this.prisma.delivery.findFirst({
      where: { id, tenantId },
      include: { lines: true },
    });
    if (!delivery) throw new NotFoundException('Delivery not found.');
    if (delivery.status !== DocumentStatus.DRAFT) {
      throw new BadRequestException('Only draft deliveries can be posted.');
    }
    const warehouse = await this.prisma.warehouse.findFirst({
      where: { id: dto.warehouseId, tenantId },
    });
    if (!warehouse) throw new BadRequestException('Warehouse is invalid.');

    await this.prisma.transaction(async (tx) => {
      for (const line of delivery.lines) {
        await applyStockMovement(tx, {
          tenantId,
          productId: line.productId,
          warehouseId: dto.warehouseId,
          type: StockMovementType.ISSUE,
          quantity: -Number(line.quantity),
          referenceType: 'Delivery',
          referenceId: delivery.id,
          reference: delivery.number,
          createdById: actorId,
        });
      }
      await tx.delivery.update({ where: { id }, data: { status: DocumentStatus.POSTED } });
    });

    await this.audit.record({
      tenantId,
      actorId,
      action: 'POST',
      entityType: 'Delivery',
      entityId: id,
    });
    return this.findOneDelivery(tenantId, id);
  }

  // ---------------------------------------------------------------- sales invoices

  async findAllSalesInvoices(tenantId: string, query: SalesInvoiceQueryDto) {
    const where: Prisma.SalesInvoiceWhereInput = { tenantId };
    if (query.customerId) where.customerId = query.customerId;
    if (query.status) where.status = query.status;
    if (query.search) where.number = { contains: query.search, mode: 'insensitive' };
    const [items, total] = await Promise.all([
      this.prisma.salesInvoice.findMany({
        where,
        include: {
          customer: { select: { id: true, name: true } },
          _count: { select: { lines: true } },
        },
        orderBy: { createdAt: query.sortOrder },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.salesInvoice.count({ where }),
    ]);
    return buildPaginatedResult(items, total, query.page, query.limit);
  }

  async findOneSalesInvoice(tenantId: string, id: string) {
    const invoice = await this.prisma.salesInvoice.findFirst({
      where: { id, tenantId },
      include: {
        customer: { select: { id: true, name: true } },
        lines: true,
        payments: true,
      },
    });
    if (!invoice) throw new NotFoundException('Sales invoice not found.');
    return invoice;
  }

  async createSalesInvoice(tenantId: string, actorId: string, dto: CreateSalesInvoiceDto) {
    await this.getCustomerOrThrow(tenantId, dto.customerId);

    if (dto.orderId) {
      const order = await this.prisma.salesOrder.findFirst({
        where: { id: dto.orderId, tenantId },
      });
      if (!order) throw new BadRequestException('Sales order is invalid.');
    }
    if (dto.deliveryId) {
      const delivery = await this.prisma.delivery.findFirst({
        where: { id: dto.deliveryId, tenantId },
      });
      if (!delivery) throw new BadRequestException('Delivery is invalid.');
    }

    const issueDate = dto.issueDate ?? new Date();
    if (dto.dueDate < issueDate) {
      throw new BadRequestException('Due date must be on or after the issue date.');
    }

    const { lines, subtotal, taxTotal, total } = this.computeInvoiceLines(dto.lines);
    const number = await nextDocumentNumber(this.prisma, tenantId, 'salesInvoice', 'INV');

    const invoice = await this.prisma.transaction((tx) =>
      tx.salesInvoice.create({
        data: {
          tenantId,
          number,
          customerId: dto.customerId,
          orderId: dto.orderId,
          deliveryId: dto.deliveryId,
          status: InvoiceStatus.ISSUED,
          issueDate,
          dueDate: dto.dueDate,
          currency: dto.currency,
          notes: dto.notes,
          subtotal,
          taxTotal,
          total,
          amountPaid: 0,
          lines: {
            create: lines.map((line) => ({
              tenantId,
              productId: line.productId,
              description: line.description,
              quantity: line.quantity,
              unitPrice: line.unitPrice,
              taxRate: line.taxRate,
              lineTotal: line.lineTotal,
              position: line.position,
            })),
          },
        },
        include: { lines: true },
      }),
    );

    await this.audit.record({
      tenantId,
      actorId,
      action: 'CREATE',
      entityType: 'SalesInvoice',
      entityId: invoice.id,
    });
    return invoice;
  }

  async voidSalesInvoice(tenantId: string, actorId: string, id: string) {
    const invoice = await this.prisma.salesInvoice.findFirst({ where: { id, tenantId } });
    if (!invoice) throw new NotFoundException('Sales invoice not found.');
    const paymentCount = await this.prisma.customerPayment.count({
      where: { tenantId, invoiceId: id },
    });
    if (paymentCount > 0) {
      throw new BadRequestException('Invoices with payments cannot be voided.');
    }
    const updated = await this.prisma.salesInvoice.update({
      where: { id },
      data: { status: InvoiceStatus.VOID },
    });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'VOID',
      entityType: 'SalesInvoice',
      entityId: id,
    });
    return updated;
  }

  // ---------------------------------------------------------------- customer payments

  async findAllCustomerPayments(tenantId: string, query: CustomerPaymentQueryDto) {
    const where: Prisma.CustomerPaymentWhereInput = { tenantId };
    if (query.customerId) where.customerId = query.customerId;
    if (query.invoiceId) where.invoiceId = query.invoiceId;
    if (query.search) where.number = { contains: query.search, mode: 'insensitive' };
    const [items, total] = await Promise.all([
      this.prisma.customerPayment.findMany({
        where,
        include: {
          customer: { select: { id: true, name: true } },
          invoice: { select: { id: true, number: true, status: true } },
        },
        orderBy: { paidAt: query.sortOrder },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.customerPayment.count({ where }),
    ]);
    return buildPaginatedResult(items, total, query.page, query.limit);
  }

  async createCustomerPayment(tenantId: string, actorId: string, dto: CreateCustomerPaymentDto) {
    if (dto.amount <= 0) throw new BadRequestException('Payment amount must be greater than zero.');
    await this.getCustomerOrThrow(tenantId, dto.customerId);

    let invoice: { id: string; total: Prisma.Decimal; amountPaid: Prisma.Decimal } | null = null;
    if (dto.invoiceId) {
      invoice = await this.prisma.salesInvoice.findFirst({
        where: { id: dto.invoiceId, tenantId },
      });
      if (!invoice) throw new BadRequestException('Invoice is invalid.');
      const remaining = round2(Number(invoice.total) - Number(invoice.amountPaid));
      if (dto.amount > remaining) {
        throw new BadRequestException('Payment exceeds the invoice outstanding balance.');
      }
    }

    const number = await nextDocumentNumber(this.prisma, tenantId, 'customerPayment', 'PMT');

    const payment = await this.prisma.transaction(async (tx) => {
      const created = await tx.customerPayment.create({
        data: {
          tenantId,
          number,
          customerId: dto.customerId,
          invoiceId: dto.invoiceId,
          amount: dto.amount,
          method: dto.method ?? PaymentMethod.BANK_TRANSFER,
          reference: dto.reference,
          paidAt: dto.paidAt,
          notes: dto.notes,
          createdById: actorId,
        },
        include: { customer: { select: { id: true, name: true } } },
      });

      if (invoice) {
        const newPaid = round2(Number(invoice.amountPaid) + dto.amount);
        const status =
          newPaid >= Number(invoice.total) ? InvoiceStatus.PAID : InvoiceStatus.PARTIALLY_PAID;
        await tx.salesInvoice.update({
          where: { id: invoice.id },
          data: { amountPaid: { increment: dto.amount }, status },
        });
      }

      return created;
    });

    await this.audit.record({
      tenantId,
      actorId,
      action: 'CREATE',
      entityType: 'CustomerPayment',
      entityId: payment.id,
    });
    this.events.emit({
      type: 'invoice.paid',
      tenantId,
      entityType: 'CustomerPayment',
      entityId: payment.id,
      actorId,
      payload: { number: payment.number, amount: dto.amount, invoiceId: dto.invoiceId },
    });
    return payment;
  }
}
