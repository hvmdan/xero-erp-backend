import { Body, Controller, Get, Param, ParseEnumPipe, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Permissions } from '@/common/decorators/access.decorator';
import { TenantId } from '@/common/decorators/current-user.decorator';
import { ReportsService } from './reports.service';
import { REPORT_TYPES, ReportExportDto, ReportRangeQueryDto, ReportType } from './dto/reports.dto';

@ApiTags('Reports')
@Controller('reports')
@Permissions('reports:read')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get('sales')
  @ApiOperation({ summary: 'Sales totals and daily series for a date range' })
  sales(@TenantId() tenantId: string, @Query() query: ReportRangeQueryDto) {
    return this.reportsService.sales(tenantId, query);
  }

  @Get('purchases')
  @ApiOperation({ summary: 'Purchase totals and daily series for a date range' })
  purchases(@TenantId() tenantId: string, @Query() query: ReportRangeQueryDto) {
    return this.reportsService.purchases(tenantId, query);
  }

  @Get('top-products')
  @ApiOperation({ summary: 'Best-selling products by revenue' })
  topProducts(@TenantId() tenantId: string, @Query() query: ReportRangeQueryDto) {
    return this.reportsService.topProducts(tenantId, query);
  }

  @Get('inventory-valuation')
  @ApiOperation({ summary: 'On-hand stock valuation by product and warehouse' })
  inventoryValuation(@TenantId() tenantId: string) {
    return this.reportsService.inventoryValuation(tenantId);
  }

  @Get('low-stock')
  @ApiOperation({ summary: 'Products at or below their reorder level' })
  lowStock(@TenantId() tenantId: string) {
    return this.reportsService.lowStock(tenantId);
  }

  @Get('profit-and-loss')
  @ApiOperation({ summary: 'Revenue, expenses and net income from posted journals' })
  profitAndLoss(@TenantId() tenantId: string, @Query() query: ReportRangeQueryDto) {
    return this.reportsService.profitAndLoss(tenantId, query);
  }

  @Post(':report/export')
  @ApiOperation({ summary: 'Queue a report export that is generated and emailed by the worker' })
  requestExport(
    @TenantId() tenantId: string,
    @Param('report', new ParseEnumPipe(REPORT_TYPES)) report: ReportType,
    @Body() body: ReportExportDto,
  ) {
    return this.reportsService.requestExport(tenantId, report, body);
  }
}
