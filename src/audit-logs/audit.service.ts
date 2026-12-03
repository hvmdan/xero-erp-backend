import { Injectable, Logger } from '@nestjs/common';
import { AuditAction, Prisma } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { EventBusService } from '@/common/events/event-bus.service';
import { buildPaginatedResult } from '@/common/dto/pagination.dto';
import { AuditLogQueryDto } from './dto/audit-logs.dto';

export interface AuditEntryInput {
  tenantId: string;
  actorId?: string;
  actorType?: string;
  action: AuditAction;
  entityType: string;
  entityId?: string;
  changes?: Record<string, unknown>;
  ip?: string;
  userAgent?: string;
}

/** Past-tense verbs used for the emitted `<resource>.<verb>` event names. */
const EVENT_VERB: Partial<Record<AuditAction, string>> = {
  CREATE: 'created',
  UPDATE: 'updated',
  DELETE: 'deleted',
};

/** Converts a PascalCase entity name (e.g. SalesOrder) to kebab-case (sales-order). */
function toResourceName(entityType: string): string {
  return entityType.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventBusService,
  ) {}

  /**
   * Audit failures are logged but must not break the business operation.
   * They are never silently discarded. A `<resource>.<verb>` domain event is
   * emitted for every recorded action so webhooks and automations can react.
   */
  async record(entry: AuditEntryInput): Promise<void> {
    try {
      await this.prisma.auditLog.create({
        data: {
          tenantId: entry.tenantId,
          actorId: entry.actorId,
          actorType: entry.actorType ?? 'USER',
          action: entry.action,
          entityType: entry.entityType,
          entityId: entry.entityId,
          changes: entry.changes as Prisma.InputJsonValue,
          ip: entry.ip,
          userAgent: entry.userAgent?.slice(0, 500),
        },
      });
    } catch (error) {
      this.logger.error(
        `Failed to write audit log for ${entry.entityType}/${entry.entityId ?? '-'}: ${(error as Error).message}`,
      );
    }

    this.events.emit({
      type: `${toResourceName(entry.entityType)}.${EVENT_VERB[entry.action] ?? entry.action.toLowerCase()}`,
      tenantId: entry.tenantId,
      entityType: entry.entityType,
      entityId: entry.entityId ?? '',
      actorId: entry.actorId,
      payload: entry.changes,
    });
  }

  async findAll(tenantId: string, query: AuditLogQueryDto) {
    const where: Prisma.AuditLogWhereInput = {
      tenantId,
      ...(query.action ? { action: query.action } : {}),
      ...(query.entityType ? { entityType: query.entityType } : {}),
      ...(query.actorId ? { actorId: query.actorId } : {}),
    };
    const sortBy = ['createdAt', 'action', 'entityType'].includes(query.sortBy ?? '')
      ? query.sortBy!
      : 'createdAt';
    const [total, items] = await Promise.all([
      this.prisma.auditLog.count({ where }),
      this.prisma.auditLog.findMany({
        where,
        orderBy: { [sortBy]: query.sortOrder },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        include: { actor: { select: { id: true, firstName: true, lastName: true, email: true } } },
      }),
    ]);
    return buildPaginatedResult(items, total, query.page, query.limit);
  }
}
