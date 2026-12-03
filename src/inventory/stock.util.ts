import { Prisma, StockMovementType } from '@prisma/client';

export interface StockChangeParams {
  tenantId: string;
  productId: string;
  warehouseId: string;
  type: StockMovementType;
  /** Signed quantity: positive increases on-hand stock, negative decreases it. */
  quantity: number;
  unitCost?: number;
  referenceType?: string;
  referenceId?: string;
  reference?: string;
  note?: string;
  createdById?: string;
}

/**
 * Applies a stock change inside an existing transaction: upserts the StockItem
 * balance and writes an immutable StockMovement ledger row. Callers own the
 * transaction so inventory and the originating document commit atomically.
 */
export async function applyStockMovement(
  tx: Prisma.TransactionClient,
  params: StockChangeParams,
): Promise<void> {
  const unitCost = params.unitCost ?? 0;
  const existing = await tx.stockItem.findUnique({
    where: { productId_warehouseId: { productId: params.productId, warehouseId: params.warehouseId } },
  });

  if (!existing) {
    await tx.stockItem.create({
      data: {
        tenantId: params.tenantId,
        productId: params.productId,
        warehouseId: params.warehouseId,
        quantity: params.quantity,
        avgCost: unitCost,
      },
    });
  } else {
    await tx.stockItem.update({
      where: { id: existing.id },
      data: {
        quantity: { increment: params.quantity },
        // Simple moving average cost; only updated when stock is received.
        ...(params.quantity > 0 && unitCost > 0 ? { avgCost: unitCost } : {}),
      },
    });
  }

  await tx.stockMovement.create({
    data: {
      tenantId: params.tenantId,
      productId: params.productId,
      warehouseId: params.warehouseId,
      type: params.type,
      quantity: params.quantity,
      unitCost,
      referenceType: params.referenceType,
      referenceId: params.referenceId,
      reference: params.reference,
      note: params.note,
      createdById: params.createdById,
    },
  });
}
