import { Module } from '@nestjs/common';
import {
  CustomerPaymentsController,
  DeliveriesController,
  SalesInvoicesController,
  SalesOrdersController,
} from './sales.controller';
import { SalesService } from './sales.service';

@Module({
  controllers: [
    SalesOrdersController,
    DeliveriesController,
    SalesInvoicesController,
    CustomerPaymentsController,
  ],
  providers: [SalesService],
})
export class SalesModule {}
