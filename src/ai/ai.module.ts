import { Module } from '@nestjs/common';
import { AiController } from './ai.controller';
import { AiService } from './ai.service';
import { ForecastService } from './forecast.service';

@Module({
  controllers: [AiController],
  providers: [AiService, ForecastService],
  exports: [AiService, ForecastService],
})
export class AiModule {}
