import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Permissions } from '@/common/decorators/access.decorator';
import { CurrentUser, TenantId } from '@/common/decorators/current-user.decorator';
import { PartnersService } from './partners.service';
import {
  CreateCustomerDto,
  CreateSupplierDto,
  CustomerQueryDto,
  SupplierQueryDto,
  UpdateCustomerDto,
  UpdateSupplierDto,
} from './dto/partners.dto';

@ApiTags('Customers')
@Controller('customers')
export class CustomersController {
  constructor(private readonly partnersService: PartnersService) {}

  @Get()
  @Permissions('customers:read')
  @ApiOperation({ summary: 'List customers' })
  findAll(@TenantId() tenantId: string, @Query() query: CustomerQueryDto) {
    return this.partnersService.findAllCustomers(tenantId, query);
  }

  @Get(':id')
  @Permissions('customers:read')
  @ApiOperation({ summary: 'Get a customer by id' })
  findOne(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.partnersService.findCustomer(tenantId, id);
  }

  @Post()
  @Permissions('customers:write')
  @ApiOperation({ summary: 'Create a customer' })
  create(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Body() dto: CreateCustomerDto,
  ) {
    return this.partnersService.createCustomer(tenantId, actorId, dto);
  }

  @Patch(':id')
  @Permissions('customers:write')
  @ApiOperation({ summary: 'Update a customer' })
  update(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
    @Body() dto: UpdateCustomerDto,
  ) {
    return this.partnersService.updateCustomer(tenantId, actorId, id, dto);
  }

  @Delete(':id')
  @Permissions('customers:delete')
  @ApiOperation({ summary: 'Delete a customer' })
  remove(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
  ) {
    return this.partnersService.removeCustomer(tenantId, actorId, id);
  }
}

@ApiTags('Suppliers')
@Controller('suppliers')
export class SuppliersController {
  constructor(private readonly partnersService: PartnersService) {}

  @Get()
  @Permissions('suppliers:read')
  @ApiOperation({ summary: 'List suppliers' })
  findAll(@TenantId() tenantId: string, @Query() query: SupplierQueryDto) {
    return this.partnersService.findAllSuppliers(tenantId, query);
  }

  @Get(':id')
  @Permissions('suppliers:read')
  @ApiOperation({ summary: 'Get a supplier by id' })
  findOne(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.partnersService.findSupplier(tenantId, id);
  }

  @Post()
  @Permissions('suppliers:write')
  @ApiOperation({ summary: 'Create a supplier' })
  create(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Body() dto: CreateSupplierDto,
  ) {
    return this.partnersService.createSupplier(tenantId, actorId, dto);
  }

  @Patch(':id')
  @Permissions('suppliers:write')
  @ApiOperation({ summary: 'Update a supplier' })
  update(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
    @Body() dto: UpdateSupplierDto,
  ) {
    return this.partnersService.updateSupplier(tenantId, actorId, id, dto);
  }

  @Delete(':id')
  @Permissions('suppliers:delete')
  @ApiOperation({ summary: 'Delete a supplier' })
  remove(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
  ) {
    return this.partnersService.removeSupplier(tenantId, actorId, id);
  }
}
