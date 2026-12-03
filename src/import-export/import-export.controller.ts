import {
  Controller,
  ForbiddenException,
  Get,
  Param,
  Post,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ADMIN_ROLES } from '@/common/decorators/access.decorator';
import {
  AuthenticatedUser,
  CurrentUser,
  TenantId,
} from '@/common/decorators/current-user.decorator';
import { ImportEntity, IMPORT_ENTITIES, ImportExportService } from './import-export.service';

/** Permission required to import/export a given entity. */
const ENTITY_PERMISSION: Record<ImportEntity, string> = {
  customers: 'customers',
  suppliers: 'suppliers',
  products: 'products',
};

@ApiTags('Import / Export')
@Controller('import-export')
export class ImportExportController {
  constructor(private readonly service: ImportExportService) {}

  @Get('entities')
  @ApiOperation({ summary: 'List the entities that support CSV import/export' })
  entities() {
    return IMPORT_ENTITIES;
  }

  @Get(':entity/template')
  @ApiOperation({ summary: 'Download a blank CSV template for an entity' })
  template(@CurrentUser() user: AuthenticatedUser, @Param('entity') entity: string): StreamableFile {
    const resolved = this.service.assertEntity(entity);
    this.assertPermission(user, resolved, 'read');
    const { filename, content } = this.service.template(resolved);
    return csvFile(filename, content);
  }

  @Get(':entity/export')
  @ApiOperation({ summary: 'Export an entity to CSV' })
  async export(
    @CurrentUser() user: AuthenticatedUser,
    @TenantId() tenantId: string,
    @Param('entity') entity: string,
  ): Promise<StreamableFile> {
    const resolved = this.service.assertEntity(entity);
    this.assertPermission(user, resolved, 'read');
    const { filename, content } = await this.service.export(resolved);
    return csvFile(filename, content);
  }

  @Post(':entity/import')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024 } }))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Import an entity from a CSV upload' })
  import(
    @CurrentUser() user: AuthenticatedUser,
    @TenantId() tenantId: string,
    @CurrentUser('id') userId: string,
    @Param('entity') entity: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    const resolved = this.service.assertEntity(entity);
    this.assertPermission(user, resolved, 'write');
    return this.service.import(tenantId, userId, resolved, file.buffer);
  }

  /** Enforces the entity's read/write permission, honouring admin roles and wildcards. */
  private assertPermission(user: AuthenticatedUser, entity: ImportEntity, action: 'read' | 'write') {
    const roles = user?.roles ?? [];
    if (roles.some((role) => ADMIN_ROLES.includes(role))) return;
    const permissions = user?.permissions ?? [];
    const required = `${ENTITY_PERMISSION[entity]}:${action}`;
    if (
      permissions.includes('*') ||
      permissions.includes('*:*') ||
      permissions.includes(required) ||
      permissions.includes(`${ENTITY_PERMISSION[entity]}:*`)
    ) {
      return;
    }
    throw new ForbiddenException(`Missing required permission: ${required}`);
  }
}

function csvFile(filename: string, content: string): StreamableFile {
  return new StreamableFile(Buffer.from(content, 'utf8'), {
    type: 'text/csv; charset=utf-8',
    disposition: `attachment; filename="${filename}"`,
  });
}
