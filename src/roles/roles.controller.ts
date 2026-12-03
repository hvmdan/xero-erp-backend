import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Permissions } from '@/common/decorators/access.decorator';
import { CurrentUser, TenantId } from '@/common/decorators/current-user.decorator';
import { RolesService } from './roles.service';
import { CreateRoleDto, UpdateRoleDto } from './dto/roles.dto';

@ApiTags('Roles')
@Controller('roles')
export class RolesController {
  constructor(private readonly rolesService: RolesService) {}

  @Get()
  @Permissions('roles:read')
  @ApiOperation({ summary: 'List roles with their permissions' })
  findAll(@TenantId() tenantId: string) {
    return this.rolesService.findAll(tenantId);
  }

  @Get('permissions')
  @Permissions('roles:read')
  @ApiOperation({ summary: 'List every permission available in the catalogue' })
  permissions() {
    return this.rolesService.listPermissions();
  }

  @Get(':id')
  @Permissions('roles:read')
  @ApiOperation({ summary: 'Get a role by id' })
  findOne(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.rolesService.findOne(tenantId, id);
  }

  @Post()
  @Permissions('roles:write')
  @ApiOperation({ summary: 'Create a role' })
  create(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Body() dto: CreateRoleDto,
  ) {
    return this.rolesService.create(tenantId, actorId, dto);
  }

  @Patch(':id')
  @Permissions('roles:write')
  @ApiOperation({ summary: 'Update a role' })
  update(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
    @Body() dto: UpdateRoleDto,
  ) {
    return this.rolesService.update(tenantId, actorId, id, dto);
  }

  @Delete(':id')
  @Permissions('roles:write')
  @ApiOperation({ summary: 'Delete a role' })
  remove(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
  ) {
    return this.rolesService.remove(tenantId, actorId, id);
  }
}
