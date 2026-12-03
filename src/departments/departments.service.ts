import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { AuditService } from '@/audit-logs/audit.service';
import { buildPaginatedResult } from '@/common/dto/pagination.dto';
import {
  CreateDepartmentDto,
  DepartmentQueryDto,
  UpdateDepartmentDto,
} from './dto/departments.dto';

@Injectable()
export class DepartmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async findAll(tenantId: string, query: DepartmentQueryDto) {
    const where: Prisma.DepartmentWhereInput = { tenantId };
    if (query.parentId) where.parentId = query.parentId;
    if (query.search) where.name = { contains: query.search, mode: 'insensitive' };
    const [items, total] = await Promise.all([
      this.prisma.department.findMany({
        where,
        include: {
          parent: { select: { id: true, name: true } },
          _count: { select: { children: true } },
        },
        orderBy: { name: 'asc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.department.count({ where }),
    ]);
    return buildPaginatedResult(items, total, query.page, query.limit);
  }

  async findOne(tenantId: string, id: string) {
    const department = await this.prisma.department.findFirst({
      where: { id, tenantId },
      include: { parent: { select: { id: true, name: true } }, children: true },
    });
    if (!department) throw new NotFoundException('Department not found.');
    return department;
  }

  async create(tenantId: string, actorId: string, dto: CreateDepartmentDto) {
    if (dto.parentId) {
      const parent = await this.prisma.department.findFirst({
        where: { id: dto.parentId, tenantId },
      });
      if (!parent) throw new BadRequestException('Parent department is invalid.');
    }
    const department = await this.prisma.department.create({
      data: { tenantId, ...dto },
    });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'CREATE',
      entityType: 'Department',
      entityId: department.id,
    });
    return department;
  }

  async update(tenantId: string, actorId: string, id: string, dto: UpdateDepartmentDto) {
    await this.findOne(tenantId, id);
    if (dto.parentId === id) throw new BadRequestException('A department cannot be its own parent.');
    const department = await this.prisma.department.update({ where: { id }, data: dto });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'UPDATE',
      entityType: 'Department',
      entityId: id,
      changes: dto as unknown as Record<string, unknown>,
    });
    return department;
  }

  async remove(tenantId: string, actorId: string, id: string) {
    await this.findOne(tenantId, id);
    const childCount = await this.prisma.department.count({ where: { tenantId, parentId: id } });
    if (childCount) throw new BadRequestException('Reassign child departments before deleting.');
    await this.prisma.department.delete({ where: { id } });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'DELETE',
      entityType: 'Department',
      entityId: id,
    });
    return { deleted: true, id };
  }
}
