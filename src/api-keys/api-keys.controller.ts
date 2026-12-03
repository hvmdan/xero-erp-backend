import { Body, Controller, Delete, Get, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Permissions } from '@/common/decorators/access.decorator';
import { CurrentUser, TenantId } from '@/common/decorators/current-user.decorator';
import { ApiKeysService } from './api-keys.service';
import { CreateApiKeyDto } from './dto/api-keys.dto';

@ApiTags('API Keys')
@Controller('api-keys')
export class ApiKeysController {
  constructor(private readonly apiKeys: ApiKeysService) {}

  @Post()
  @Permissions('api-keys:write')
  @ApiOperation({ summary: 'Create an API key (the secret is shown only once)' })
  create(
    @TenantId() tenantId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: CreateApiKeyDto,
  ) {
    return this.apiKeys.create(tenantId, userId, dto);
  }

  @Get()
  @Permissions('api-keys:read')
  @ApiOperation({ summary: 'List API keys' })
  findAll(@TenantId() tenantId: string) {
    return this.apiKeys.findAll(tenantId);
  }

  @Post(':id/revoke')
  @Permissions('api-keys:write')
  @ApiOperation({ summary: 'Revoke an API key' })
  revoke(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.apiKeys.revoke(tenantId, id);
  }

  @Delete(':id')
  @Permissions('api-keys:delete')
  @ApiOperation({ summary: 'Permanently delete an API key' })
  remove(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.apiKeys.remove(tenantId, id);
  }
}
