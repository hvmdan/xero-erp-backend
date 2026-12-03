import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DocumentStatus, InvoiceStatus, OrderStatus, PaymentMethod, Prisma, StockMovementType } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { AuditService } from '@/audit-logs/audit.service';
import { EventBusService } from '@/common/events/event-bus.service';
import { buildPaginatedResult } from '@/common/dto/pagination.dto';
import { nextDocumentNumber } from '@/common/utils/sequence.util';
import { applyStockMovement } from '@/inventory/stock.util';
import {
  CreateGoodsReceiptDto,
  CreatePurchaseInvoiceDto,
  CreatePurchaseOrderDto,
  CreateSupplierPaymentDto,
  GoodsReceiptQueryDto,
  PurchaseInvoiceLineDto,
  PurchaseInvoiceQueryDto,
  PurchaseOrderLineDto,
  PurchaseOrderQueryDto,
  SupplierPaymentQueryDto,
  UpdatePurchaseOrderDto,
} from './dto/purchasing.dto';

const round2 = (value: number): number => Math.round(value * 100) / 100;

interface ComputedOrderLine {
  productId: string;
  description?: string;
  quantity: number;
  unitCost: number;
  taxRate: number;
  lineTotal: number;
  taxAmount: number;
  position: number;
}

interface ComputedInvoiceLine {
  productId?: string;
  description: string;
  quantity: number;
  unitCost: number;
  taxRate: number;
  lineTotal: number;
  taxAmount: number;
  position: number;
}

@Injectable()
export class PurchasingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly events: EventBusService,
  ) {}

  // ---------------------------------------------------------------- helpers

  private computeOrderLines(lines: PurchaseOrderLineDto[]): {
    lines: ComputedOrderLine[];
    subtotal: number;
    taxTotal: number;
    total: number;
  } {
    const computed: ComputedOrderLine[] = lines.map((line, index) => {
      const taxRate = line.taxRate ?? 0;
      const lineTotal = round2(line.quantity * line.unitCost);
      const taxAmount = round2((lineTotal * taxRate) / 100);
      return {
        productId: line.productId,
        description: line.description,
        quantity: line.quantity,
        unitCost: line.unitCost,
        taxRate,
        lineTotal,
        taxAmount,
        position: index,
      };
    });
    const subtotal = round2(computed.reduce((sum, line) => sum + line.lineTotal, 0));
    const taxTotal = round2(computed.reduce((sum, line) => sum + line.taxAmount, 0));
    return { lines: computed, subtotal, taxTotal, total: round2(subtotal + taxTotal) };
  }

  private computeInvoiceLines(lines: PurchaseInvoiceLineDto[]): {
    lines: ComputedInvoiceLine[];
    subtotal: number;
    taxTotal: number;
    total: number;
  } {
    const computed = lines.map((line, index) => {
      const taxRate = line.taxRate ?? 0;
      const lineTotal = round2(line.quantity * line.unitCost);
      const taxAmount = round2((lineTotal * taxRate) / 100);
      return {
        productId: line.productId,
        description: line.description,
        quantity: line.quantity,
        unitCost: line.unitCost,
        taxRate,
        lineTotal,
        taxAmount,
        position: index,
      };
    });
    const subtotal = round2(computed.reduce((sum, line) => sum + line.lineTotal, 0));
    const taxTotal = round2(computed.reduce((sum, line) => sum + line.taxAmount, 0));
    return { lines: computed, subtotal, taxTotal, total: round2(subtotal + taxTotal) };
  }

  private async getSupplierOrThrow(tenantId: string, supplierId: string) {
    const supplier = await this.prisma.supplier.findFirst({ where: { id: supplierId, tenantId } });
    if (!supplier) throw new BadRequestException('Supplier is invalid.');
    return supplier;
  }

  private async getPurchaseOrderOrThrow(tenantId: string, id: string) {
    const order = await this.prisma.purchaseOrder.findFirst({ where: { id, tenantId } });
    if (!order) throw new NotFoundException('Purchase order not found.');
    return order;
  }

  private async getWarehouseOrThrow(tenantId: string, warehouseId: string) {
    const warehouse = await this.prisma.warehouse.findFirst({ where: { id: warehouseId, tenantId } });
    if (!warehouse) throw new BadRequestException('Warehouse is invalid.');
    return warehouse;
  }

  // ---------------------------------------------------------------- purchase orders

  async findAllPurchaseOrders(tenantId: string, query: PurchaseOrderQueryDto) {
    const where: Prisma.PurchaseOrderWhereInput = { tenantId };
    if (query.supplierId) where.supplierId = query.supplierId;
    if (query.status) where.status = query.status;
    if (query.search) where.number = { contains: query.search, mode: 'insensitive' };
    const [items, total] = await Promise.all([
      this.prisma.purchaseOrder.findMany({
        where,
        include: {
          supplier: { select: { id: true, name: true } },
          _count: { select: { lines: true } },
        },
        orderBy: { createdAt: query.sortOrder },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.purchaseOrder.count({ where }),
    ]);
    return buildPaginatedResult(items, total, query.page, query.limit);
  }

  async findOnePurchaseOrder(tenantId: string, id: string) {
    const order = await this.prisma.purchaseOrder.findFirst({
      where: { id, tenantId },
      include: {
        supplier: { select: { id: true, name: true } },
        lines: { include: { product: { select: { id: true, sku: true, name: true } } } },
      },
    });
    if (!order) throw new NotFoundException('Purchase order not found.');
    return order;
  }

  async createPurchaseOrder(tenantId: string, actorId: string, dto: CreatePurchaseOrderDto) {
    await this.getSupplierOrThrow(tenantId, dto.supplierId);
    const { lines, subtotal, taxTotal, total } = this.computeOrderLines(dto.lines);
    const number = await nextDocumentNumber(this.prisma, tenantId, 'purchaseOrder', 'PO');

    const order = await this.prisma.transaction((tx) =>
      tx.purchaseOrder.create({
        data: {
          tenantId,
          number,
          supplierId: dto.supplierId,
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
              unitCost: line.unitCost,
              taxRate: line.taxRate,
              lineTotal: line.lineTotal,
              position: line.position,
            })),
          },
        },
        include: { lines: true, supplier: { select: { id: true, name: true } } },
      }),
    );

    await this.audit.record({
      tenantId,
      actorId,
      action: 'CREATE',
      entityType: 'PurchaseOrder',
      entityId: order.id,
    });
    this.events.emit({
      type: 'purchase-order.created',
      tenantId,
      entityType: 'PurchaseOrder',
      entityId: order.id,
      actorId,
      payload: { number: order.number, total: Number(order.total) },
    });
    return order;
  }

  async updatePurchaseOrder(
    tenantId: string,
    actorId: string,
    id: string,
    dto: UpdatePurchaseOrderDto,
  ) {
    const order = await this.getPurchaseOrderOrThrow(tenantId, id);
    if (order.status !== OrderStatus.DRAFT) {
      throw new BadRequestException('Only draft orders can be edited.');
    }
    if (dto.supplierId) await this.getSupplierOrThrow(tenantId, dto.supplierId);

    let totals: { subtotal: number; taxTotal: number; total: number } | undefined;
    let computedLines: ComputedOrderLine[] | undefined;
    if (dto.lines) {
      const computed = this.computeOrderLines(dto.lines);
      totals = { subtotal: computed.subtotal, taxTotal: computed.taxTotal, total: computed.total };
      computedLines = computed.lines;
    }

    const updated = await this.prisma.transaction(async (tx) => {
      if (computedLines) {
        await tx.purchaseOrderLine.deleteMany({ where: { tenantId, orderId: id } });
      }
      return tx.purchaseOrder.update({
        where: { id },
        data: {
          ...(dto.supplierId ? { supplierId: dto.supplierId } : {}),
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
                    unitCost: line.unitCost,
                    taxRate: line.taxRate,
                    lineTotal: line.lineTotal,
                    position: line.position,
                  })),
                },
              }
            : {}),
        },
        include: { lines: true, supplier: { select: { id: true, name: true } } },
      });
    });

    await this.audit.record({
      tenantId,
      actorId,
      action: 'UPDATE',
      entityType: 'PurchaseOrder',
      entityId: id,
      changes: dto as unknown as Record<string, unknown>,
    });
    return updated;
  }

  async confirmPurchaseOrder(tenantId: string, actorId: string, id: string) {
    const order = await this.getPurchaseOrderOrThrow(tenantId, id);
    if (order.status !== OrderStatus.DRAFT) {
      throw new BadRequestException('Only draft orders can be confirmed.');
    }
    const updated = await this.prisma.purchaseOrder.update({
      where: { id },
      data: { status: OrderStatus.CONFIRMED },
    });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'POST',
      entityType: 'PurchaseOrder',
      entityId: id,
    });
    return updated;
  }

  async cancelPurchaseOrder(tenantId: string, actorId: string, id: string) {
    const order = await this.getPurchaseOrderOrThrow(tenantId, id);
    if (order.status === OrderStatus.INVOICED) {
      throw new BadRequestException('Invoiced orders cannot be cancelled.');
    }
    const updated = await this.prisma.purchaseOrder.update({
      where: { id },
      data: { status: OrderStatus.CANCELLED },
    });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'VOID',
      entityType: 'PurchaseOrder',
      entityId: id,
    });
    return updated;
  }

  async removePurchaseOrder(tenantId: string, actorId: string, id: string) {
    const order = await this.getPurchaseOrderOrThrow(tenantId, id);
    if (order.status !== OrderStatus.DRAFT) {
      throw new BadRequestException('Only draft orders can be deleted.');
    }
    await this.prisma.purchaseOrder.delete({ where: { id } });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'DELETE',
      entityType: 'PurchaseOrder',
      entityId: id,
    });
    return { deleted: true, id };
  }

  // ---------------------------------------------------------------- goods receipts

  async findAllGoodsReceipts(tenantId: string, query: GoodsReceiptQueryDto) {
    const where: Prisma.GoodsReceiptWhereInput = { tenantId };
    if (query.supplierId) where.supplierId = query.supplierId;
    if (query.status) where.status = query.status;
    if (query.search) where.number = { contains: query.search, mode: 'insensitive' };
    const [items, total] = await Promise.all([
      this.prisma.goodsReceipt.findMany({
        where,
        include: {
          supplier: { select: { id: true, name: true } },
          _count: { select: { lines: true } },
        },
        orderBy: { createdAt: query.sortOrder },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.goodsReceipt.count({ where }),
    ]);
    return buildPaginatedResult(items, total, query.page, query.limit);
  }

  async findOneGoodsReceipt(tenantId: string, id: string) {
    const receipt = await this.prisma.goodsReceipt.findFirst({
      where: { id, tenantId },
      include: {
        supplier: { select: { id: true, name: true } },
        order: { select: { id: true, number: true, status: true } },
        lines: { include: { product: { select: { id: true, sku: true, name: true } } } },
      },
    });
    if (!receipt) throw new NotFoundException('Goods receipt not found.');
    return receipt;
  }

  async createGoodsReceipt(tenantId: string, actorId: string, dto: CreateGoodsReceiptDto) {
    await this.getSupplierOrThrow(tenantId, dto.supplierId);
    await this.getWarehouseOrThrow(tenantId, dto.warehouseId);

    if (dto.orderId) {
      const order = await this.prisma.purchaseOrder.findFirst({
        where: { id: dto.orderId, tenantId },
      });
      if (!order) throw new BadRequestException('Purchase order is invalid.');
    }

    const number = await nextDocumentNumber(this.prisma, tenantId, 'goodsReceipt', 'GRN');

    const receipt = await this.prisma.transaction((tx) =>
      tx.goodsReceipt.create({
        data: {
          tenantId,
          number,
          orderId: dto.orderId,
          supplierId: dto.supplierId,
          warehouseId: dto.warehouseId,
          status: DocumentStatus.DRAFT,
          receivedAt: dto.receivedAt,
          notes: dto.notes,
          lines: {
            create: dto.lines.map((line, index) => ({
              tenantId,
              productId: line.productId,
              quantity: line.quantity,
              unitCost: line.unitCost,
              position: index,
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
      entityType: 'GoodsReceipt',
      entityId: receipt.id,
    });
    return receipt;
  }

  async postGoodsReceipt(tenantId: string, actorId: string, id: string) {
    const receipt = await this.prisma.goodsReceipt.findFirst({
      where: { id, tenantId },
      include: { lines: true },
    });
    if (!receipt) throw new NotFoundException('Goods receipt not found.');
    if (receipt.status !== DocumentStatus.DRAFT) {
      throw new BadRequestException('Only draft goods receipts can be posted.');
    }
    if (!receipt.warehouseId) {
      throw new BadRequestException('A warehouse is required to post this goods receipt.');
    }
    const warehouseId = receipt.warehouseId;

    const order = receipt.orderId
      ? await this.prisma.purchaseOrder.findFirst({
          where: { id: receipt.orderId, tenantId },
          include: { lines: true },
        })
      : null;

    await this.prisma.transaction(async (tx) => {
      for (const line of receipt.lines) {
        const unitCost = Number(line.unitCost);
        await applyStockMovement(tx, {
          tenantId,
          productId: line.productId,
          warehouseId,
          type: StockMovementType.RECEIPT,
          quantity: Number(line.quantity),
          unitCost,
          referenceType: 'GoodsReceipt',
          referenceId: receipt.id,
          reference: receipt.number,
          createdById: actorId,
        });
        await tx.product.update({
          where: { id: line.productId },
          data: { costPrice: unitCost },
        });
      }

      if (order && order.status !== OrderStatus.CANCELLED) {
        for (const line of receipt.lines) {
          const orderLine = order.lines.find((candidate) => candidate.productId === line.productId);
          if (!orderLine) continue;
          await tx.purchaseOrderLine.update({
            where: { id: orderLine.id },
            data: { receivedQty: { increment: Number(line.quantity) } },
          });
        }
        const refreshed = await tx.purchaseOrderLine.findMany({
          where: { tenantId, orderId: order.id },
        });
        if (refreshed.length) {
          const fullyReceived = refreshed.every(
            (line) => Number(line.receivedQty) >= Number(line.quantity),
          );
          const partiallyReceived = refreshed.some((line) => Number(line.receivedQty) > 0);
          const status = fullyReceived
            ? OrderStatus.FULFILLED
            : partiallyReceived
              ? OrderStatus.PARTIALLY_FULFILLED
              : order.status;
          if (status !== order.status) {
            await tx.purchaseOrder.update({ where: { id: order.id }, data: { status } });
          }
        }
      }

      await tx.goodsReceipt.update({ where: { id }, data: { status: DocumentStatus.POSTED } });
    });

    await this.audit.record({
      tenantId,
      actorId,
      action: 'POST',
      entityType: 'GoodsReceipt',
      entityId: id,
    });
    this.events.emit({
      type: 'purchase-order.received',
      tenantId,
      entityType: 'GoodsReceipt',
      entityId: id,
      actorId,
      payload: { number: receipt.number, lines: receipt.lines.length },
    });
    return this.findOneGoodsReceipt(tenantId, id);
  }

  // ---------------------------------------------------------------- purchase invoices

  async findAllPurchaseInvoices(tenantId: string, query: PurchaseInvoiceQueryDto) {
    const where: Prisma.PurchaseInvoiceWhereInput = { tenantId };
    if (query.supplierId) where.supplierId = query.supplierId;
    if (query.status) where.status = query.status;
    if (query.search) where.number = { contains: query.search, mode: 'insensitive' };
    const [items, total] = await Promise.all([
      this.prisma.purchaseInvoice.findMany({
        where,
        include: {
          supplier: { select: { id: true, name: true } },
          _count: { select: { lines: true } },
        },
        orderBy: { createdAt: query.sortOrder },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.purchaseInvoice.count({ where }),
    ]);
    return buildPaginatedResult(items, total, query.page, query.limit);
  }

  async findOnePurchaseInvoice(tenantId: string, id: string) {
    const invoice = await this.prisma.purchaseInvoice.findFirst({
      where: { id, tenantId },
      include: {
        supplier: { select: { id: true, name: true } },
        lines: true,
        payments: true,
      },
    });
    if (!invoice) throw new NotFoundException('Purchase invoice not found.');
    return invoice;
  }

  async createPurchaseInvoice(tenantId: string, actorId: string, dto: CreatePurchaseInvoiceDto) {
    await this.getSupplierOrThrow(tenantId, dto.supplierId);

    if (dto.orderId) {
      const order = await this.prisma.purchaseOrder.findFirst({
        where: { id: dto.orderId, tenantId },
      });
      if (!order) throw new BadRequestException('Purchase order is invalid.');
    }

    const issueDate = dto.issueDate ?? new Date();
    if (dto.dueDate < issueDate) {
      throw new BadRequestException('Due date must be on or after the issue date.');
    }

    const { lines, subtotal, taxTotal, total } = this.computeInvoiceLines(dto.lines);
    const number = await nextDocumentNumber(this.prisma, tenantId, 'purchaseInvoice', 'PINV');

    const invoice = await this.prisma.transaction((tx) =>
      tx.purchaseInvoice.create({
        data: {
          tenantId,
          number,
          supplierId: dto.supplierId,
          orderId: dto.orderId,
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
              unitCost: line.unitCost,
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
      entityType: 'PurchaseInvoice',
      entityId: invoice.id,
    });
    return invoice;
  }

  async voidPurchaseInvoice(tenantId: string, actorId: string, id: string) {
    const invoice = await this.prisma.purchaseInvoice.findFirst({ where: { id, tenantId } });
    if (!invoice) throw new NotFoundException('Purchase invoice not found.');
    const paymentCount = await this.prisma.supplierPayment.count({
      where: { tenantId, invoiceId: id },
    });
    if (paymentCount > 0) {
      throw new BadRequestException('Invoices with payments cannot be voided.');
    }
    const updated = await this.prisma.purchaseInvoice.update({
      where: { id },
      data: { status: InvoiceStatus.VOID },
    });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'VOID',
      entityType: 'PurchaseInvoice',
      entityId: id,
    });
    return updated;
  }

  // ---------------------------------------------------------------- supplier payments

  async findAllSupplierPayments(tenantId: string, query: SupplierPaymentQueryDto) {
    const where: Prisma.SupplierPaymentWhereInput = { tenantId };
    if (query.supplierId) where.supplierId = query.supplierId;
    if (query.invoiceId) where.invoiceId = query.invoiceId;
    if (query.search) where.number = { contains: query.search, mode: 'insensitive' };
    const [items, total] = await Promise.all([
      this.prisma.supplierPayment.findMany({
        where,
        include: {
          supplier: { select: { id: true, name: true } },
          invoice: { select: { id: true, number: true, status: true } },
        },
        orderBy: { paidAt: query.sortOrder },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.supplierPayment.count({ where }),
    ]);
    return buildPaginatedResult(items, total, query.page, query.limit);
  }

  async createSupplierPayment(tenantId: string, actorId: string, dto: CreateSupplierPaymentDto) {
    if (dto.amount <= 0) throw new BadRequestException('Payment amount must be greater than zero.');
    await this.getSupplierOrThrow(tenantId, dto.supplierId);

    let invoice: { id: string; total: Prisma.Decimal; amountPaid: Prisma.Decimal } | null = null;
    if (dto.invoiceId) {
      invoice = await this.prisma.purchaseInvoice.findFirst({
        where: { id: dto.invoiceId, tenantId },
      });
      if (!invoice) throw new BadRequestException('Invoice is invalid.');
      const remaining = round2(Number(invoice.total) - Number(invoice.amountPaid));
      if (dto.amount > remaining) {
        throw new BadRequestException('Payment exceeds the invoice outstanding balance.');
      }
    }

    const number = await nextDocumentNumber(this.prisma, tenantId, 'supplierPayment', 'SPMT');

    const payment = await this.prisma.transaction(async (tx) => {
      const created = await tx.supplierPayment.create({
        data: {
          tenantId,
          number,
          supplierId: dto.supplierId,
          invoiceId: dto.invoiceId,
          amount: dto.amount,
          method: dto.method ?? PaymentMethod.BANK_TRANSFER,
          reference: dto.reference,
          paidAt: dto.paidAt,
          notes: dto.notes,
          createdById: actorId,
        },
        include: { supplier: { select: { id: true, name: true } } },
      });

      if (invoice) {
        const newPaid = round2(Number(invoice.amountPaid) + dto.amount);
        const status =
          newPaid >= Number(invoice.total) ? InvoiceStatus.PAID : InvoiceStatus.PARTIALLY_PAID;
        await tx.purchaseInvoice.update({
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
      entityType: 'SupplierPayment',
      entityId: payment.id,
    });
    return payment;
  }
}
