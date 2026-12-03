import { Module } from '@nestjs/common';
import { BomsController, WorkOrdersController } from './manufacturing.controller';
import { BomsService, WorkOrdersService } from './manufacturing.service';

@Module({
  controllers: [BomsController, WorkOrdersController],
  providers: [BomsService, WorkOrdersService],
})
export class ManufacturingModule {}
