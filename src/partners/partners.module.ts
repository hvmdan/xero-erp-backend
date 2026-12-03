import { Module } from '@nestjs/common';
import { CustomersController, SuppliersController } from './partners.controller';
import { PartnersService } from './partners.service';

@Module({
  controllers: [CustomersController, SuppliersController],
  providers: [PartnersService],
  exports: [PartnersService],
})
export class PartnersModule {}
