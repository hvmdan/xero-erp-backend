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
import {
  CategoryQueryDto,
  CreateCategoryDto,
  CreateProductDto,
  CreateUnitDto,
  ProductQueryDto,
  UnitQueryDto,
  UpdateCategoryDto,
  UpdateProductDto,
  UpdateUnitDto,
} from './dto/catalog.dto';

const CATEGORY_SORT_FIELDS = ['name', 'createdAt'];
const UNIT_SORT_FIELDS = ['name', 'code', 'createdAt'];
const PRODUCT_SORT_FIELDS = ['name', 'sku', 'status', 'salePrice', 'createdAt'];

const PRODUCT_INCLUDE = {
  category: { select: { id: true, name: true } },
  uom: { select: { id: true, name: true, code: true } },
} satisfies Prisma.ProductInclude;

@Injectable()
export class CatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ------------------------------------------------------------------ Categories

  async findAllCategories(tenantId: string, query: CategoryQueryDto) {
    const where: Prisma.ProductCategoryWhereInput = { tenantId };
    if (query.parentId) where.parentId = query.parentId;
    if (query.search) where.name = { contains: query.search, mode: 'insensitive' };
    const sortBy = CATEGORY_SORT_FIELDS.includes(query.sortBy ?? '') ? query.sortBy! : 'name';
    const [items, total] = await Promise.all([
      this.prisma.productCategory.findMany({
        where,
        include: { _count: { select: { children: true, products: true } } },
        orderBy: { [sortBy]: query.sortOrder },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.productCategory.count({ where }),
    ]);
    return buildPaginatedResult(items, total, query.page, query.limit);
  }

  async findCategory(tenantId: string, id: string) {
    const category = await this.prisma.productCategory.findFirst({ where: { id, tenantId } });
    if (!category) throw new NotFoundException('Category not found.');
    return category;
  }

  async createCategory(tenantId: string, actorId: string, dto: CreateCategoryDto) {
    if (dto.parentId) {
      const parent = await this.prisma.productCategory.findFirst({
        where: { id: dto.parentId, tenantId },
      });
      if (!parent) throw new BadRequestException('Parent category is invalid.');
    }
    const duplicate = await this.prisma.productCategory.findFirst({
      where: { tenantId, name: dto.name },
    });
    if (duplicate) throw new ConflictException('A category with this name already exists.');
    const category = await this.prisma.productCategory.create({ data: { tenantId, ...dto } });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'CREATE',
      entityType: 'ProductCategory',
      entityId: category.id,
      changes: dto as unknown as Record<string, unknown>,
    });
    return category;
  }

  async updateCategory(tenantId: string, actorId: string, id: string, dto: UpdateCategoryDto) {
    await this.findCategory(tenantId, id);
    if (dto.parentId === id) throw new BadRequestException('A category cannot be its own parent.');
    if (dto.name) {
      const duplicate = await this.prisma.productCategory.findFirst({
        where: { tenantId, name: dto.name, NOT: { id } },
      });
      if (duplicate) throw new ConflictException('A category with this name already exists.');
    }
    const category = await this.prisma.productCategory.update({ where: { id }, data: dto });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'UPDATE',
      entityType: 'ProductCategory',
      entityId: id,
      changes: dto as unknown as Record<string, unknown>,
    });
    return category;
  }

  async removeCategory(tenantId: string, actorId: string, id: string) {
    await this.findCategory(tenantId, id);
    const childCount = await this.prisma.productCategory.count({ where: { tenantId, parentId: id } });
    if (childCount) throw new BadRequestException('Reassign child categories before deleting.');
    const productCount = await this.prisma.product.count({ where: { tenantId, categoryId: id } });
    if (productCount) throw new BadRequestException('Reassign products before deleting.');
    await this.prisma.productCategory.delete({ where: { id } });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'DELETE',
      entityType: 'ProductCategory',
      entityId: id,
    });
    return { deleted: true, id };
  }

  // ------------------------------------------------------------------ Units of measure

  async findAllUnits(tenantId: string, query: UnitQueryDto) {
    const where: Prisma.UnitOfMeasureWhereInput = { tenantId };
    if (query.search) {
      where.OR = [
        { name: { contains: query.search, mode: 'insensitive' } },
        { code: { contains: query.search, mode: 'insensitive' } },
      ];
    }
    const sortBy = UNIT_SORT_FIELDS.includes(query.sortBy ?? '') ? query.sortBy! : 'name';
    const [items, total] = await Promise.all([
      this.prisma.unitOfMeasure.findMany({
        where,
        include: { _count: { select: { products: true } } },
        orderBy: { [sortBy]: query.sortOrder },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.unitOfMeasure.count({ where }),
    ]);
    return buildPaginatedResult(items, total, query.page, query.limit);
  }

  async findUnit(tenantId: string, id: string) {
    const unit = await this.prisma.unitOfMeasure.findFirst({ where: { id, tenantId } });
    if (!unit) throw new NotFoundException('Unit of measure not found.');
    return unit;
  }

  async createUnit(tenantId: string, actorId: string, dto: CreateUnitDto) {
    const duplicate = await this.prisma.unitOfMeasure.findFirst({
      where: { tenantId, code: dto.code },
    });
    if (duplicate) throw new ConflictException('A unit with this code already exists.');
    const unit = await this.prisma.unitOfMeasure.create({ data: { tenantId, ...dto } });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'CREATE',
      entityType: 'UnitOfMeasure',
      entityId: unit.id,
      changes: dto as unknown as Record<string, unknown>,
    });
    return unit;
  }

  async updateUnit(tenantId: string, actorId: string, id: string, dto: UpdateUnitDto) {
    await this.findUnit(tenantId, id);
    if (dto.code) {
      const duplicate = await this.prisma.unitOfMeasure.findFirst({
        where: { tenantId, code: dto.code, NOT: { id } },
      });
      if (duplicate) throw new ConflictException('A unit with this code already exists.');
    }
    const unit = await this.prisma.unitOfMeasure.update({ where: { id }, data: dto });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'UPDATE',
      entityType: 'UnitOfMeasure',
      entityId: id,
      changes: dto as unknown as Record<string, unknown>,
    });
    return unit;
  }

  async removeUnit(tenantId: string, actorId: string, id: string) {
    await this.findUnit(tenantId, id);
    const productCount = await this.prisma.product.count({ where: { tenantId, uomId: id } });
    if (productCount) throw new BadRequestException('Unit is in use by products and cannot be deleted.');
    await this.prisma.unitOfMeasure.delete({ where: { id } });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'DELETE',
      entityType: 'UnitOfMeasure',
      entityId: id,
    });
    return { deleted: true, id };
  }

  // ------------------------------------------------------------------ Products

  async findAllProducts(tenantId: string, query: ProductQueryDto) {
    const where: Prisma.ProductWhereInput = { tenantId };
    if (query.categoryId) where.categoryId = query.categoryId;
    if (query.status) where.status = query.status;
    if (query.type) where.type = query.type;
    if (query.search) {
      where.OR = [
        { sku: { contains: query.search, mode: 'insensitive' } },
        { name: { contains: query.search, mode: 'insensitive' } },
      ];
    }
    const sortBy = PRODUCT_SORT_FIELDS.includes(query.sortBy ?? '') ? query.sortBy! : 'createdAt';
    const [items, total] = await Promise.all([
      this.prisma.product.findMany({
        where,
        include: PRODUCT_INCLUDE,
        orderBy: { [sortBy]: query.sortOrder },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.product.count({ where }),
    ]);
    return buildPaginatedResult(items, total, query.page, query.limit);
  }

  async findProduct(tenantId: string, id: string) {
    const product = await this.prisma.product.findFirst({
      where: { id, tenantId },
      include: PRODUCT_INCLUDE,
    });
    if (!product) throw new NotFoundException('Product not found.');
    return product;
  }

  async createProduct(tenantId: string, actorId: string, dto: CreateProductDto) {
    const duplicate = await this.prisma.product.findFirst({ where: { tenantId, sku: dto.sku } });
    if (duplicate) throw new ConflictException('A product with this SKU already exists.');
    if (dto.categoryId) {
      const category = await this.prisma.productCategory.findFirst({
        where: { id: dto.categoryId, tenantId },
      });
      if (!category) throw new BadRequestException('Category is invalid.');
    }
    if (dto.uomId) {
      const unit = await this.prisma.unitOfMeasure.findFirst({ where: { id: dto.uomId, tenantId } });
      if (!unit) throw new BadRequestException('Unit of measure is invalid.');
    }
    const product = await this.prisma.product.create({
      data: { tenantId, ...dto },
      include: PRODUCT_INCLUDE,
    });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'CREATE',
      entityType: 'Product',
      entityId: product.id,
      changes: dto as unknown as Record<string, unknown>,
    });
    return product;
  }

  async updateProduct(tenantId: string, actorId: string, id: string, dto: UpdateProductDto) {
    await this.findProduct(tenantId, id);
    if (dto.sku) {
      const duplicate = await this.prisma.product.findFirst({
        where: { tenantId, sku: dto.sku, NOT: { id } },
      });
      if (duplicate) throw new ConflictException('A product with this SKU already exists.');
    }
    if (dto.categoryId) {
      const category = await this.prisma.productCategory.findFirst({
        where: { id: dto.categoryId, tenantId },
      });
      if (!category) throw new BadRequestException('Category is invalid.');
    }
    if (dto.uomId) {
      const unit = await this.prisma.unitOfMeasure.findFirst({ where: { id: dto.uomId, tenantId } });
      if (!unit) throw new BadRequestException('Unit of measure is invalid.');
    }
    const product = await this.prisma.product.update({
      where: { id },
      data: dto,
      include: PRODUCT_INCLUDE,
    });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'UPDATE',
      entityType: 'Product',
      entityId: id,
      changes: dto as unknown as Record<string, unknown>,
    });
    return product;
  }

  async removeProduct(tenantId: string, actorId: string, id: string) {
    await this.findProduct(tenantId, id);
    await this.prisma.product.delete({ where: { id } });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'DELETE',
      entityType: 'Product',
      entityId: id,
    });
    return { deleted: true, id };
  }
}
