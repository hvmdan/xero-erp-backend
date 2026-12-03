import {
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Job } from 'bullmq';
import { Prisma, WebhookDeliveryStatus } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { QueueService } from '@/queue/queue.service';
import { JOBS, QUEUES } from '@/queue/queue.constants';
import { EventBusService, DomainEvent } from '@/common/events/event-bus.service';
import { buildPaginatedResult } from '@/common/dto/pagination.dto';
import { decrypt, encrypt, hmacSha256, randomToken, sha256 } from '@/common/utils/crypto.util';
import {
  CreateWebhookEndpointDto,
  UpdateWebhookEndpointDto,
  WebhookDeliveryQueryDto,
  WebhookEndpointQueryDto,
} from './dto/webhooks.dto';

/** Maximum number of delivery attempts before an event is abandoned. */
const MAX_ATTEMPTS = 5;
/** Per-request network timeout for a delivery, in milliseconds. */
const DELIVERY_TIMEOUT_MS = 10_000;

interface DeliveryJobData {
  deliveryId: string;
}

@Injectable()
export class WebhooksService implements OnModuleInit {
  private readonly logger = new Logger(WebhooksService.name);
  private readonly encryptionKey: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly queue: QueueService,
    private readonly events: EventBusService,
    private readonly config: ConfigService,
  ) {
    // Derive a stable 32-byte key from the JWT access secret so signing secrets
    // are encrypted at rest without adding a dedicated env variable.
    this.encryptionKey = sha256(config.get<string>('auth.accessSecret') ?? 'xero-dev-key');
  }

  /** Subscribes to the in-process event bus and fans events out to endpoints. */
  onModuleInit(): void {
    this.events.onAny((event) => {
      void this.dispatch(event).catch((error: Error) =>
        this.logger.error(`Webhook dispatch failed for ${event.type}: ${error.message}`),
      );
    });
  }

  // ------------------------------------------------------------------ Endpoints

  async createEndpoint(tenantId: string, actorId: string | undefined, dto: CreateWebhookEndpointDto) {
    const secret = `whsec_${randomToken(24)}`;
    const endpoint = await this.prisma.webhookEndpoint.create({
      data: {
        tenantId,
        url: dto.url,
        description: dto.description,
        events: dto.events,
        isActive: dto.isActive ?? true,
        secret: encrypt(secret, this.encryptionKey),
        createdById: actorId ?? null,
      },
    });
    return { ...this.toPublic(endpoint), secret };
  }

  async findAllEndpoints(tenantId: string, query: WebhookEndpointQueryDto) {
    const where: Prisma.WebhookEndpointWhereInput = { tenantId };
    if (query.isActive) where.isActive = query.isActive === 'true';
    const [items, total] = await Promise.all([
      this.prisma.webhookEndpoint.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        include: { _count: { select: { deliveries: true } } },
      }),
      this.prisma.webhookEndpoint.count({ where }),
    ]);
    return buildPaginatedResult(
      items.map((item) => ({ ...this.toPublic(item), deliveryCount: item._count.deliveries })),
      total,
      query.page,
      query.limit,
    );
  }

  async findEndpoint(tenantId: string, id: string) {
    const endpoint = await this.prisma.webhookEndpoint.findFirst({ where: { id, tenantId } });
    if (!endpoint) throw new NotFoundException('Webhook endpoint not found.');
    return endpoint;
  }

  async updateEndpoint(tenantId: string, id: string, dto: UpdateWebhookEndpointDto) {
    await this.findEndpoint(tenantId, id);
    const endpoint = await this.prisma.webhookEndpoint.update({
      where: { id },
      data: {
        url: dto.url,
        description: dto.description,
        events: dto.events,
        isActive: dto.isActive,
      },
    });
    return this.toPublic(endpoint);
  }

  async removeEndpoint(tenantId: string, id: string) {
    await this.findEndpoint(tenantId, id);
    await this.prisma.webhookEndpoint.delete({ where: { id } });
    return { deleted: true, id };
  }

  /** Rotates the signing secret; the new value is returned once. */
  async rotateSecret(tenantId: string, id: string) {
    await this.findEndpoint(tenantId, id);
    const secret = `whsec_${randomToken(24)}`;
    await this.prisma.webhookEndpoint.update({
      where: { id },
      data: { secret: encrypt(secret, this.encryptionKey) },
    });
    return { id, secret };
  }

  async listDeliveries(tenantId: string, query: WebhookDeliveryQueryDto) {
    const where: Prisma.WebhookDeliveryWhereInput = { tenantId };
    if (query.endpointId) where.endpointId = query.endpointId;
    if (query.status) where.status = query.status as WebhookDeliveryStatus;
    const [items, total] = await Promise.all([
      this.prisma.webhookDelivery.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        include: { endpoint: { select: { id: true, url: true } } },
      }),
      this.prisma.webhookDelivery.count({ where }),
    ]);
    return buildPaginatedResult(items, total, query.page, query.limit);
  }

  // ------------------------------------------------------------------ Delivery

  async sendTest(tenantId: string, id: string, delayMs = 0) {
    const endpoint = await this.findEndpoint(tenantId, id);
    const delivery = await this.createDelivery(tenantId, endpoint.id, 'webhook.test', {
      message: 'This is a test delivery from Xero ERP.',
    });
    await this.enqueue(delivery.id, delayMs);
    return { deliveryId: delivery.id, queued: true };
  }

  async dispatch(event: DomainEvent): Promise<void> {
    const endpoints = await this.prisma.webhookEndpoint.findMany({
      where: { tenantId: event.tenantId, isActive: true },
    });
    const targets = endpoints.filter((endpoint) => matchesEvent(endpoint.events, event.type));
    if (!targets.length) return;

    const payload = {
      event: event.type,
      occurredAt: event.occurredAt.toISOString(),
      tenantId: event.tenantId,
      entityType: event.entityType,
      entityId: event.entityId,
      actorId: event.actorId ?? null,
      data: event.payload ?? null,
    };

    await Promise.all(
      targets.map(async (endpoint) => {
        const delivery = await this.createDelivery(event.tenantId, endpoint.id, event.type, payload);
        await this.enqueue(delivery.id, 0);
      }),
    );
  }

  private async createDelivery(tenantId: string, endpointId: string, event: string, payload: unknown) {
    return this.prisma.webhookDelivery.create({
      data: {
        tenantId,
        endpointId,
        event,
        payload: payload as Prisma.InputJsonValue,
        status: 'PENDING',
      },
    });
  }

  private async enqueue(deliveryId: string, delayMs: number): Promise<void> {
    if (this.queue.isReady()) {
      try {
        const options = { attempts: MAX_ATTEMPTS, backoff: { type: 'exponential' as const, delay: 10_000 } };
        if (delayMs > 0) {
          await this.queue.addDelayed(QUEUES.WEBHOOKS, JOBS.DELIVER_WEBHOOK, { deliveryId }, delayMs, options);
        } else {
          await this.queue.add(QUEUES.WEBHOOKS, JOBS.DELIVER_WEBHOOK, { deliveryId }, options);
        }
        return;
      } catch (error) {
        this.logger.warn(`Queue unavailable, delivering inline: ${(error as Error).message}`);
      }
    }
    await this.deliver(deliveryId);
  }

  /** BullMQ processor; throws on failure so the job is retried. */
  async processDelivery(job: Job<DeliveryJobData>): Promise<void> {
    const result = await this.deliver(job.data.deliveryId);
    if (!result.ok && result.attempts < MAX_ATTEMPTS) {
      throw new Error(result.error ?? 'Webhook delivery failed.');
    }
  }

  private async deliver(
    deliveryId: string,
  ): Promise<{ ok: boolean; attempts: number; error?: string }> {
    const delivery = await this.prisma.webhookDelivery.findUnique({
      where: { id: deliveryId },
      include: { endpoint: true },
    });
    if (!delivery) return { ok: false, attempts: 0, error: 'Delivery not found.' };

    const attempts = delivery.attempts + 1;
    const body = JSON.stringify(delivery.payload);
    const timestamp = Date.now().toString();
    const startedAt = Date.now();

    let secret: string;
    try {
      secret = decrypt(delivery.endpoint.secret, this.encryptionKey);
    } catch (error) {
      const message = `Unable to decrypt endpoint secret: ${(error as Error).message}`;
      await this.record(delivery.id, 'FAILED', attempts, { error: message, durationMs: 0 });
      return { ok: false, attempts, error: message };
    }

    const signature = hmacSha256(secret, `${timestamp}.${body}`);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), DELIVERY_TIMEOUT_MS);
    timer.unref?.();

    try {
      const response = await fetch(delivery.endpoint.url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'user-agent': 'XeroERP-Webhooks/1.0',
          'x-xero-event': delivery.event,
          'x-xero-delivery': delivery.id,
          'x-xero-timestamp': timestamp,
          'x-xero-signature': `sha256=${signature}`,
        },
        body,
        signal: controller.signal,
      });
      const durationMs = Date.now() - startedAt;
      const ok = response.status >= 200 && response.status < 300;
      await this.record(delivery.id, ok ? 'SUCCESS' : 'FAILED', attempts, {
        responseCode: response.status,
        durationMs,
        error: ok ? undefined : `Endpoint returned HTTP ${response.status}.`,
      });
      if (!ok) {
        this.logger.warn(
          `Webhook ${delivery.event} to ${delivery.endpoint.url} failed with ${response.status} (attempt ${attempts}).`,
        );
      }
      return { ok, attempts, error: ok ? undefined : `HTTP ${response.status}` };
    } catch (error) {
      const durationMs = Date.now() - startedAt;
      const message = (error as Error).name === 'AbortError' ? 'Request timed out.' : (error as Error).message;
      await this.record(delivery.id, 'FAILED', attempts, { durationMs, error: message });
      this.logger.warn(
        `Webhook ${delivery.event} to ${delivery.endpoint.url} failed: ${message} (attempt ${attempts}).`,
      );
      return { ok: false, attempts, error: message };
    } finally {
      clearTimeout(timer);
    }
  }

  private async record(
    id: string,
    status: 'SUCCESS' | 'FAILED',
    attempts: number,
    extra: { responseCode?: number; durationMs: number; error?: string },
  ): Promise<void> {
    await this.prisma.webhookDelivery
      .update({
        where: { id },
        data: {
          status,
          attempts,
          responseCode: extra.responseCode ?? null,
          durationMs: extra.durationMs,
          error: extra.error ?? null,
          deliveredAt: status === 'SUCCESS' ? new Date() : null,
        },
      })
      .catch((error: Error) => this.logger.error(`Failed to update delivery ${id}: ${error.message}`));
  }

  private toPublic(endpoint: {
    id: string;
    url: string;
    description: string | null;
    events: string[];
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
  }) {
    return {
      id: endpoint.id,
      url: endpoint.url,
      description: endpoint.description,
      events: endpoint.events,
      isActive: endpoint.isActive,
      createdAt: endpoint.createdAt,
      updatedAt: endpoint.updatedAt,
    };
  }
}

/** Returns true when any subscription pattern matches the emitted event name. */
export function matchesEvent(patterns: string[], event: string): boolean {
  return patterns.some((pattern) => {
    if (pattern === '*' || pattern === event) return true;
    if (pattern.endsWith('.*')) return event.startsWith(pattern.slice(0, -1));
    return false;
  });
}
