import { Module } from '@nestjs/common';
import {
  CategoriesController,
  ProductsController,
  UnitsController,
} from './catalog.controller';
import { CatalogService } from './catalog.service';

@Module({
  controllers: [CategoriesController, UnitsController, ProductsController],
  providers: [CatalogService],
  exports: [CatalogService],
})
export class CatalogModule {}
