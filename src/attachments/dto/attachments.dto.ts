import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '@/common/dto/pagination.dto';

export class AttachmentQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Owning entity type, e.g. salesInvoice.' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  entityType?: string;

  @ApiPropertyOptional({ description: 'Owning entity id.' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  entityId?: string;
}

export class UploadAttachmentDto {
  @IsString()
  @MaxLength(64)
  entityType!: string;

  @IsString()
  @MaxLength(64)
  entityId!: string;
}
