import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsDate, IsEmail, IsInt, IsOptional, Max, Min } from 'class-validator';

export const REPORT_TYPES = {
  SALES: 'sales',
  PURCHASES: 'purchases',
  TOP_PRODUCTS: 'top-products',
  INVENTORY_VALUATION: 'inventory-valuation',
  LOW_STOCK: 'low-stock',
  PROFIT_AND_LOSS: 'profit-and-loss',
} as const;

export type ReportType = (typeof REPORT_TYPES)[keyof typeof REPORT_TYPES];

export class ReportRangeQueryDto {
  @ApiPropertyOptional({ description: 'Inclusive start date (ISO 8601).' })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  from?: Date;

  @ApiPropertyOptional({ description: 'Inclusive end date (ISO 8601).' })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  to?: Date;

  @ApiPropertyOptional({ default: 10, minimum: 1, maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit = 10;
}

export class ReportExportDto extends ReportRangeQueryDto {
  @ApiProperty({ description: 'Recipient email address for the generated report.' })
  @IsEmail()
  recipient!: string;
}
