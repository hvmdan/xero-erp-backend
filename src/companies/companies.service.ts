import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { AuditService } from '@/audit-logs/audit.service';
import { buildPaginatedResult } from '@/common/dto/pagination.dto';
import { CompanyQueryDto, CreateCompanyDto, UpdateCompanyDto } from './dto/companies.dto';

@Injectable()
export class CompaniesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async findAll(tenantId: string, query: CompanyQueryDto) {
    const where: Prisma.CompanyWhereInput = { tenantId };
    if (query.isActive) where.isActive = query.isActive === 'true';
    if (query.search) where.name = { contains: query.search, mode: 'insensitive' };
    const [items, total] = await Promise.all([
      this.prisma.company.findMany({
        where,
        orderBy: [{ isDefault: 'desc' }, { name: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.company.count({ where }),
    ]);
    return buildPaginatedResult(items, total, query.page, query.limit);
  }

  async findOne(tenantId: string, id: string) {
    const company = await this.prisma.company.findFirst({ where: { id, tenantId } });
    if (!company) throw new NotFoundException('Company not found.');
    return company;
  }

  async create(tenantId: string, actorId: string, dto: CreateCompanyDto) {
    const existing = await this.prisma.company.count({ where: { tenantId } });
    // The first company is always the default; otherwise honour the flag.
    const isDefault = existing === 0 ? true : Boolean(dto.isDefault);
    if (isDefault) await this.clearDefault(tenantId);

    const company = await this.prisma.company.create({
      data: {
        tenantId,
        name: dto.name,
        legalName: dto.legalName,
        taxId: dto.taxId,
        email: dto.email,
        phone: dto.phone,
        website: dto.website,
        currency: dto.currency ?? 'USD',
        address: dto.address as Prisma.InputJsonValue | undefined,
        isDefault,
        isActive: dto.isActive ?? true,
      },
    });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'CREATE',
      entityType: 'Company',
      entityId: company.id,
    });
    return company;
  }

  async update(tenantId: string, actorId: string, id: string, dto: UpdateCompanyDto) {
    await this.findOne(tenantId, id);
    if (dto.isDefault) await this.clearDefault(tenantId, id);
    const company = await this.prisma.company.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.legalName !== undefined ? { legalName: dto.legalName } : {}),
        ...(dto.taxId !== undefined ? { taxId: dto.taxId } : {}),
        ...(dto.email !== undefined ? { email: dto.email } : {}),
        ...(dto.phone !== undefined ? { phone: dto.phone } : {}),
        ...(dto.website !== undefined ? { website: dto.website } : {}),
        ...(dto.currency !== undefined ? { currency: dto.currency } : {}),
        ...(dto.address !== undefined ? { address: dto.address as Prisma.InputJsonValue } : {}),
        ...(dto.isDefault !== undefined ? { isDefault: dto.isDefault } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'UPDATE',
      entityType: 'Company',
      entityId: id,
      changes: dto as unknown as Record<string, unknown>,
    });
    return company;
  }

  async setDefault(tenantId: string, actorId: string, id: string) {
    await this.findOne(tenantId, id);
    await this.clearDefault(tenantId, id);
    const company = await this.prisma.company.update({ where: { id }, data: { isDefault: true } });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'UPDATE',
      entityType: 'Company',
      entityId: id,
      changes: { isDefault: true },
    });
    return company;
  }

  async remove(tenantId: string, actorId: string, id: string) {
    const company = await this.findOne(tenantId, id);
    if (company.isDefault && (await this.prisma.company.count({ where: { tenantId } })) > 1) {
      throw new BadRequestException('Promote another company to default before deleting this one.');
    }
    await this.prisma.company.delete({ where: { id } });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'DELETE',
      entityType: 'Company',
      entityId: id,
    });
    return { deleted: true, id };
  }

  private async clearDefault(tenantId: string, exceptId?: string): Promise<void> {
    await this.prisma.company.updateMany({
      where: { tenantId, isDefault: true, ...(exceptId ? { id: { not: exceptId } } : {}) },
      data: { isDefault: false },
    });
  }
}
