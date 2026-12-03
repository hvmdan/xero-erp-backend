import { Module } from '@nestjs/common';
import {
  InventoryAdjustmentsController,
  StockController,
  WarehousesController,
} from './inventory.controller';
import { InventoryService } from './inventory.service';

@Module({
  controllers: [WarehousesController, StockController, InventoryAdjustmentsController],
  providers: [InventoryService],
})
export class InventoryModule {}
