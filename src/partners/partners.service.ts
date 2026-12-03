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
  CreateCustomerDto,
  CreateSupplierDto,
  CustomerQueryDto,
  SupplierQueryDto,
  UpdateCustomerDto,
  UpdateSupplierDto,
} from './dto/partners.dto';

const CUSTOMER_SORT_FIELDS = ['name', 'code', 'status', 'createdAt'];
const SUPPLIER_SORT_FIELDS = ['name', 'code', 'status', 'createdAt'];

@Injectable()
export class PartnersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ------------------------------------------------------------------ Customers

  async findAllCustomers(tenantId: string, query: CustomerQueryDto) {
    const where: Prisma.CustomerWhereInput = { tenantId };
    if (query.status) where.status = query.status;
    if (query.type) where.type = query.type;
    if (query.search) {
      where.OR = [
        { name: { contains: query.search, mode: 'insensitive' } },
        { email: { contains: query.search, mode: 'insensitive' } },
        { code: { contains: query.search, mode: 'insensitive' } },
      ];
    }
    const sortBy = CUSTOMER_SORT_FIELDS.includes(query.sortBy ?? '') ? query.sortBy! : 'createdAt';
    const [items, total] = await Promise.all([
      this.prisma.customer.findMany({
        where,
        orderBy: { [sortBy]: query.sortOrder },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.customer.count({ where }),
    ]);
    return buildPaginatedResult(items, total, query.page, query.limit);
  }

  async findCustomer(tenantId: string, id: string) {
    const customer = await this.prisma.customer.findFirst({ where: { id, tenantId } });
    if (!customer) throw new NotFoundException('Customer not found.');
    return customer;
  }

  async createCustomer(tenantId: string, actorId: string, dto: CreateCustomerDto) {
    if (dto.code) {
      const existing = await this.prisma.customer.findFirst({
        where: { tenantId, code: dto.code },
      });
      if (existing) throw new ConflictException('A customer with this code already exists.');
    }
    const customer = await this.prisma.customer.create({
      data: { tenantId, ...dto, address: dto.address as Prisma.InputJsonValue | undefined },
    });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'CREATE',
      entityType: 'Customer',
      entityId: customer.id,
      changes: dto as unknown as Record<string, unknown>,
    });
    return customer;
  }

  async updateCustomer(tenantId: string, actorId: string, id: string, dto: UpdateCustomerDto) {
    await this.findCustomer(tenantId, id);
    if (dto.code) {
      const existing = await this.prisma.customer.findFirst({
        where: { tenantId, code: dto.code, NOT: { id } },
      });
      if (existing) throw new ConflictException('A customer with this code already exists.');
    }
    const customer = await this.prisma.customer.update({
      where: { id },
      data: { ...dto, address: dto.address as Prisma.InputJsonValue | undefined },
    });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'UPDATE',
      entityType: 'Customer',
      entityId: id,
      changes: dto as unknown as Record<string, unknown>,
    });
    return customer;
  }

  async removeCustomer(tenantId: string, actorId: string, id: string) {
    await this.findCustomer(tenantId, id);
    const orderCount = await this.prisma.salesOrder.count({ where: { tenantId, customerId: id } });
    if (orderCount) throw new BadRequestException('Customer has transactions and cannot be deleted.');
    await this.prisma.customer.delete({ where: { id } });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'DELETE',
      entityType: 'Customer',
      entityId: id,
    });
    return { deleted: true, id };
  }

  // ------------------------------------------------------------------ Suppliers

  async findAllSuppliers(tenantId: string, query: SupplierQueryDto) {
    const where: Prisma.SupplierWhereInput = { tenantId };
    if (query.status) where.status = query.status;
    if (query.type) where.type = query.type;
    if (query.search) {
      where.OR = [
        { name: { contains: query.search, mode: 'insensitive' } },
        { email: { contains: query.search, mode: 'insensitive' } },
        { code: { contains: query.search, mode: 'insensitive' } },
      ];
    }
    const sortBy = SUPPLIER_SORT_FIELDS.includes(query.sortBy ?? '') ? query.sortBy! : 'createdAt';
    const [items, total] = await Promise.all([
      this.prisma.supplier.findMany({
        where,
        orderBy: { [sortBy]: query.sortOrder },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.supplier.count({ where }),
    ]);
    return buildPaginatedResult(items, total, query.page, query.limit);
  }

  async findSupplier(tenantId: string, id: string) {
    const supplier = await this.prisma.supplier.findFirst({ where: { id, tenantId } });
    if (!supplier) throw new NotFoundException('Supplier not found.');
    return supplier;
  }

  async createSupplier(tenantId: string, actorId: string, dto: CreateSupplierDto) {
    if (dto.code) {
      const existing = await this.prisma.supplier.findFirst({
        where: { tenantId, code: dto.code },
      });
      if (existing) throw new ConflictException('A supplier with this code already exists.');
    }
    const supplier = await this.prisma.supplier.create({
      data: { tenantId, ...dto, address: dto.address as Prisma.InputJsonValue | undefined },
    });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'CREATE',
      entityType: 'Supplier',
      entityId: supplier.id,
      changes: dto as unknown as Record<string, unknown>,
    });
    return supplier;
  }

  async updateSupplier(tenantId: string, actorId: string, id: string, dto: UpdateSupplierDto) {
    await this.findSupplier(tenantId, id);
    if (dto.code) {
      const existing = await this.prisma.supplier.findFirst({
        where: { tenantId, code: dto.code, NOT: { id } },
      });
      if (existing) throw new ConflictException('A supplier with this code already exists.');
    }
    const supplier = await this.prisma.supplier.update({
      where: { id },
      data: { ...dto, address: dto.address as Prisma.InputJsonValue | undefined },
    });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'UPDATE',
      entityType: 'Supplier',
      entityId: id,
      changes: dto as unknown as Record<string, unknown>,
    });
    return supplier;
  }

  async removeSupplier(tenantId: string, actorId: string, id: string) {
    await this.findSupplier(tenantId, id);
    const orderCount = await this.prisma.purchaseOrder.count({
      where: { tenantId, supplierId: id },
    });
    if (orderCount) throw new BadRequestException('Supplier has transactions and cannot be deleted.');
    await this.prisma.supplier.delete({ where: { id } });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'DELETE',
      entityType: 'Supplier',
      entityId: id,
    });
    return { deleted: true, id };
  }
}
