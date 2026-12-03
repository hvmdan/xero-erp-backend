import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Permissions } from '@/common/decorators/access.decorator';
import { CurrentUser, TenantId } from '@/common/decorators/current-user.decorator';
import { BomsService, WorkOrdersService } from './manufacturing.service';
import {
  BomQueryDto,
  CompleteWorkOrderDto,
  CreateBomDto,
  CreateWorkOrderDto,
  UpdateBomDto,
  WorkOrderQueryDto,
} from './dto/manufacturing.dto';

@ApiTags('Bills of materials')
@Controller('boms')
export class BomsController {
  constructor(private readonly bomsService: BomsService) {}

  @Get()
  @Permissions('boms:read')
  @ApiOperation({ summary: 'List bills of materials' })
  findAll(@TenantId() tenantId: string, @Query() query: BomQueryDto) {
    return this.bomsService.findAll(tenantId, query);
  }

  @Get(':id')
  @Permissions('boms:read')
  @ApiOperation({ summary: 'Get a bill of materials by id' })
  findOne(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.bomsService.findOne(tenantId, id);
  }

  @Post()
  @Permissions('boms:write')
  @ApiOperation({ summary: 'Create a bill of materials' })
  create(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Body() dto: CreateBomDto,
  ) {
    return this.bomsService.create(tenantId, actorId, dto);
  }

  @Patch(':id')
  @Permissions('boms:write')
  @ApiOperation({ summary: 'Update a bill of materials' })
  update(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
    @Body() dto: UpdateBomDto,
  ) {
    return this.bomsService.update(tenantId, actorId, id, dto);
  }

  @Delete(':id')
  @Permissions('boms:delete')
  @ApiOperation({ summary: 'Delete a bill of materials' })
  remove(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
  ) {
    return this.bomsService.remove(tenantId, actorId, id);
  }
}

@ApiTags('Work orders')
@Controller('work-orders')
export class WorkOrdersController {
  constructor(private readonly workOrdersService: WorkOrdersService) {}

  @Get()
  @Permissions('work-orders:read')
  @ApiOperation({ summary: 'List work orders' })
  findAll(@TenantId() tenantId: string, @Query() query: WorkOrderQueryDto) {
    return this.workOrdersService.findAll(tenantId, query);
  }

  @Get(':id')
  @Permissions('work-orders:read')
  @ApiOperation({ summary: 'Get a work order by id' })
  findOne(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.workOrdersService.findOne(tenantId, id);
  }

  @Post()
  @Permissions('work-orders:write')
  @ApiOperation({ summary: 'Create a work order' })
  create(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Body() dto: CreateWorkOrderDto,
  ) {
    return this.workOrdersService.create(tenantId, actorId, dto);
  }

  @Post(':id/release')
  @Permissions('work-orders:write')
  @ApiOperation({ summary: 'Release a draft work order' })
  release(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
  ) {
    return this.workOrdersService.release(tenantId, actorId, id);
  }

  @Post(':id/start')
  @Permissions('work-orders:write')
  @ApiOperation({ summary: 'Start a released work order and consume components' })
  start(@TenantId() tenantId: string, @CurrentUser('id') actorId: string, @Param('id') id: string) {
    return this.workOrdersService.start(tenantId, actorId, id);
  }

  @Post(':id/complete')
  @Permissions('work-orders:write')
  @ApiOperation({ summary: 'Complete an in-progress work order' })
  complete(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
    @Body() dto: CompleteWorkOrderDto,
  ) {
    return this.workOrdersService.complete(tenantId, actorId, id, dto);
  }

  @Post(':id/cancel')
  @Permissions('work-orders:write')
  @ApiOperation({ summary: 'Cancel a work order' })
  cancel(@TenantId() tenantId: string, @CurrentUser('id') actorId: string, @Param('id') id: string) {
    return this.workOrdersService.cancel(tenantId, actorId, id);
  }
}
