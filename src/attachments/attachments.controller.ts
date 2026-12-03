import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Permissions } from '@/common/decorators/access.decorator';
import { CurrentUser, TenantId } from '@/common/decorators/current-user.decorator';
import { AttachmentsService } from './attachments.service';
import { AttachmentQueryDto, UploadAttachmentDto } from './dto/attachments.dto';

@ApiTags('Attachments')
@Controller('attachments')
export class AttachmentsController {
  constructor(private readonly attachments: AttachmentsService) {}

  @Get()
  @Permissions('attachments:read')
  @ApiOperation({ summary: 'List attachments (optionally scoped to an entity)' })
  findAll(@TenantId() tenantId: string, @Query() query: AttachmentQueryDto) {
    return this.attachments.findAll(tenantId, query);
  }

  @Post()
  @Permissions('attachments:write')
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload a file and attach it to an entity' })
  upload(
    @TenantId() tenantId: string,
    @CurrentUser('id') userId: string,
    @UploadedFile() file: Express.Multer.File,
    @Body() dto: UploadAttachmentDto,
  ) {
    return this.attachments.upload(tenantId, userId, file, dto.entityType, dto.entityId);
  }

  @Get(':id/download')
  @Permissions('attachments:read')
  @ApiOperation({ summary: 'Download an attachment' })
  async download(@TenantId() tenantId: string, @Param('id') id: string): Promise<StreamableFile> {
    const { attachment, buffer } = await this.attachments.read(tenantId, id);
    return new StreamableFile(buffer, {
      type: attachment.mimeType,
      disposition: `attachment; filename="${encodeURIComponent(attachment.fileName)}"`,
      length: buffer.length,
    });
  }

  @Delete(':id')
  @Permissions('attachments:delete')
  @ApiOperation({ summary: 'Delete an attachment and its stored file' })
  remove(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.attachments.remove(tenantId, id);
  }
}
