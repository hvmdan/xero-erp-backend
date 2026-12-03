import golden from '../../test/fixtures/financial-golden.json';
import { SalesService } from './sales.service';

interface ComputedLine {
  lineTotal: number;
  taxAmount: number;
  taxRate: number;
  discount: number;
  position: number;
}

interface ComputedTotals {
  lines: ComputedLine[];
  subtotal: number;
  taxTotal: number;
  total: number;
}

/**
 * Golden-file tests for the sales money math. The expected values live in
 * test/fixtures/financial-golden.json; a change there is a change to invoicing
 * totals and must be reviewed deliberately.
 */
describe('SalesService financial golden values', () => {
  const service = new SalesService({} as never, {} as never, {} as never);
  const computeOrderLines = (lines: unknown[]): ComputedTotals =>
    (service as unknown as { computeOrderLines: (l: unknown[]) => ComputedTotals }).computeOrderLines(
      lines,
    );
  const computeInvoiceLines = (lines: unknown[]): ComputedTotals =>
    (
      service as unknown as { computeInvoiceLines: (l: unknown[]) => ComputedTotals }
    ).computeInvoiceLines(lines);

  describe('sales order lines', () => {
    const { lines, expected } = golden.salesOrder;

    it('produces the golden line totals, taxes and document totals', () => {
      const result = computeOrderLines(lines);
      expect(result.lines.map((line) => line.lineTotal)).toEqual(expected.lineTotals);
      expect(result.lines.map((line) => line.taxAmount)).toEqual(expected.lineTaxes);
      expect(result.subtotal).toBe(expected.subtotal);
      expect(result.taxTotal).toBe(expected.taxTotal);
      expect(result.total).toBe(expected.total);
    });

    it('numbers the lines by their position in the document', () => {
      const result = computeOrderLines(lines);
      expect(result.lines.map((line) => line.position)).toEqual([0, 1]);
    });

    it('treats a missing discount and tax rate as zero', () => {
      const result = computeOrderLines([
        { productId: 'prod-3', description: 'Plain', quantity: 2, unitPrice: 10 },
      ]);
      expect(result.lines[0]).toMatchObject({ discount: 0, taxRate: 0, lineTotal: 20, taxAmount: 0 });
      expect(result.total).toBe(20);
    });
  });

  describe('sales invoice lines', () => {
    const { lines, expected } = golden.salesInvoice;

    it('produces the golden line totals, taxes and document totals', () => {
      const result = computeInvoiceLines(lines);
      expect(result.lines.map((line) => line.lineTotal)).toEqual(expected.lineTotals);
      expect(result.lines.map((line) => line.taxAmount)).toEqual(expected.lineTaxes);
      expect(result.subtotal).toBe(expected.subtotal);
      expect(result.taxTotal).toBe(expected.taxTotal);
      expect(result.total).toBe(expected.total);
    });

    it('invoices never carry a discount', () => {
      const result = computeInvoiceLines(lines);
      expect(result.lines.every((line) => line.discount === 0)).toBe(true);
    });
  });
});
