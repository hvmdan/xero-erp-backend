import golden from '../../test/fixtures/financial-golden.json';
import { ReportsService } from './reports.service';

interface StockItemRow {
  quantity: number;
  avgCost: number | null;
  product: { id: string; sku: string; name: string; costPrice: number };
  warehouse: { id: string; code: string; name: string };
}

interface ValuationItem {
  quantity: number;
  unitCost: number;
  value: number;
}

function buildService(stockItems: StockItemRow[]) {
  const prisma = { stockItem: { findMany: jest.fn(async () => stockItems) } };
  const service = new ReportsService(
    prisma as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
  );
  const computeInventoryValuation = (
    tenantId: string,
  ): Promise<{ totalValue: number; items: ValuationItem[] }> =>
    (
      service as unknown as {
        computeInventoryValuation: (t: string) => Promise<{ totalValue: number; items: ValuationItem[] }>;
      }
    ).computeInventoryValuation(tenantId);
  return { service, prisma, computeInventoryValuation };
}

/**
 * Golden-file tests for inventory valuation. Expected values come from
 * test/fixtures/financial-golden.json and encode the moving-average costing rule:
 * use the stock item's average cost, falling back to the product cost price.
 */
describe('ReportsService financial golden values', () => {
  const goldenStock = golden.inventoryValuation.stock;

  const toRows = (): StockItemRow[] =>
    goldenStock.map((item, index) => ({
      quantity: item.quantity,
      avgCost: item.avgCost,
      product: { id: `prod-${index}`, sku: item.sku, name: item.sku, costPrice: item.costPrice },
      warehouse: { id: `wh-${index}`, code: `W${index}`, name: `Warehouse ${index}` },
    }));

  it('values stock at moving-average cost with the golden totals', async () => {
    const { computeInventoryValuation } = buildService(toRows());
    const result = await computeInventoryValuation('tenant-1');

    expect(result.items.map((item) => item.unitCost)).toEqual(golden.inventoryValuation.expected.unitCosts);
    expect(result.items.map((item) => item.value)).toEqual(golden.inventoryValuation.expected.values);
    expect(result.totalValue).toBe(golden.inventoryValuation.expected.totalValue);
  });

  it('falls back to the product cost price when the average cost is zero or unset', async () => {
    const { computeInventoryValuation } = buildService([
      {
        quantity: 4,
        avgCost: null,
        product: { id: 'p', sku: 'SKU-X', name: 'Fallback', costPrice: 7.25 },
        warehouse: { id: 'w', code: 'W', name: 'Warehouse' },
      },
    ]);
    const result = await computeInventoryValuation('tenant-1');

    expect(result.items[0]).toMatchObject({ unitCost: 7.25, value: 29 });
    expect(result.totalValue).toBe(29);
  });

  it('queries only the requested tenant', async () => {
    const { prisma, computeInventoryValuation } = buildService(toRows());
    await computeInventoryValuation('tenant-42');

    expect(prisma.stockItem.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tenantId: 'tenant-42' } }),
    );
  });
});
