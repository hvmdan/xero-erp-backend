import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  MaxLength,
  Min,
} from 'class-validator';
import { PaginationQueryDto } from '@/common/dto/pagination.dto';

export class CreateCurrencyDto {
  @ApiProperty({ description: 'ISO 4217 code, e.g. USD.' })
  @IsString()
  @Length(3, 3)
  code: string;

  @ApiProperty()
  @IsString()
  @MaxLength(80)
  name: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(8)
  symbol?: string;

  @ApiPropertyOptional({ description: 'Marks the tenant base currency. Only one is allowed.' })
  @IsOptional()
  @IsBoolean()
  isBase?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateCurrencyDto extends PartialType(CreateCurrencyDto) {}

export class CurrencyQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: ['true', 'false'] })
  @IsOptional()
  @IsString()
  isActive?: string;
}

export class CreateExchangeRateDto {
  @ApiProperty()
  @IsString()
  @Length(3, 3)
  fromCurrency: string;

  @ApiProperty()
  @IsString()
  @Length(3, 3)
  toCurrency: string;

  @ApiProperty({ description: 'Units of toCurrency per 1 fromCurrency.' })
  @Type(() => Number)
  @IsNumber()
  @Min(0.00000001)
  rate: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  effectiveAt?: string;
}

export class ExchangeRateQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  fromCurrency?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  toCurrency?: string;
}

export class ConvertQueryDto {
  @ApiProperty()
  @IsString()
  @Length(3, 3)
  from: string;

  @ApiProperty()
  @IsString()
  @Length(3, 3)
  to: string;

  @ApiProperty()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  amount: number;
}
