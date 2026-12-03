import { Global, Module } from '@nestjs/common';
import { RedisThrottlerStorage } from '@/common/throttler/redis-throttler.storage';
import { RedisService } from './redis.service';
import { CacheService } from './cache.service';

@Global()
@Module({
  providers: [RedisService, RedisThrottlerStorage, CacheService],
  exports: [RedisService, RedisThrottlerStorage, CacheService],
})
export class RedisModule {}
