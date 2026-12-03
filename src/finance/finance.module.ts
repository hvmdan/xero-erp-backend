import { Module } from '@nestjs/common';
import {
  AccountsController,
  ExpensesController,
  JournalsController,
} from './finance.controller';
import { AccountsService, ExpensesService, JournalsService } from './finance.service';

@Module({
  controllers: [AccountsController, JournalsController, ExpensesController],
  providers: [AccountsService, JournalsService, ExpensesService],
})
export class FinanceModule {}
