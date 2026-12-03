import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Permissions } from '@/common/decorators/access.decorator';
import { CurrentUser, TenantId } from '@/common/decorators/current-user.decorator';
import { DepartmentsService } from './departments.service';
import {
  CreateDepartmentDto,
  DepartmentQueryDto,
  UpdateDepartmentDto,
} from './dto/departments.dto';

@ApiTags('Departments')
@Controller('departments')
export class DepartmentsController {
  constructor(private readonly departmentsService: DepartmentsService) {}

  @Get()
  @Permissions('departments:read')
  @ApiOperation({ summary: 'List departments' })
  findAll(@TenantId() tenantId: string, @Query() query: DepartmentQueryDto) {
    return this.departmentsService.findAll(tenantId, query);
  }

  @Get(':id')
  @Permissions('departments:read')
  @ApiOperation({ summary: 'Get a department by id' })
  findOne(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.departmentsService.findOne(tenantId, id);
  }

  @Post()
  @Permissions('departments:write')
  @ApiOperation({ summary: 'Create a department' })
  create(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Body() dto: CreateDepartmentDto,
  ) {
    return this.departmentsService.create(tenantId, actorId, dto);
  }

  @Patch(':id')
  @Permissions('departments:write')
  @ApiOperation({ summary: 'Update a department' })
  update(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
    @Body() dto: UpdateDepartmentDto,
  ) {
    return this.departmentsService.update(tenantId, actorId, id, dto);
  }

  @Delete(':id')
  @Permissions('departments:delete')
  @ApiOperation({ summary: 'Delete a department' })
  remove(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
  ) {
    return this.departmentsService.remove(tenantId, actorId, id);
  }
}
