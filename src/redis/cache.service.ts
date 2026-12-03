import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RedisService } from './redis.service';

/** All cached keys are namespaced so they can be reasoned about and purged safely. */
export const CACHE_PREFIX = 'cache:';

/** Cache keys for expensive, read-heavy aggregates. */
export const CACHE_KEYS = {
  dashboardSummary: (tenantId: string) => `dashboard:summary:${tenantId}`,
  report: (tenantId: string, report: string, variant: string) =>
    `reports:${tenantId}:${report}:${variant}`,
  reportPattern: (tenantId: string) => `reports:${tenantId}:*`,
};

/**
 * Thin, failure-tolerant wrapper over {@link RedisService} that adds a namespace,
 * a default TTL and a short-circuit when caching is disabled. Every operation is
 * best-effort: a Redis outage degrades to computing the value rather than failing
 * the request.
 */
@Injectable()
export class CacheService {
  private readonly enabled: boolean;
  private readonly defaultTtlSeconds: number;

  constructor(
    private readonly redis: RedisService,
    config: ConfigService,
  ) {
    this.enabled = config.get<boolean>('cache.enabled') ?? true;
    this.defaultTtlSeconds = config.get<number>('cache.ttlSeconds') ?? 60;
  }

  get isEnabled(): boolean {
    return this.enabled;
  }

  get ttlSeconds(): number {
    return this.defaultTtlSeconds;
  }

  private scope(key: string): string {
    return `${CACHE_PREFIX}${key}`;
  }

  async get<T>(key: string): Promise<T | null> {
    if (!this.enabled) return null;
    try {
      return await this.redis.getJson<T>(this.scope(key));
    } catch {
      return null;
    }
  }

  async set(key: string, value: unknown, ttlSeconds?: number): Promise<void> {
    if (!this.enabled) return;
    try {
      await this.redis.setJson(this.scope(key), value, ttlSeconds ?? this.defaultTtlSeconds);
    } catch {
      // Best-effort only.
    }
  }

  /** Cache-aside: returns the cached value or computes, stores and returns it. */
  async remember<T>(key: string, factory: () => Promise<T>, ttlSeconds?: number): Promise<T> {
    const cached = await this.get<T>(key);
    if (cached !== null) return cached;
    const value = await factory();
    await this.set(key, value, ttlSeconds ?? this.defaultTtlSeconds);
    return value;
  }

  async invalidate(...keys: string[]): Promise<void> {
    if (!this.enabled || keys.length === 0) return;
    try {
      await this.redis.del(...keys.map((key) => this.scope(key)));
    } catch {
      // Best-effort only.
    }
  }

  async invalidatePattern(pattern: string): Promise<void> {
    if (!this.enabled) return;
    try {
      await this.redis.delPattern(this.scope(pattern));
    } catch {
      // Best-effort only.
    }
  }
}
