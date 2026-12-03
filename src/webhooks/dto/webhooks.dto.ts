import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
  Min,
} from 'class-validator';
import { PaginationQueryDto } from '@/common/dto/pagination.dto';

export class CreateWebhookEndpointDto {
  @ApiProperty({ description: 'Destination HTTPS URL that receives POST callbacks.' })
  @IsUrl({ require_tld: false, require_protocol: true })
  @MaxLength(500)
  url!: string;

  @ApiPropertyOptional({ description: 'Optional label for the endpoint.' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  description?: string;

  @ApiProperty({
    description: 'Event names to subscribe to. Use "*" for all events or "prefix.*" for a family.',
    type: [String],
  })
  @IsArray()
  @IsString({ each: true })
  events!: string[];

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateWebhookEndpointDto extends PartialType(CreateWebhookEndpointDto) {}

export class WebhookEndpointQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: ['true', 'false'] })
  @IsOptional()
  @IsIn(['true', 'false'])
  isActive?: string;
}

export class WebhookDeliveryQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  endpointId?: string;

  @ApiPropertyOptional({ enum: ['PENDING', 'SUCCESS', 'FAILED'] })
  @IsOptional()
  @IsIn(['PENDING', 'SUCCESS', 'FAILED'])
  status?: string;
}

export class SendTestWebhookDto {
  @ApiPropertyOptional({ default: 1000, description: 'Delay before the test delivery, in ms.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  delayMs?: number;
}
