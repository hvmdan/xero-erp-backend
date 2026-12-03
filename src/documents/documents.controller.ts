import { Controller, Get, Param, StreamableFile } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Permissions } from '@/common/decorators/access.decorator';
import { TenantId } from '@/common/decorators/current-user.decorator';
import { PdfService } from './pdf.service';

@ApiTags('Documents')
@Controller('documents')
export class DocumentsController {
  constructor(private readonly pdf: PdfService) {}

  @Get('sales-invoices/:id/pdf')
  @Permissions('invoices:read')
  @ApiOperation({ summary: 'Download a sales invoice as a PDF' })
  async salesInvoice(@TenantId() tenantId: string, @Param('id') id: string): Promise<StreamableFile> {
    const buffer = await this.pdf.salesInvoice(tenantId, id);
    return new StreamableFile(buffer, {
      type: 'application/pdf',
      disposition: `attachment; filename="invoice-${id}.pdf"`,
      length: buffer.length,
    });
  }

  @Get('purchase-orders/:id/pdf')
  @Permissions('purchase-orders:read')
  @ApiOperation({ summary: 'Download a purchase order as a PDF' })
  async purchaseOrder(@TenantId() tenantId: string, @Param('id') id: string): Promise<StreamableFile> {
    const buffer = await this.pdf.purchaseOrder(tenantId, id);
    return new StreamableFile(buffer, {
      type: 'application/pdf',
      disposition: `attachment; filename="purchase-order-${id}.pdf"`,
      length: buffer.length,
    });
  }
}
