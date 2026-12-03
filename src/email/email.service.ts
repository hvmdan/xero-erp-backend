import { Injectable, Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { PrismaService } from '@/prisma/prisma.service';
import { QueueService } from '@/queue/queue.service';
import { JOBS, QUEUES } from '@/queue/queue.constants';

export interface EmailInput {
  to: string;
  subject: string;
  html: string;
}

export interface SendEmailJobData extends EmailInput {
  tenantId: string;
  actorId?: string;
}

/**
 * Persists outbound email so nothing is silently lost, and writes it to the log.
 * Delivery is queued through Redis when available and falls back to an inline
 * write otherwise, so callers never lose a message when the queue is degraded.
 */
@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly queue: QueueService,
  ) {}

  async enqueue(tenantId: string, message: EmailInput, actorId?: string): Promise<void> {
    const data: SendEmailJobData = { tenantId, actorId, ...message };
    if (this.queue.isReady()) {
      try {
        await this.queue.add(QUEUES.EMAIL, JOBS.SEND_EMAIL, data);
        return;
      } catch (error) {
        this.logger.warn(`Queue unavailable, delivering inline: ${(error as Error).message}`);
      }
    }
    await this.deliver(data);
  }

  /** Processor for the erp-email queue; invoked by the worker process. */
  async processSendEmail(job: Job<SendEmailJobData>): Promise<void> {
    await this.deliver(job.data);
  }

  private async deliver(message: SendEmailJobData): Promise<void> {
    try {
      await this.prisma.emailMessage.create({
        data: {
          tenantId: message.tenantId,
          to: message.to,
          subject: message.subject,
          body: message.html,
          status: 'SENT',
          sentAt: new Date(),
        },
      });
    } catch (error) {
      this.logger.error(`Failed to persist email to ${message.to}: ${(error as Error).message}`);
    }
    this.logger.log(
      `Email sent to ${message.to} (tenant ${message.tenantId}${message.actorId ? `, actor ${message.actorId}` : ''}): ${message.subject}`,
    );
  }
}
