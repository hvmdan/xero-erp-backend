import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Permissions } from '@/common/decorators/access.decorator';
import { CurrentUser, TenantId } from '@/common/decorators/current-user.decorator';
import { SalesService } from './sales.service';
import {
  CreateCustomerPaymentDto,
  CreateDeliveryDto,
  CreateSalesInvoiceDto,
  CreateSalesOrderDto,
  CustomerPaymentQueryDto,
  DeliveryQueryDto,
  PostDeliveryDto,
  SalesInvoiceQueryDto,
  SalesOrderQueryDto,
  UpdateSalesOrderDto,
} from './dto/sales.dto';

@ApiTags('Sales Orders')
@Controller('sales-orders')
export class SalesOrdersController {
  constructor(private readonly salesService: SalesService) {}

  @Get()
  @Permissions('sales-orders:read')
  @ApiOperation({ summary: 'List sales orders' })
  findAll(@TenantId() tenantId: string, @Query() query: SalesOrderQueryDto) {
    return this.salesService.findAllSalesOrders(tenantId, query);
  }

  @Get(':id')
  @Permissions('sales-orders:read')
  @ApiOperation({ summary: 'Get a sales order by id' })
  findOne(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.salesService.findOneSalesOrder(tenantId, id);
  }

  @Post()
  @Permissions('sales-orders:write')
  @ApiOperation({ summary: 'Create a sales order' })
  create(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Body() dto: CreateSalesOrderDto,
  ) {
    return this.salesService.createSalesOrder(tenantId, actorId, dto);
  }

  @Patch(':id')
  @Permissions('sales-orders:write')
  @ApiOperation({ summary: 'Update a draft sales order' })
  update(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
    @Body() dto: UpdateSalesOrderDto,
  ) {
    return this.salesService.updateSalesOrder(tenantId, actorId, id, dto);
  }

  @Post(':id/confirm')
  @Permissions('sales-orders:write')
  @ApiOperation({ summary: 'Confirm a draft sales order' })
  confirm(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
  ) {
    return this.salesService.confirmSalesOrder(tenantId, actorId, id);
  }

  @Post(':id/cancel')
  @Permissions('sales-orders:write')
  @ApiOperation({ summary: 'Cancel a sales order' })
  cancel(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
  ) {
    return this.salesService.cancelSalesOrder(tenantId, actorId, id);
  }

  @Delete(':id')
  @Permissions('sales-orders:delete')
  @ApiOperation({ summary: 'Delete a draft sales order' })
  remove(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
  ) {
    return this.salesService.removeSalesOrder(tenantId, actorId, id);
  }
}

@ApiTags('Deliveries')
@Controller('deliveries')
export class DeliveriesController {
  constructor(private readonly salesService: SalesService) {}

  @Get()
  @Permissions('deliveries:read')
  @ApiOperation({ summary: 'List deliveries' })
  findAll(@TenantId() tenantId: string, @Query() query: DeliveryQueryDto) {
    return this.salesService.findAllDeliveries(tenantId, query);
  }

  @Get(':id')
  @Permissions('deliveries:read')
  @ApiOperation({ summary: 'Get a delivery by id' })
  findOne(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.salesService.findOneDelivery(tenantId, id);
  }

  @Post()
  @Permissions('deliveries:write')
  @ApiOperation({ summary: 'Create a delivery' })
  create(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Body() dto: CreateDeliveryDto,
  ) {
    return this.salesService.createDelivery(tenantId, actorId, dto);
  }

  @Post(':id/post')
  @Permissions('deliveries:write')
  @ApiOperation({ summary: 'Post a draft delivery (issues stock)' })
  post(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
    @Body() dto: PostDeliveryDto,
  ) {
    return this.salesService.postDelivery(tenantId, actorId, id, dto);
  }
}

@ApiTags('Sales Invoices')
@Controller('sales-invoices')
export class SalesInvoicesController {
  constructor(private readonly salesService: SalesService) {}

  @Get()
  @Permissions('invoices:read')
  @ApiOperation({ summary: 'List sales invoices' })
  findAll(@TenantId() tenantId: string, @Query() query: SalesInvoiceQueryDto) {
    return this.salesService.findAllSalesInvoices(tenantId, query);
  }

  @Get(':id')
  @Permissions('invoices:read')
  @ApiOperation({ summary: 'Get a sales invoice by id' })
  findOne(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.salesService.findOneSalesInvoice(tenantId, id);
  }

  @Post()
  @Permissions('invoices:write')
  @ApiOperation({ summary: 'Create (issue) a sales invoice' })
  create(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Body() dto: CreateSalesInvoiceDto,
  ) {
    return this.salesService.createSalesInvoice(tenantId, actorId, dto);
  }

  @Post(':id/void')
  @Permissions('invoices:write')
  @ApiOperation({ summary: 'Void a sales invoice' })
  voidInvoice(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
  ) {
    return this.salesService.voidSalesInvoice(tenantId, actorId, id);
  }
}

@ApiTags('Customer Payments')
@Controller('customer-payments')
export class CustomerPaymentsController {
  constructor(private readonly salesService: SalesService) {}

  @Get()
  @Permissions('payments:read')
  @ApiOperation({ summary: 'List customer payments' })
  findAll(@TenantId() tenantId: string, @Query() query: CustomerPaymentQueryDto) {
    return this.salesService.findAllCustomerPayments(tenantId, query);
  }

  @Post()
  @Permissions('payments:write')
  @ApiOperation({ summary: 'Record a customer payment' })
  create(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Body() dto: CreateCustomerPaymentDto,
  ) {
    return this.salesService.createCustomerPayment(tenantId, actorId, dto);
  }
}
