import { Module } from '@nestjs/common';
import { PartnersModule } from '@/partners/partners.module';
import { CatalogModule } from '@/catalog/catalog.module';
import { ImportExportService } from './import-export.service';
import { ImportExportController } from './import-export.controller';

@Module({
  imports: [PartnersModule, CatalogModule],
  controllers: [ImportExportController],
  providers: [ImportExportService],
})
export class ImportExportModule {}
