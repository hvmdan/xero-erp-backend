import { ApiPropertyOptional } from '@nestjs/swagger';
import { NotificationLevel } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, IsString } from 'class-validator';
import { PaginationQueryDto } from '@/common/dto/pagination.dto';

export class NotificationQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Only return unread notifications.' })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  unreadOnly?: boolean;

  @ApiPropertyOptional({ enum: NotificationLevel })
  @IsOptional()
  @IsIn(Object.values(NotificationLevel))
  level?: NotificationLevel;

  @ApiPropertyOptional({ description: 'Filter by notification type, e.g. invoice.posted' })
  @IsOptional()
  @IsString()
  type?: string;
}
