import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Job } from 'bullmq';
import * as nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';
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
 * Delivers outbound email over SMTP when configured (SMTP_ENABLED=true), and
 * always persists a record so nothing is silently lost. When SMTP is disabled
 * the message is stored and logged, which keeps local development and CI
 * self-contained while production environments send real mail.
 *
 * Delivery is queued through Redis when available and falls back to an inline
 * send otherwise, so callers never lose a message when the queue is degraded.
 */
@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private readonly transporter: Transporter | null;
  private readonly from: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly queue: QueueService,
    private readonly config: ConfigService,
  ) {
    const enabled = config.get<boolean>('email.enabled') ?? false;
    this.from = config.get<string>('email.from') ?? 'Xero ERP <no-reply@localhost>';
    if (enabled) {
      this.transporter = nodemailer.createTransport({
        host: config.get<string>('email.host'),
        port: config.get<number>('email.port'),
        secure: config.get<boolean>('email.secure') ?? false,
        auth: config.get<string>('email.user')
          ? {
              user: config.get<string>('email.user'),
              pass: config.get<string>('email.password'),
            }
          : undefined,
      });
    } else {
      this.transporter = null;
    }
  }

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
    let status = 'SENT';
    let error: string | undefined;
    let sentAt: Date | null = new Date();

    if (this.transporter) {
      try {
        await this.transporter.sendMail({
          from: this.from,
          to: message.to,
          subject: message.subject,
          html: message.html,
        });
      } catch (transportError) {
        status = 'FAILED';
        error = (transportError as Error).message;
        sentAt = null;
        this.logger.error(`SMTP delivery to ${message.to} failed: ${error}`);
      }
    } else {
      this.logger.log(
        `SMTP disabled; email persisted without delivery to ${message.to}: ${message.subject}`,
      );
    }

    try {
      await this.prisma.emailMessage.create({
        data: {
          tenantId: message.tenantId,
          to: message.to,
          subject: message.subject,
          body: message.html,
          status,
          error,
          sentAt,
        },
      });
    } catch (persistError) {
      this.logger.error(
        `Failed to persist email to ${message.to}: ${(persistError as Error).message}`,
      );
    }

    if (status === 'SENT' && this.transporter) {
      this.logger.log(`Email delivered to ${message.to}: ${message.subject}`);
    }
  }
}
