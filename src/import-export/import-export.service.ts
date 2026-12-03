import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '@/prisma/prisma.service';
import { PartnersService } from '@/partners/partners.service';
import { CatalogService } from '@/catalog/catalog.service';
import { CreateCustomerDto, CreateSupplierDto } from '@/partners/dto/partners.dto';
import { CreateProductDto } from '@/catalog/dto/catalog.dto';
import { CsvColumn, csvToRecords, parseCsv, toCsv } from './csv.util';

export const IMPORT_ENTITIES = ['customers', 'suppliers', 'products'] as const;
export type ImportEntity = (typeof IMPORT_ENTITIES)[number];

const CUSTOMER_COLUMNS: CsvColumn[] = [
  { key: 'code', header: 'Code' },
  { key: 'name', header: 'Name' },
  { key: 'type', header: 'Type' },
  { key: 'contactName', header: 'ContactName' },
  { key: 'email', header: 'Email' },
  { key: 'phone', header: 'Phone' },
  { key: 'website', header: 'Website' },
  { key: 'taxId', header: 'TaxId' },
  { key: 'currency', header: 'Currency' },
  { key: 'creditLimit', header: 'CreditLimit' },
  { key: 'status', header: 'Status' },
  { key: 'notes', header: 'Notes' },
];

const SUPPLIER_COLUMNS: CsvColumn[] = [
  { key: 'code', header: 'Code' },
  { key: 'name', header: 'Name' },
  { key: 'type', header: 'Type' },
  { key: 'contactName', header: 'ContactName' },
  { key: 'email', header: 'Email' },
  { key: 'phone', header: 'Phone' },
  { key: 'website', header: 'Website' },
  { key: 'taxId', header: 'TaxId' },
  { key: 'currency', header: 'Currency' },
  { key: 'paymentTerms', header: 'PaymentTerms' },
  { key: 'status', header: 'Status' },
  { key: 'notes', header: 'Notes' },
];

const PRODUCT_COLUMNS: CsvColumn[] = [
  { key: 'sku', header: 'Sku' },
  { key: 'name', header: 'Name' },
  { key: 'description', header: 'Description' },
  { key: 'type', header: 'Type' },
  { key: 'status', header: 'Status' },
  { key: 'costPrice', header: 'CostPrice' },
  { key: 'salePrice', header: 'SalePrice' },
  { key: 'taxRate', header: 'TaxRate' },
  { key: 'reorderLevel', header: 'ReorderLevel' },
  { key: 'trackInventory', header: 'TrackInventory' },
  { key: 'barcode', header: 'Barcode' },
  { key: 'categoryId', header: 'CategoryId' },
  { key: 'uomId', header: 'UomId' },
];

const COLUMNS: Record<ImportEntity, CsvColumn[]> = {
  customers: CUSTOMER_COLUMNS,
  suppliers: SUPPLIER_COLUMNS,
  products: PRODUCT_COLUMNS,
};

export interface ImportResult {
  entity: ImportEntity;
  total: number;
  created: number;
  updated: number;
  failed: number;
  errors: { row: number; message: string }[];
}

function columnText(record: Record<string, string>, key: string): string | undefined {
  const value = record[key]?.trim();
  return value ? value : undefined;
}

function columnNumber(record: Record<string, string>, key: string): number | undefined {
  const value = record[key]?.trim();
  if (!value) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function columnBool(record: Record<string, string>, key: string): boolean | undefined {
  const value = record[key]?.trim().toLowerCase();
  if (!value) return undefined;
  return ['true', '1', 'yes', 'y'].includes(value);
}

@Injectable()
export class ImportExportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly partners: PartnersService,
    private readonly catalog: CatalogService,
  ) {}

  assertEntity(value: string): ImportEntity {
    if (!(IMPORT_ENTITIES as readonly string[]).includes(value)) {
      throw new BadRequestException(
        `Unsupported entity "${value}". Supported: ${IMPORT_ENTITIES.join(', ')}.`,
      );
    }
    return value as ImportEntity;
  }

  /** Produces a CSV document (header only) that can be used as an import template. */
  template(entity: ImportEntity): { filename: string; content: string } {
    return { filename: `${entity}-template.csv`, content: toCsv(COLUMNS[entity], []) };
  }

  async export(entity: ImportEntity): Promise<{ filename: string; content: string; count: number }> {
    const rows = await this.fetchRows(entity);
    return {
      filename: `${entity}-export.csv`,
      content: toCsv(COLUMNS[entity], rows),
      count: rows.length,
    };
  }

  async import(
    tenantId: string,
    actorId: string,
    entity: ImportEntity,
    buffer: Buffer,
  ): Promise<ImportResult> {
    const matrix = parseCsv(buffer.toString('utf8'));
    const { records, missingColumns } = csvToRecords(COLUMNS[entity], matrix);
    if (missingColumns.length) {
      throw new BadRequestException(`Missing required column(s): ${missingColumns.join(', ')}.`);
    }

    const result: ImportResult = {
      entity,
      total: records.length,
      created: 0,
      updated: 0,
      failed: 0,
      errors: [],
    };

    for (let index = 0; index < records.length; index += 1) {
      const rowNumber = index + 2; // +1 for header, +1 for 1-based rows.
      try {
        const outcome = await this.upsertRow(tenantId, actorId, entity, records[index]);
        if (outcome === 'created') result.created += 1;
        else result.updated += 1;
      } catch (error) {
        result.failed += 1;
        result.errors.push({ row: rowNumber, message: (error as Error).message });
      }
    }
    return result;
  }

  private async fetchRows(entity: ImportEntity): Promise<Record<string, unknown>[]> {
    switch (entity) {
      case 'customers':
        return this.prisma.customer.findMany({
          orderBy: { name: 'asc' },
          select: {
            code: true, name: true, type: true, contactName: true, email: true, phone: true,
            website: true, taxId: true, currency: true, creditLimit: true, status: true, notes: true,
          },
        }) as unknown as Promise<Record<string, unknown>[]>;
      case 'suppliers':
        return this.prisma.supplier.findMany({
          orderBy: { name: 'asc' },
          select: {
            code: true, name: true, type: true, contactName: true, email: true, phone: true,
            website: true, taxId: true, currency: true, paymentTerms: true, status: true, notes: true,
          },
        }) as unknown as Promise<Record<string, unknown>[]>;
      case 'products':
        return this.prisma.product.findMany({
          orderBy: { name: 'asc' },
          select: {
            sku: true, name: true, description: true, type: true, status: true, costPrice: true,
            salePrice: true, taxRate: true, reorderLevel: true, trackInventory: true, barcode: true,
            categoryId: true, uomId: true,
          },
        }) as unknown as Promise<Record<string, unknown>[]>;
    }
  }

  private async upsertRow(
    tenantId: string,
    actorId: string,
    entity: ImportEntity,
    record: Record<string, string>,
  ): Promise<'created' | 'updated'> {
    switch (entity) {
      case 'customers':
        return this.upsertCustomer(tenantId, actorId, record);
      case 'suppliers':
        return this.upsertSupplier(tenantId, actorId, record);
      case 'products':
        return this.upsertProduct(tenantId, actorId, record);
    }
  }

  private async upsertCustomer(
    tenantId: string,
    actorId: string,
    record: Record<string, string>,
  ): Promise<'created' | 'updated'> {
    const dto = {
      code: columnText(record, 'code'),
      name: columnText(record, 'name'),
      type: columnText(record, 'type') as CreateCustomerDto['type'],
      contactName: columnText(record, 'contactName'),
      email: columnText(record, 'email'),
      phone: columnText(record, 'phone'),
      website: columnText(record, 'website'),
      taxId: columnText(record, 'taxId'),
      currency: columnText(record, 'currency'),
      creditLimit: columnNumber(record, 'creditLimit'),
      status: columnText(record, 'status') as CreateCustomerDto['status'],
      notes: columnText(record, 'notes'),
    } as CreateCustomerDto;
    if (!dto.name) throw new BadRequestException('Column "Name" is required.');

    const existing = dto.code
      ? await this.prisma.customer.findFirst({ where: { tenantId, code: dto.code } })
      : null;
    if (existing) {
      await this.partners.updateCustomer(tenantId, actorId, existing.id, dto);
      return 'updated';
    }
    await this.partners.createCustomer(tenantId, actorId, dto);
    return 'created';
  }

  private async upsertSupplier(
    tenantId: string,
    actorId: string,
    record: Record<string, string>,
  ): Promise<'created' | 'updated'> {
    const dto = {
      code: columnText(record, 'code'),
      name: columnText(record, 'name'),
      type: columnText(record, 'type') as CreateSupplierDto['type'],
      contactName: columnText(record, 'contactName'),
      email: columnText(record, 'email'),
      phone: columnText(record, 'phone'),
      website: columnText(record, 'website'),
      taxId: columnText(record, 'taxId'),
      currency: columnText(record, 'currency'),
      paymentTerms: columnNumber(record, 'paymentTerms'),
      status: columnText(record, 'status') as CreateSupplierDto['status'],
      notes: columnText(record, 'notes'),
    } as CreateSupplierDto;
    if (!dto.name) throw new BadRequestException('Column "Name" is required.');

    const existing = dto.code
      ? await this.prisma.supplier.findFirst({ where: { tenantId, code: dto.code } })
      : null;
    if (existing) {
      await this.partners.updateSupplier(tenantId, actorId, existing.id, dto);
      return 'updated';
    }
    await this.partners.createSupplier(tenantId, actorId, dto);
    return 'created';
  }

  private async upsertProduct(
    tenantId: string,
    actorId: string,
    record: Record<string, string>,
  ): Promise<'created' | 'updated'> {
    const dto = {
      sku: columnText(record, 'sku'),
      name: columnText(record, 'name'),
      description: columnText(record, 'description'),
      type: columnText(record, 'type') as CreateProductDto['type'],
      status: columnText(record, 'status') as CreateProductDto['status'],
      costPrice: columnNumber(record, 'costPrice'),
      salePrice: columnNumber(record, 'salePrice'),
      taxRate: columnNumber(record, 'taxRate'),
      reorderLevel: columnNumber(record, 'reorderLevel'),
      trackInventory: columnBool(record, 'trackInventory'),
      barcode: columnText(record, 'barcode'),
      categoryId: columnText(record, 'categoryId'),
      uomId: columnText(record, 'uomId'),
    } as CreateProductDto;
    if (!dto.sku) throw new BadRequestException('Column "Sku" is required.');
    if (!dto.name) throw new BadRequestException('Column "Name" is required.');

    const existing = await this.prisma.product.findFirst({ where: { tenantId, sku: dto.sku } });
    if (existing) {
      await this.catalog.updateProduct(tenantId, actorId, existing.id, dto);
      return 'updated';
    }
    await this.catalog.createProduct(tenantId, actorId, dto);
    return 'created';
  }
}
