import { Controller, Get, Header, Headers, NotFoundException, Optional, Res, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiExcludeController } from '@nestjs/swagger';
import { timingSafeEqual } from 'node:crypto';
import { Response } from 'express';
import { Public } from '@/common/decorators/public.decorator';
import { QueueService } from '@/queue/queue.service';
import { MetricsService } from './metrics.service';

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * Prometheus scrape endpoint. Excluded from Swagger and intentionally mounted
 * at /api/v1/metrics; restrict it at the network / reverse-proxy layer so only
 * the monitoring system can reach it. Set METRICS_ENABLED=false to disable, or
 * METRICS_AUTH_TOKEN to additionally require `Authorization: Bearer <token>`.
 */
@ApiExcludeController()
@Controller('metrics')
export class MetricsController {
  constructor(
    private readonly metrics: MetricsService,
    private readonly config: ConfigService,
    @Optional() private readonly queue?: QueueService,
  ) {}

  @Public()
  @Get()
  @Header('Content-Type', 'text/plain; version=0.0.4; charset=utf-8')
  async scrape(@Headers('authorization') authorization: string | undefined, @Res() res: Response): Promise<void> {
    if (!this.config.get<boolean>('app.metricsEnabled')) {
      throw new NotFoundException();
    }
    if (!this.isAuthorized(authorization)) {
      throw new UnauthorizedException();
    }
    await this.collectQueueMetrics();
    res.type('text/plain; version=0.0.4; charset=utf-8').send(this.metrics.render());
  }

  /** Enforced only when METRICS_AUTH_TOKEN is configured. */
  private isAuthorized(authorization: string | undefined): boolean {
    const required = this.config.get<string>('app.metricsAuthToken');
    if (!required) return true;
    const provided = authorization?.replace(/^Bearer\s+/i, '') ?? '';
    return provided.length > 0 && safeEqual(provided, required);
  }

  /** Publishes queue depth/failure gauges when a Redis-backed queue is wired up. */
  private async collectQueueMetrics(): Promise<void> {
    if (!this.queue) return;
    const stats = await this.queue.getQueueStats();
    for (const [queueName, states] of Object.entries(stats)) {
      for (const [state, count] of Object.entries(states)) {
        this.metrics.setGauge('erp_queue_jobs', 'Number of jobs by queue and state.', count, {
          queue: queueName,
          state,
        });
      }
    }
  }
}
