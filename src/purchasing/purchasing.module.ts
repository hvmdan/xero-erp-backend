import { Module } from '@nestjs/common';
import {
  GoodsReceiptsController,
  PurchaseInvoicesController,
  PurchaseOrdersController,
  SupplierPaymentsController,
} from './purchasing.controller';
import { PurchasingService } from './purchasing.service';

@Module({
  controllers: [
    PurchaseOrdersController,
    GoodsReceiptsController,
    PurchaseInvoicesController,
    SupplierPaymentsController,
  ],
  providers: [PurchasingService],
})
export class PurchasingModule {}
