import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { AuditService } from '@/audit-logs/audit.service';
import { isCanonicalPermissionName } from '@/auth/auth.constants';
import { CreateRoleDto, UpdateRoleDto } from './dto/roles.dto';

const ROLE_INCLUDE = {
  permissions: { select: { id: true, name: true, resource: true, action: true } },
  _count: { select: { users: true } },
} satisfies Prisma.RoleInclude;

@Injectable()
export class RolesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async findAll(tenantId: string) {
    return this.prisma.role.findMany({
      where: { tenantId },
      include: ROLE_INCLUDE,
      orderBy: { name: 'asc' },
    });
  }

  async listPermissions() {
    return this.prisma.permission.findMany({
      orderBy: [{ resource: 'asc' }, { action: 'asc' }],
    });
  }

  async findOne(tenantId: string, id: string) {
    const role = await this.prisma.role.findFirst({ where: { id, tenantId }, include: ROLE_INCLUDE });
    if (!role) throw new NotFoundException('Role not found.');
    return role;
  }

  private async resolvePermissionIds(names: string[]): Promise<{ id: string }[]> {
    if (!names.length) return [];
    const invalid = names.filter((name) => !isCanonicalPermissionName(name));
    if (invalid.length) {
      throw new BadRequestException(`Unknown permissions: ${invalid.join(', ')}`);
    }
    const records = await this.prisma.permission.findMany({
      where: { name: { in: names } },
      select: { id: true },
    });
    if (records.length !== names.length) {
      throw new BadRequestException('One or more permissions are unknown.');
    }
    return records.map((record) => ({ id: record.id }));
  }

  async create(tenantId: string, actorId: string, dto: CreateRoleDto) {
    const permissions = await this.resolvePermissionIds(dto.permissions ?? []);
    const role = await this.prisma.role.create({
      data: {
        tenantId,
        name: dto.name,
        description: dto.description,
        permissions: { connect: permissions },
      },
      include: ROLE_INCLUDE,
    });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'CREATE',
      entityType: 'Role',
      entityId: role.id,
    });
    return role;
  }

  async update(tenantId: string, actorId: string, id: string, dto: UpdateRoleDto) {
    const role = await this.findOne(tenantId, id);
    if (role.isSystem && dto.name) {
      throw new BadRequestException('System role names cannot be changed.');
    }
    const permissions = dto.permissions
      ? await this.resolvePermissionIds(dto.permissions)
      : undefined;
    const updated = await this.prisma.role.update({
      where: { id },
      data: {
        ...(role.isSystem ? {} : { name: dto.name }),
        ...(dto.description !== undefined ? { description: dto.description } : {}),
        ...(permissions ? { permissions: { set: permissions } } : {}),
      },
      include: ROLE_INCLUDE,
    });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'UPDATE',
      entityType: 'Role',
      entityId: id,
      changes: dto as unknown as Record<string, unknown>,
    });
    return updated;
  }

  async remove(tenantId: string, actorId: string, id: string) {
    const role = await this.findOne(tenantId, id);
    if (role.isSystem) throw new BadRequestException('System roles cannot be deleted.');
    await this.prisma.role.delete({ where: { id } });
    await this.audit.record({ tenantId, actorId, action: 'DELETE', entityType: 'Role', entityId: id });
    return { deleted: true, id };
  }
}
