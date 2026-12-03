import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { AuditService } from '@/audit-logs/audit.service';
import { buildPaginatedResult } from '@/common/dto/pagination.dto';
import { nextDocumentNumber } from '@/common/utils/sequence.util';
import { applyStockMovement } from '@/inventory/stock.util';
import {
  BomQueryDto,
  CompleteWorkOrderDto,
  CreateBomDto,
  CreateWorkOrderDto,
  UpdateBomDto,
  WorkOrderQueryDto,
} from './dto/manufacturing.dto';

const round3 = (value: number) => Math.round(value * 1000) / 1000;

const PRODUCT_SELECT = { select: { id: true, name: true, sku: true } };

@Injectable()
export class BomsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async findAll(tenantId: string, query: BomQueryDto) {
    const where: Prisma.BillOfMaterialWhereInput = { tenantId };
    if (query.productId) where.productId = query.productId;
    if (query.isActive !== undefined) where.isActive = query.isActive;

    const [items, total] = await Promise.all([
      this.prisma.billOfMaterial.findMany({
        where,
        include: {
          product: PRODUCT_SELECT,
          components: {
            include: { product: PRODUCT_SELECT },
            orderBy: { position: 'asc' },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.billOfMaterial.count({ where }),
    ]);
    return buildPaginatedResult(items, total, query.page, query.limit);
  }

  async findOne(tenantId: string, id: string) {
    const bom = await this.prisma.billOfMaterial.findFirst({
      where: { id, tenantId },
      include: {
        product: PRODUCT_SELECT,
        components: { include: { product: PRODUCT_SELECT }, orderBy: { position: 'asc' } },
      },
    });
    if (!bom) throw new NotFoundException('Bill of materials not found.');
    return bom;
  }

  private async assertProduct(tenantId: string, productId: string) {
    const product = await this.prisma.product.findFirst({ where: { id: productId, tenantId } });
    if (!product) throw new BadRequestException('Product is invalid.');
  }

  private async assertComponents(tenantId: string, componentIds: string[]) {
    const unique = [...new Set(componentIds)];
    const count = await this.prisma.product.count({ where: { tenantId, id: { in: unique } } });
    if (count !== unique.length) {
      throw new BadRequestException('One or more component products are invalid.');
    }
  }

  async create(tenantId: string, actorId: string, dto: CreateBomDto) {
    await this.assertProduct(tenantId, dto.productId);
    await this.assertComponents(
      tenantId,
      dto.components.map((component) => component.componentProductId),
    );

    const bom = await this.prisma.transaction((tx) =>
      tx.billOfMaterial.create({
        data: {
          tenantId,
          productId: dto.productId,
          name: dto.name,
          version: dto.version ?? '1.0',
          quantity: dto.quantity ?? 1,
          notes: dto.notes,
          isActive: dto.isActive ?? true,
          components: {
            create: dto.components.map((component, index) => ({
              tenantId,
              componentProductId: component.componentProductId,
              quantity: component.quantity,
              scrapPercent: component.scrapPercent ?? 0,
              position: index,
            })),
          },
        },
        include: {
          product: PRODUCT_SELECT,
          components: { include: { product: PRODUCT_SELECT } },
        },
      }),
    );
    await this.audit.record({
      tenantId,
      actorId,
      action: 'CREATE',
      entityType: 'BillOfMaterial',
      entityId: bom.id,
    });
    return bom;
  }

  async update(tenantId: string, actorId: string, id: string, dto: UpdateBomDto) {
    await this.findOne(tenantId, id);
    if (dto.components) {
      await this.assertComponents(
        tenantId,
        dto.components.map((component) => component.componentProductId),
      );
    }

    const bom = await this.prisma.transaction(async (tx) => {
      if (dto.components) {
        await tx.bomComponent.deleteMany({ where: { tenantId, bomId: id } });
      }
      return tx.billOfMaterial.update({
        where: { id },
        data: {
          name: dto.name,
          version: dto.version,
          quantity: dto.quantity,
          isActive: dto.isActive,
          notes: dto.notes,
          ...(dto.components
            ? {
                components: {
                  create: dto.components.map((component, index) => ({
                    tenantId,
                    componentProductId: component.componentProductId,
                    quantity: component.quantity,
                    scrapPercent: component.scrapPercent ?? 0,
                    position: index,
                  })),
                },
              }
            : {}),
        },
        include: {
          product: PRODUCT_SELECT,
          components: { include: { product: PRODUCT_SELECT } },
        },
      });
    });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'UPDATE',
      entityType: 'BillOfMaterial',
      entityId: id,
      changes: dto as unknown as Record<string, unknown>,
    });
    return bom;
  }

  async remove(tenantId: string, actorId: string, id: string) {
    await this.findOne(tenantId, id);
    const activeWorkOrders = await this.prisma.workOrder.count({
      where: { tenantId, bomId: id, status: { not: 'CANCELLED' } },
    });
    if (activeWorkOrders) {
      throw new BadRequestException('BOM is referenced by work orders and cannot be deleted.');
    }
    await this.prisma.billOfMaterial.delete({ where: { id } });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'DELETE',
      entityType: 'BillOfMaterial',
      entityId: id,
    });
    return { deleted: true, id };
  }
}

@Injectable()
export class WorkOrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async findAll(tenantId: string, query: WorkOrderQueryDto) {
    const where: Prisma.WorkOrderWhereInput = { tenantId };
    if (query.status) where.status = query.status;
    if (query.productId) where.productId = query.productId;

    const [items, total] = await Promise.all([
      this.prisma.workOrder.findMany({
        where,
        include: {
          product: PRODUCT_SELECT,
          bom: { select: { id: true, name: true, version: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.workOrder.count({ where }),
    ]);
    return buildPaginatedResult(items, total, query.page, query.limit);
  }

  async findOne(tenantId: string, id: string) {
    const workOrder = await this.prisma.workOrder.findFirst({
      where: { id, tenantId },
      include: {
        product: PRODUCT_SELECT,
        bom: {
          include: { components: { include: { product: PRODUCT_SELECT } } },
        },
      },
    });
    if (!workOrder) throw new NotFoundException('Work order not found.');
    return workOrder;
  }

  async create(tenantId: string, actorId: string, dto: CreateWorkOrderDto) {
    const product = await this.prisma.product.findFirst({
      where: { id: dto.productId, tenantId },
    });
    if (!product) throw new BadRequestException('Product is invalid.');
    if (dto.bomId) {
      const bom = await this.prisma.billOfMaterial.findFirst({
        where: { id: dto.bomId, tenantId },
      });
      if (!bom) throw new BadRequestException('Bill of materials is invalid.');
    }
    if (dto.warehouseId) {
      const warehouse = await this.prisma.warehouse.findFirst({
        where: { id: dto.warehouseId, tenantId },
      });
      if (!warehouse) throw new BadRequestException('Warehouse is invalid.');
    }

    const number = await nextDocumentNumber(this.prisma, tenantId, 'workOrder', 'WO');
    const workOrder = await this.prisma.workOrder.create({
      data: {
        tenantId,
        number,
        productId: dto.productId,
        bomId: dto.bomId,
        quantity: dto.quantity,
        warehouseId: dto.warehouseId,
        scheduledStart: dto.scheduledStart,
        scheduledEnd: dto.scheduledEnd,
        notes: dto.notes,
        createdById: actorId,
      },
    });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'CREATE',
      entityType: 'WorkOrder',
      entityId: workOrder.id,
    });
    return workOrder;
  }

  async release(tenantId: string, actorId: string, id: string) {
    const workOrder = await this.findOne(tenantId, id);
    if (workOrder.status !== 'DRAFT') {
      throw new BadRequestException('Only draft work orders can be released.');
    }
    const updated = await this.prisma.workOrder.update({
      where: { id },
      data: { status: 'RELEASED' },
    });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'POST',
      entityType: 'WorkOrder',
      entityId: id,
    });
    return updated;
  }

  async start(tenantId: string, actorId: string, id: string) {
    const workOrder = await this.prisma.workOrder.findFirst({
      where: { id, tenantId },
      include: { bom: { include: { components: true } } },
    });
    if (!workOrder) throw new NotFoundException('Work order not found.');
    if (workOrder.status !== 'RELEASED') {
      throw new BadRequestException('Only released work orders can be started.');
    }
    if (workOrder.bom && !workOrder.warehouseId) {
      throw new BadRequestException('A warehouse is required to start production.');
    }

    const updated = await this.prisma.transaction(async (tx) => {
      const started = await tx.workOrder.update({
        where: { id },
        data: { status: 'IN_PROGRESS' },
      });
      if (workOrder.bom && workOrder.warehouseId) {
        const orderQty = Number(workOrder.quantity);
        for (const component of workOrder.bom.components) {
          const scrapMultiplier = 1 + Number(component.scrapPercent) / 100;
          const quantity = -round3(Number(component.quantity) * orderQty * scrapMultiplier);
          await applyStockMovement(tx, {
            tenantId,
            productId: component.componentProductId,
            warehouseId: workOrder.warehouseId,
            type: 'PRODUCTION_OUT',
            quantity,
            referenceType: 'WorkOrder',
            referenceId: workOrder.id,
            reference: workOrder.number,
            createdById: actorId,
          });
        }
      }
      return started;
    });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'POST',
      entityType: 'WorkOrder',
      entityId: id,
    });
    return updated;
  }

  async complete(tenantId: string, actorId: string, id: string, dto: CompleteWorkOrderDto) {
    const workOrder = await this.findOne(tenantId, id);
    if (workOrder.status !== 'IN_PROGRESS') {
      throw new BadRequestException('Only in-progress work orders can be completed.');
    }
    const orderedQty = Number(workOrder.quantity);
    const producedQty = dto.producedQty ?? orderedQty;
    if (producedQty < 0 || producedQty > orderedQty) {
      throw new BadRequestException('Produced quantity cannot exceed the ordered quantity.');
    }

    const updated = await this.prisma.transaction(async (tx) => {
      const completed = await tx.workOrder.update({
        where: { id },
        data: { status: 'COMPLETED', producedQty: round3(producedQty), completedAt: new Date() },
      });
      if (workOrder.warehouseId && producedQty > 0) {
        await applyStockMovement(tx, {
          tenantId,
          productId: workOrder.productId,
          warehouseId: workOrder.warehouseId,
          type: 'PRODUCTION_IN',
          quantity: round3(producedQty),
          referenceType: 'WorkOrder',
          referenceId: workOrder.id,
          reference: workOrder.number,
          createdById: actorId,
        });
      }
      return completed;
    });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'POST',
      entityType: 'WorkOrder',
      entityId: id,
    });
    return updated;
  }

  async cancel(tenantId: string, actorId: string, id: string) {
    const workOrder = await this.findOne(tenantId, id);
    if (workOrder.status === 'COMPLETED') {
      throw new BadRequestException('Completed work orders cannot be cancelled.');
    }
    const updated = await this.prisma.workOrder.update({
      where: { id },
      data: { status: 'CANCELLED' },
    });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'POST',
      entityType: 'WorkOrder',
      entityId: id,
    });
    return updated;
  }
}
