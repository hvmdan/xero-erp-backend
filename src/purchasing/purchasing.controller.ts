import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Permissions } from '@/common/decorators/access.decorator';
import { CurrentUser, TenantId } from '@/common/decorators/current-user.decorator';
import { PurchasingService } from './purchasing.service';
import {
  CreateGoodsReceiptDto,
  CreatePurchaseInvoiceDto,
  CreatePurchaseOrderDto,
  CreateSupplierPaymentDto,
  GoodsReceiptQueryDto,
  PurchaseInvoiceQueryDto,
  PurchaseOrderQueryDto,
  SupplierPaymentQueryDto,
  UpdatePurchaseOrderDto,
} from './dto/purchasing.dto';

@ApiTags('Purchase Orders')
@Controller('purchase-orders')
export class PurchaseOrdersController {
  constructor(private readonly purchasingService: PurchasingService) {}

  @Get()
  @Permissions('purchase-orders:read')
  @ApiOperation({ summary: 'List purchase orders' })
  findAll(@TenantId() tenantId: string, @Query() query: PurchaseOrderQueryDto) {
    return this.purchasingService.findAllPurchaseOrders(tenantId, query);
  }

  @Get(':id')
  @Permissions('purchase-orders:read')
  @ApiOperation({ summary: 'Get a purchase order by id' })
  findOne(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.purchasingService.findOnePurchaseOrder(tenantId, id);
  }

  @Post()
  @Permissions('purchase-orders:write')
  @ApiOperation({ summary: 'Create a purchase order' })
  create(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Body() dto: CreatePurchaseOrderDto,
  ) {
    return this.purchasingService.createPurchaseOrder(tenantId, actorId, dto);
  }

  @Patch(':id')
  @Permissions('purchase-orders:write')
  @ApiOperation({ summary: 'Update a draft purchase order' })
  update(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
    @Body() dto: UpdatePurchaseOrderDto,
  ) {
    return this.purchasingService.updatePurchaseOrder(tenantId, actorId, id, dto);
  }

  @Post(':id/confirm')
  @Permissions('purchase-orders:write')
  @ApiOperation({ summary: 'Confirm a draft purchase order' })
  confirm(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
  ) {
    return this.purchasingService.confirmPurchaseOrder(tenantId, actorId, id);
  }

  @Post(':id/cancel')
  @Permissions('purchase-orders:write')
  @ApiOperation({ summary: 'Cancel a purchase order' })
  cancel(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
  ) {
    return this.purchasingService.cancelPurchaseOrder(tenantId, actorId, id);
  }

  @Delete(':id')
  @Permissions('purchase-orders:delete')
  @ApiOperation({ summary: 'Delete a draft purchase order' })
  remove(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
  ) {
    return this.purchasingService.removePurchaseOrder(tenantId, actorId, id);
  }
}

@ApiTags('Goods Receipts')
@Controller('goods-receipts')
export class GoodsReceiptsController {
  constructor(private readonly purchasingService: PurchasingService) {}

  @Get()
  @Permissions('goods-receipts:read')
  @ApiOperation({ summary: 'List goods receipts' })
  findAll(@TenantId() tenantId: string, @Query() query: GoodsReceiptQueryDto) {
    return this.purchasingService.findAllGoodsReceipts(tenantId, query);
  }

  @Get(':id')
  @Permissions('goods-receipts:read')
  @ApiOperation({ summary: 'Get a goods receipt by id' })
  findOne(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.purchasingService.findOneGoodsReceipt(tenantId, id);
  }

  @Post()
  @Permissions('goods-receipts:write')
  @ApiOperation({ summary: 'Create a goods receipt' })
  create(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Body() dto: CreateGoodsReceiptDto,
  ) {
    return this.purchasingService.createGoodsReceipt(tenantId, actorId, dto);
  }

  @Post(':id/post')
  @Permissions('goods-receipts:write')
  @ApiOperation({ summary: 'Post a draft goods receipt (receives stock)' })
  post(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
  ) {
    return this.purchasingService.postGoodsReceipt(tenantId, actorId, id);
  }
}

@ApiTags('Purchase Invoices')
@Controller('purchase-invoices')
export class PurchaseInvoicesController {
  constructor(private readonly purchasingService: PurchasingService) {}

  @Get()
  @Permissions('purchase-invoices:read')
  @ApiOperation({ summary: 'List purchase invoices' })
  findAll(@TenantId() tenantId: string, @Query() query: PurchaseInvoiceQueryDto) {
    return this.purchasingService.findAllPurchaseInvoices(tenantId, query);
  }

  @Get(':id')
  @Permissions('purchase-invoices:read')
  @ApiOperation({ summary: 'Get a purchase invoice by id' })
  findOne(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.purchasingService.findOnePurchaseInvoice(tenantId, id);
  }

  @Post()
  @Permissions('purchase-invoices:write')
  @ApiOperation({ summary: 'Create (issue) a purchase invoice' })
  create(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Body() dto: CreatePurchaseInvoiceDto,
  ) {
    return this.purchasingService.createPurchaseInvoice(tenantId, actorId, dto);
  }

  @Post(':id/void')
  @Permissions('purchase-invoices:write')
  @ApiOperation({ summary: 'Void a purchase invoice' })
  voidInvoice(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
  ) {
    return this.purchasingService.voidPurchaseInvoice(tenantId, actorId, id);
  }
}

@ApiTags('Supplier Payments')
@Controller('supplier-payments')
export class SupplierPaymentsController {
  constructor(private readonly purchasingService: PurchasingService) {}

  @Get()
  @Permissions('supplier-payments:read')
  @ApiOperation({ summary: 'List supplier payments' })
  findAll(@TenantId() tenantId: string, @Query() query: SupplierPaymentQueryDto) {
    return this.purchasingService.findAllSupplierPayments(tenantId, query);
  }

  @Post()
  @Permissions('supplier-payments:write')
  @ApiOperation({ summary: 'Record a supplier payment' })
  create(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Body() dto: CreateSupplierPaymentDto,
  ) {
    return this.purchasingService.createSupplierPayment(tenantId, actorId, dto);
  }
}
