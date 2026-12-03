import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { NotificationLevel, Prisma } from '@prisma/client';
import { MessageEvent } from '@nestjs/common';
import { Observable, Subject, interval, merge } from 'rxjs';
import { map } from 'rxjs/operators';
import { PrismaService } from '@/prisma/prisma.service';
import { EventBusService, DomainEvent } from '@/common/events/event-bus.service';
import { buildPaginatedResult } from '@/common/dto/pagination.dto';
import { NotificationQueryDto } from './dto/notifications.dto';

export interface NotificationInput {
  tenantId: string;
  userId?: string | null;
  level?: NotificationLevel;
  type: string;
  title: string;
  body?: string;
  entityType?: string;
  entityId?: string;
  link?: string;
  meta?: Record<string, unknown>;
}

/** Curated map of domain events surfaced to the in-app notification centre. */
const EVENT_CATALOGUE: Record<
  string,
  { level: NotificationLevel; title: (e: DomainEvent) => string }
> = {
  'invoice.posted': { level: 'SUCCESS', title: () => 'Sales invoice posted' },
  'invoice.paid': { level: 'SUCCESS', title: () => 'Invoice payment received' },
  'invoice.overdue': { level: 'WARNING', title: () => 'Invoice is overdue' },
  'purchase-order.created': { level: 'INFO', title: () => 'Purchase order created' },
  'purchase-order.received': { level: 'SUCCESS', title: () => 'Goods received' },
  'stock.low': { level: 'WARNING', title: () => 'Stock is running low' },
  'stock.out': { level: 'ERROR', title: () => 'Item is out of stock' },
  'payroll.approved': { level: 'SUCCESS', title: () => 'Payroll run approved' },
  'leave.requested': { level: 'INFO', title: () => 'New leave request submitted' },
  'leave.approved': { level: 'SUCCESS', title: () => 'Leave request approved' },
  'work-order.completed': { level: 'SUCCESS', title: () => 'Work order completed' },
  'user.invited': { level: 'INFO', title: () => 'A teammate was invited' },
};

@Injectable()
export class NotificationsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificationsService.name);
  private readonly personal = new Map<string, Subject<MessageEvent>>();
  private readonly broadcast = new Map<string, Subject<MessageEvent>>();
  private unsubscribe: (() => void) | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventBusService,
  ) {}

  onModuleInit(): void {
    this.unsubscribe = this.events.onAny((event) => {
      const rule = EVENT_CATALOGUE[event.type];
      if (!rule) return;
      void this.create({
        tenantId: event.tenantId,
        userId: event.actorId ?? null,
        level: rule.level,
        type: event.type,
        title: rule.title(event),
        entityType: event.entityType,
        entityId: event.entityId,
        meta: (event.payload as Record<string, unknown>) ?? undefined,
      });
    });
  }

  onModuleDestroy(): void {
    this.unsubscribe?.();
    this.personal.forEach((subject) => subject.complete());
    this.broadcast.forEach((subject) => subject.complete());
  }

  /** Persists a notification and streams it to connected subscribers. */
  async create(input: NotificationInput) {
    const notification = await this.prisma.notification.create({
      data: {
        tenantId: input.tenantId,
        userId: input.userId ?? null,
        level: input.level ?? 'INFO',
        type: input.type,
        title: input.title,
        body: input.body,
        entityType: input.entityType,
        entityId: input.entityId,
        link: input.link,
        meta: input.meta as Prisma.InputJsonValue,
      },
    });

    const message: MessageEvent = { id: notification.id, data: { type: 'notification', notification } };
    if (notification.userId) {
      this.personal.get(`${notification.tenantId}:${notification.userId}`)?.next(message);
    } else {
      this.broadcast.get(notification.tenantId)?.next(message);
    }
    return notification;
  }

  /** Server-sent events stream for the current user (plus tenant-wide broadcasts). */
  stream(tenantId: string, userId: string): Observable<MessageEvent> {
    const personalKey = `${tenantId}:${userId}`;
    let personal = this.personal.get(personalKey);
    if (!personal) {
      personal = new Subject<MessageEvent>();
      this.personal.set(personalKey, personal);
    }
    let broadcast = this.broadcast.get(tenantId);
    if (!broadcast) {
      broadcast = new Subject<MessageEvent>();
      this.broadcast.set(tenantId, broadcast);
    }
    const heartbeat = interval(25000).pipe(map(() => ({ data: { type: 'ping' } }) as MessageEvent));
    return merge(personal.asObservable(), broadcast.asObservable(), heartbeat);
  }

  async findAll(tenantId: string, userId: string, query: NotificationQueryDto) {
    const where: Prisma.NotificationWhereInput = {
      tenantId,
      OR: [{ userId }, { userId: null }],
      ...(query.unreadOnly ? { readAt: null } : {}),
      ...(query.level ? { level: query.level } : {}),
      ...(query.type ? { type: query.type } : {}),
    };
    const [total, items] = await Promise.all([
      this.prisma.notification.count({ where }),
      this.prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
    ]);
    return buildPaginatedResult(items, total, query.page, query.limit);
  }

  async unreadCount(tenantId: string, userId: string) {
    const count = await this.prisma.notification.count({
      where: { tenantId, OR: [{ userId }, { userId: null }], readAt: null },
    });
    return { unread: count };
  }

  async markRead(tenantId: string, userId: string, id: string) {
    await this.prisma.notification.updateMany({
      where: { id, tenantId, OR: [{ userId }, { userId: null }], readAt: null },
      data: { readAt: new Date() },
    });
    return { read: true };
  }

  async markAllRead(tenantId: string, userId: string) {
    const result = await this.prisma.notification.updateMany({
      where: { tenantId, OR: [{ userId }, { userId: null }], readAt: null },
      data: { readAt: new Date() },
    });
    return { updated: result.count };
  }

  async remove(tenantId: string, userId: string, id: string) {
    const result = await this.prisma.notification.deleteMany({
      where: { id, tenantId, OR: [{ userId }, { userId: null }] },
    });
    return { deleted: result.count };
  }
}
