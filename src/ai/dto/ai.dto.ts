import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import { PaginationQueryDto } from '@/common/dto/pagination.dto';

export class ChatDto {
  @ApiProperty({ description: 'Natural-language question for the copilot.' })
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  message: string;

  @ApiPropertyOptional({ description: 'Continue an existing conversation instead of starting a new one.' })
  @IsOptional()
  @IsString()
  conversationId?: string;
}

export class ConversationQueryDto extends PaginationQueryDto {}

export class DemandForecastQueryDto {
  @ApiPropertyOptional({ description: 'Restrict the forecast to a single product id.' })
  @IsOptional()
  @IsString()
  productId?: string;

  @ApiPropertyOptional({ default: 6, minimum: 1, maximum: 12, description: 'Months to forecast forward.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(12)
  horizon = 6;

  @ApiPropertyOptional({ default: 12, minimum: 3, maximum: 36, description: 'Months of history to learn from.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(3)
  @Max(36)
  history = 12;
}

export class InventoryForecastQueryDto {
  @ApiPropertyOptional({ default: false, description: 'Include healthy products, not just those needing attention.' })
  @IsOptional()
  @Type(() => Boolean)
  includeAll = false;
}
