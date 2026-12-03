import { Injectable, NotFoundException } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import { PrismaService } from '@/prisma/prisma.service';

interface Party {
  heading: string;
  name: string;
  lines: string[];
}

interface LineItem {
  description: string;
  quantity: number;
  unitPrice: number;
  taxRate: number;
  amount: number;
}

interface Total {
  label: string;
  value: number;
  emphasis?: boolean;
}

interface DocumentModel {
  title: string;
  number: string;
  status: string;
  currency: string;
  party: Party;
  meta: { label: string; value: string }[];
  items: LineItem[];
  totals: Total[];
  notes?: string | null;
  company: { name: string; lines: string[] };
}

const COLORS = {
  ink: '#0f172a',
  muted: '#64748b',
  line: '#e2e8f0',
  accent: '#4f46e5',
  soft: '#f8fafc',
};

/** Renders professional A4 PDF documents (invoices, purchase orders) for download. */
@Injectable()
export class PdfService {
  constructor(private readonly prisma: PrismaService) {}

  async salesInvoice(tenantId: string, id: string): Promise<Buffer> {
    const invoice = await this.prisma.salesInvoice.findFirst({
      where: { id, tenantId },
      include: { customer: true, lines: { orderBy: { position: 'asc' } } },
    });
    if (!invoice) throw new NotFoundException('Sales invoice not found.');

    const company = await this.companyHeader(tenantId);
    const model: DocumentModel = {
      title: 'Tax Invoice',
      number: invoice.number,
      status: invoice.status,
      currency: invoice.currency,
      company,
      party: {
        heading: 'Billed to',
        name: invoice.customer.name,
        lines: [
          invoice.customer.contactName,
          invoice.customer.email,
          invoice.customer.phone,
          formatAddress(invoice.customer.address),
          invoice.customer.taxId ? `Tax ID: ${invoice.customer.taxId}` : null,
        ].filter((value): value is string => Boolean(value)),
      },
      meta: [
        { label: 'Issue date', value: formatDate(invoice.issueDate) },
        { label: 'Due date', value: formatDate(invoice.dueDate) },
        { label: 'Currency', value: invoice.currency },
      ],
      items: invoice.lines.map((line) => ({
        description: line.description,
        quantity: line.quantity.toNumber(),
        unitPrice: line.unitPrice.toNumber(),
        taxRate: line.taxRate.toNumber(),
        amount: line.lineTotal.toNumber(),
      })),
      totals: [
        { label: 'Subtotal', value: invoice.subtotal.toNumber() },
        { label: 'Tax', value: invoice.taxTotal.toNumber() },
        { label: 'Total', value: invoice.total.toNumber(), emphasis: true },
        { label: 'Amount paid', value: invoice.amountPaid.toNumber() },
        { label: 'Balance due', value: invoice.total.minus(invoice.amountPaid).toNumber(), emphasis: true },
      ],
      notes: invoice.notes,
    };
    return this.render(model);
  }

  async purchaseOrder(tenantId: string, id: string): Promise<Buffer> {
    const order = await this.prisma.purchaseOrder.findFirst({
      where: { id, tenantId },
      include: { supplier: true, lines: { orderBy: { position: 'asc' } } },
    });
    if (!order) throw new NotFoundException('Purchase order not found.');

    const company = await this.companyHeader(tenantId);
    const model: DocumentModel = {
      title: 'Purchase Order',
      number: order.number,
      status: order.status,
      currency: order.currency,
      company,
      party: {
        heading: 'Supplier',
        name: order.supplier.name,
        lines: [
          order.supplier.contactName,
          order.supplier.email,
          order.supplier.phone,
          formatAddress(order.supplier.address),
          order.supplier.taxId ? `Tax ID: ${order.supplier.taxId}` : null,
        ].filter((value): value is string => Boolean(value)),
      },
      meta: [
        { label: 'Order date', value: formatDate(order.orderDate) },
        { label: 'Expected', value: order.expectedDate ? formatDate(order.expectedDate) : '—' },
        { label: 'Currency', value: order.currency },
      ],
      items: order.lines.map((line) => ({
        description: line.description ?? 'Item',
        quantity: line.quantity.toNumber(),
        unitPrice: line.unitCost.toNumber(),
        taxRate: line.taxRate.toNumber(),
        amount: line.lineTotal.toNumber(),
      })),
      totals: [
        { label: 'Subtotal', value: order.subtotal.toNumber() },
        { label: 'Tax', value: order.taxTotal.toNumber() },
        { label: 'Total', value: order.total.toNumber(), emphasis: true },
      ],
      notes: order.notes,
    };
    return this.render(model);
  }

  private async companyHeader(tenantId: string): Promise<{ name: string; lines: string[] }> {
    const [company, tenant] = await Promise.all([
      this.prisma.company.findFirst({
        where: { tenantId, isActive: true },
        orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
      }),
      this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { name: true } }),
    ]);
    const name = company?.legalName ?? company?.name ?? tenant?.name ?? 'Company';
    const lines = [
      formatAddress(company?.address),
      company?.email,
      company?.phone,
      company?.website,
      company?.taxId ? `Tax ID: ${company.taxId}` : null,
    ].filter((value): value is string => Boolean(value));
    return { name, lines };
  }

  private render(model: DocumentModel): Promise<Buffer> {
    const doc = new PDFDocument({ size: 'A4', margin: 48, bufferPages: true });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    const done = new Promise<Buffer>((resolve) => {
      doc.on('end', () => resolve(Buffer.concat(chunks)));
    });

    const left = 48;
    const right = doc.page.width - 48;
    const contentWidth = right - left;

    // Header band
    doc.rect(0, 0, doc.page.width, 6).fill(COLORS.accent);

    doc.fillColor(COLORS.ink).font('Helvetica-Bold').fontSize(20).text(model.company.name, left, 56, {
      width: contentWidth * 0.55,
    });
    doc.font('Helvetica').fontSize(9).fillColor(COLORS.muted);
    model.company.lines.forEach((line) => doc.text(line, { width: contentWidth * 0.55 }));

    doc
      .font('Helvetica-Bold')
      .fontSize(22)
      .fillColor(COLORS.accent)
      .text(model.title.toUpperCase(), left, 56, { width: contentWidth, align: 'right' });
    doc
      .font('Helvetica')
      .fontSize(10)
      .fillColor(COLORS.muted)
      .text(model.number, { width: contentWidth, align: 'right' })
      .text(model.status, { width: contentWidth, align: 'right' });

    const metaTop = 150;
    doc
      .font('Helvetica-Bold')
      .fontSize(10)
      .fillColor(COLORS.ink)
      .text(model.party.heading, left, metaTop);
    doc.font('Helvetica-Bold').fontSize(11).fillColor(COLORS.ink).text(model.party.name, left, metaTop + 14);
    doc.font('Helvetica').fontSize(9).fillColor(COLORS.muted);
    model.party.lines.forEach((line) => doc.text(line, { width: contentWidth * 0.55 }));

    let metaY = metaTop;
    model.meta.forEach((entry) => {
      doc
        .font('Helvetica')
        .fontSize(9)
        .fillColor(COLORS.muted)
        .text(entry.label, left, metaY, { width: contentWidth, align: 'right' });
      doc
        .font('Helvetica-Bold')
        .fontSize(10)
        .fillColor(COLORS.ink)
        .text(entry.value, left, metaY + 11, { width: contentWidth, align: 'right' });
      metaY += 30;
    });

    let y = Math.max(doc.y, metaY) + 18;

    // Line item table
    const columns = [
      { label: 'Description', x: left + 8, width: contentWidth * 0.44, align: 'left' as const },
      { label: 'Qty', x: left + contentWidth * 0.52, width: contentWidth * 0.1, align: 'right' as const },
      { label: 'Unit price', x: left + contentWidth * 0.62, width: contentWidth * 0.15, align: 'right' as const },
      { label: 'Tax', x: left + contentWidth * 0.77, width: contentWidth * 0.08, align: 'right' as const },
      { label: 'Amount', x: left + contentWidth * 0.85, width: contentWidth * 0.15 - 8, align: 'right' as const },
    ];

    const drawHeader = () => {
      doc.rect(left, y, contentWidth, 22).fill(COLORS.soft);
      doc.font('Helvetica-Bold').fontSize(9).fillColor(COLORS.muted);
      columns.forEach((column) =>
        doc.text(column.label, column.x, y + 7, { width: column.width, align: column.align }),
      );
      y += 22;
    };
    drawHeader();

    doc.font('Helvetica').fontSize(9.5).fillColor(COLORS.ink);
    model.items.forEach((item, index) => {
      if (y > 700) {
        doc.addPage();
        y = 60;
        drawHeader();
        doc.font('Helvetica').fontSize(9.5).fillColor(COLORS.ink);
      }
      const rowHeight = 22;
      if (index % 2 === 1) doc.rect(left, y, contentWidth, rowHeight).fill(COLORS.soft);
      doc.fillColor(COLORS.ink).font('Helvetica').fontSize(9.5);
      doc.text(item.description, columns[0].x, y + 7, { width: columns[0].width, align: 'left' });
      doc.text(formatQty(item.quantity), columns[1].x, y + 7, { width: columns[1].width, align: 'right' });
      doc.text(money(item.unitPrice, model.currency), columns[2].x, y + 7, {
        width: columns[2].width,
        align: 'right',
      });
      doc.text(`${item.taxRate}%`, columns[3].x, y + 7, { width: columns[3].width, align: 'right' });
      doc.text(money(item.amount, model.currency), columns[4].x, y + 7, {
        width: columns[4].width,
        align: 'right',
      });
      y += rowHeight;
    });

    doc
      .moveTo(left, y)
      .lineTo(right, y)
      .strokeColor(COLORS.line)
      .lineWidth(1)
      .stroke();
    y += 12;

    // Totals
    const totalsWidth = contentWidth * 0.42;
    const totalsX = right - totalsWidth;
    model.totals.forEach((total) => {
      doc
        .font(total.emphasis ? 'Helvetica-Bold' : 'Helvetica')
        .fontSize(total.emphasis ? 11 : 9.5)
        .fillColor(total.emphasis ? COLORS.ink : COLORS.muted)
        .text(total.label, totalsX, y, { width: totalsWidth * 0.5, align: 'left' });
      doc
        .font(total.emphasis ? 'Helvetica-Bold' : 'Helvetica')
        .fontSize(total.emphasis ? 11 : 9.5)
        .fillColor(total.emphasis ? COLORS.ink : COLORS.muted)
        .text(money(total.value, model.currency), totalsX + totalsWidth * 0.5, y, {
          width: totalsWidth * 0.5,
          align: 'right',
        });
      y += total.emphasis ? 22 : 16;
    });

    if (model.notes) {
      y += 16;
      doc.font('Helvetica-Bold').fontSize(9).fillColor(COLORS.ink).text('Notes', left, y);
      doc.font('Helvetica').fontSize(9).fillColor(COLORS.muted).text(model.notes, left, y + 14, {
        width: contentWidth * 0.6,
      });
    }

    // Footer
    const footerY = doc.page.height - 60;
    doc
      .font('Helvetica')
      .fontSize(8)
      .fillColor(COLORS.muted)
      .text(
        `Generated by ${model.company.name} • ${model.number} • ${formatDate(new Date())}`,
        left,
        footerY,
        { width: contentWidth, align: 'center' },
      );

    doc.end();
    return done;
  }
}

function money(value: number, currency: string): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(value || 0);
}

function formatQty(value: number): string {
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 }).format(value || 0);
}

function formatDate(value: Date): string {
  return new Intl.DateTimeFormat('en-US', { dateStyle: 'medium' }).format(value);
}

function formatAddress(address: unknown): string | null {
  if (!address || typeof address !== 'object') return null;
  const record = address as Record<string, unknown>;
  const parts = ['line1', 'line2', 'city', 'state', 'postalCode', 'country']
    .map((key) => record[key])
    .filter((value): value is string => typeof value === 'string' && value.length > 0);
  return parts.length ? parts.join(', ') : null;
}
