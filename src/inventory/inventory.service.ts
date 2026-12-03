import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { AuditService } from '@/audit-logs/audit.service';
import { buildPaginatedResult } from '@/common/dto/pagination.dto';
import { applyStockMovement } from './stock.util';
import {
  AdjustmentQueryDto,
  CreateAdjustmentDto,
  CreateWarehouseDto,
  MovementQueryDto,
  StockQueryDto,
  UpdateWarehouseDto,
  WarehouseQueryDto,
} from './dto/inventory.dto';

const WAREHOUSE_SORT_FIELDS = ['name', 'code', 'createdAt'];
const MOVEMENT_SORT_FIELDS = ['createdAt', 'occurredAt', 'quantity'];
const ADJUSTMENT_SORT_FIELDS = ['createdAt', 'quantity'];

const STOCK_INCLUDE = {
  product: { select: { id: true, sku: true, name: true, reorderLevel: true } },
  warehouse: { select: { id: true, code: true, name: true } },
} satisfies Prisma.StockItemInclude;

const MOVEMENT_INCLUDE = {
  product: { select: { id: true, sku: true, name: true } },
  warehouse: { select: { id: true, code: true, name: true } },
} satisfies Prisma.StockMovementInclude;

const ADJUSTMENT_INCLUDE = {
  product: { select: { id: true, sku: true, name: true } },
  warehouse: { select: { id: true, code: true, name: true } },
} satisfies Prisma.InventoryAdjustmentInclude;

@Injectable()
export class InventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ------------------------------------------------------------------ Warehouses

  async findAllWarehouses(tenantId: string, query: WarehouseQueryDto) {
    const where: Prisma.WarehouseWhereInput = { tenantId };
    if (query.isActive !== undefined) where.isActive = query.isActive;
    if (query.search) {
      where.OR = [
        { name: { contains: query.search, mode: 'insensitive' } },
        { code: { contains: query.search, mode: 'insensitive' } },
      ];
    }
    const sortBy = WAREHOUSE_SORT_FIELDS.includes(query.sortBy ?? '') ? query.sortBy! : 'createdAt';
    const [items, total] = await Promise.all([
      this.prisma.warehouse.findMany({
        where,
        orderBy: { [sortBy]: query.sortOrder },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.warehouse.count({ where }),
    ]);
    return buildPaginatedResult(items, total, query.page, query.limit);
  }

  async findWarehouse(tenantId: string, id: string) {
    const warehouse = await this.prisma.warehouse.findFirst({ where: { id, tenantId } });
    if (!warehouse) throw new NotFoundException('Warehouse not found.');
    return warehouse;
  }

  async createWarehouse(tenantId: string, actorId: string, dto: CreateWarehouseDto) {
    const duplicate = await this.prisma.warehouse.findFirst({
      where: { tenantId, code: dto.code },
    });
    if (duplicate) throw new ConflictException('A warehouse with this code already exists.');
    const warehouse = await this.prisma.warehouse.create({
      data: { tenantId, ...dto, address: dto.address as Prisma.InputJsonValue | undefined },
    });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'CREATE',
      entityType: 'Warehouse',
      entityId: warehouse.id,
      changes: dto as unknown as Record<string, unknown>,
    });
    return warehouse;
  }

  async updateWarehouse(tenantId: string, actorId: string, id: string, dto: UpdateWarehouseDto) {
    await this.findWarehouse(tenantId, id);
    if (dto.code) {
      const duplicate = await this.prisma.warehouse.findFirst({
        where: { tenantId, code: dto.code, NOT: { id } },
      });
      if (duplicate) throw new ConflictException('A warehouse with this code already exists.');
    }
    const warehouse = await this.prisma.warehouse.update({
      where: { id },
      data: { ...dto, address: dto.address as Prisma.InputJsonValue | undefined },
    });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'UPDATE',
      entityType: 'Warehouse',
      entityId: id,
      changes: dto as unknown as Record<string, unknown>,
    });
    return warehouse;
  }

  async removeWarehouse(tenantId: string, actorId: string, id: string) {
    await this.findWarehouse(tenantId, id);
    await this.prisma.warehouse.delete({ where: { id } });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'DELETE',
      entityType: 'Warehouse',
      entityId: id,
    });
    return { deleted: true, id };
  }

  // ------------------------------------------------------------------ Stock

  async findAllStock(tenantId: string, query: StockQueryDto) {
    const where: Prisma.StockItemWhereInput = { tenantId };
    if (query.warehouseId) where.warehouseId = query.warehouseId;
    if (query.productId) where.productId = query.productId;

    if (query.lowStock) {
      const all = await this.prisma.stockItem.findMany({
        where,
        include: STOCK_INCLUDE,
        orderBy: { updatedAt: 'desc' },
      });
      const low = all.filter((item) => Number(item.quantity) <= item.product.reorderLevel);
      const start = (query.page - 1) * query.limit;
      return buildPaginatedResult(
        low.slice(start, start + query.limit),
        low.length,
        query.page,
        query.limit,
      );
    }

    const [items, total] = await Promise.all([
      this.prisma.stockItem.findMany({
        where,
        include: STOCK_INCLUDE,
        orderBy: { updatedAt: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.stockItem.count({ where }),
    ]);
    return buildPaginatedResult(items, total, query.page, query.limit);
  }

  async findStockMovements(tenantId: string, query: MovementQueryDto) {
    const where: Prisma.StockMovementWhereInput = { tenantId };
    if (query.productId) where.productId = query.productId;
    if (query.warehouseId) where.warehouseId = query.warehouseId;
    if (query.type) where.type = query.type;
    if (query.from || query.to) {
      where.occurredAt = {
        ...(query.from ? { gte: query.from } : {}),
        ...(query.to ? { lte: query.to } : {}),
      };
    }
    const sortBy = MOVEMENT_SORT_FIELDS.includes(query.sortBy ?? '') ? query.sortBy! : 'createdAt';
    const [items, total] = await Promise.all([
      this.prisma.stockMovement.findMany({
        where,
        include: MOVEMENT_INCLUDE,
        orderBy: { [sortBy]: query.sortOrder },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.stockMovement.count({ where }),
    ]);
    return buildPaginatedResult(items, total, query.page, query.limit);
  }

  async getStockSummary(tenantId: string) {
    const grouped = await this.prisma.stockItem.groupBy({
      by: ['productId'],
      where: { tenantId },
      _sum: { quantity: true },
    });
    if (!grouped.length) return [];
    const products = await this.prisma.product.findMany({
      where: { tenantId, id: { in: grouped.map((row) => row.productId) } },
      select: { id: true, sku: true, name: true },
    });
    const productsById = new Map(products.map((product) => [product.id, product]));
    return grouped.map((row) => {
      const product = productsById.get(row.productId);
      return {
        productId: row.productId,
        sku: product?.sku ?? null,
        name: product?.name ?? null,
        totalQuantity: Number(row._sum.quantity ?? 0),
      };
    });
  }

  // ------------------------------------------------------------------ Adjustments

  async createAdjustment(tenantId: string, actorId: string, dto: CreateAdjustmentDto) {
    if (!dto.quantity) throw new BadRequestException('Quantity must be a non-zero value.');
    const product = await this.prisma.product.findFirst({
      where: { id: dto.productId, tenantId },
    });
    if (!product) throw new BadRequestException('Product is invalid.');
    const warehouse = await this.prisma.warehouse.findFirst({
      where: { id: dto.warehouseId, tenantId },
    });
    if (!warehouse) throw new BadRequestException('Warehouse is invalid.');

    const adjustment = await this.prisma.transaction(async (tx) => {
      const created = await tx.inventoryAdjustment.create({
        data: {
          tenantId,
          productId: dto.productId,
          warehouseId: dto.warehouseId,
          quantity: dto.quantity,
          reason: dto.reason,
          note: dto.note,
          createdById: actorId,
        },
      });
      await applyStockMovement(tx, {
        tenantId,
        productId: dto.productId,
        warehouseId: dto.warehouseId,
        type: 'ADJUSTMENT',
        quantity: dto.quantity,
        referenceType: 'InventoryAdjustment',
        referenceId: created.id,
        note: dto.reason,
        createdById: actorId,
      });
      return created;
    });

    await this.audit.record({
      tenantId,
      actorId,
      action: 'CREATE',
      entityType: 'InventoryAdjustment',
      entityId: adjustment.id,
      changes: dto as unknown as Record<string, unknown>,
    });
    return adjustment;
  }

  async findAllAdjustments(tenantId: string, query: AdjustmentQueryDto) {
    const where: Prisma.InventoryAdjustmentWhereInput = { tenantId };
    if (query.productId) where.productId = query.productId;
    if (query.warehouseId) where.warehouseId = query.warehouseId;
    const sortBy = ADJUSTMENT_SORT_FIELDS.includes(query.sortBy ?? '')
      ? query.sortBy!
      : 'createdAt';
    const [items, total] = await Promise.all([
      this.prisma.inventoryAdjustment.findMany({
        where,
        include: ADJUSTMENT_INCLUDE,
        orderBy: { [sortBy]: query.sortOrder },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.inventoryAdjustment.count({ where }),
    ]);
    return buildPaginatedResult(items, total, query.page, query.limit);
  }
}
