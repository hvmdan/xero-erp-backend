import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Permissions } from '@/common/decorators/access.decorator';
import { CurrentUser, TenantId } from '@/common/decorators/current-user.decorator';
import { InventoryService } from './inventory.service';
import {
  AdjustmentQueryDto,
  CreateAdjustmentDto,
  CreateWarehouseDto,
  MovementQueryDto,
  StockQueryDto,
  UpdateWarehouseDto,
  WarehouseQueryDto,
} from './dto/inventory.dto';

@ApiTags('Warehouses')
@Controller('warehouses')
export class WarehousesController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Get()
  @Permissions('warehouses:read')
  @ApiOperation({ summary: 'List warehouses' })
  findAll(@TenantId() tenantId: string, @Query() query: WarehouseQueryDto) {
    return this.inventoryService.findAllWarehouses(tenantId, query);
  }

  @Get(':id')
  @Permissions('warehouses:read')
  @ApiOperation({ summary: 'Get a warehouse by id' })
  findOne(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.inventoryService.findWarehouse(tenantId, id);
  }

  @Post()
  @Permissions('warehouses:write')
  @ApiOperation({ summary: 'Create a warehouse' })
  create(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Body() dto: CreateWarehouseDto,
  ) {
    return this.inventoryService.createWarehouse(tenantId, actorId, dto);
  }

  @Patch(':id')
  @Permissions('warehouses:write')
  @ApiOperation({ summary: 'Update a warehouse' })
  update(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
    @Body() dto: UpdateWarehouseDto,
  ) {
    return this.inventoryService.updateWarehouse(tenantId, actorId, id, dto);
  }

  @Delete(':id')
  @Permissions('warehouses:delete')
  @ApiOperation({ summary: 'Delete a warehouse' })
  remove(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
  ) {
    return this.inventoryService.removeWarehouse(tenantId, actorId, id);
  }
}

@ApiTags('Stock')
@Controller('stock')
export class StockController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Get()
  @Permissions('inventory:read')
  @ApiOperation({ summary: 'List stock balances across warehouses' })
  findAll(@TenantId() tenantId: string, @Query() query: StockQueryDto) {
    return this.inventoryService.findAllStock(tenantId, query);
  }

  @Get('movements')
  @Permissions('inventory:read')
  @ApiOperation({ summary: 'List stock movement ledger entries' })
  findMovements(@TenantId() tenantId: string, @Query() query: MovementQueryDto) {
    return this.inventoryService.findStockMovements(tenantId, query);
  }

  @Get('summary')
  @Permissions('inventory:read')
  @ApiOperation({ summary: 'Total stock quantity per product across warehouses' })
  summary(@TenantId() tenantId: string) {
    return this.inventoryService.getStockSummary(tenantId);
  }
}

@ApiTags('Inventory Adjustments')
@Controller('inventory-adjustments')
export class InventoryAdjustmentsController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Get()
  @Permissions('inventory:read')
  @ApiOperation({ summary: 'List inventory adjustments' })
  findAll(@TenantId() tenantId: string, @Query() query: AdjustmentQueryDto) {
    return this.inventoryService.findAllAdjustments(tenantId, query);
  }

  @Post()
  @Permissions('inventory:write')
  @ApiOperation({ summary: 'Create an inventory adjustment' })
  create(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Body() dto: CreateAdjustmentDto,
  ) {
    return this.inventoryService.createAdjustment(tenantId, actorId, dto);
  }
}
