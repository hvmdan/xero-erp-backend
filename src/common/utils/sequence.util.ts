import { PrismaService } from '@/prisma/prisma.service';

export type DocumentEntity =
  | 'salesOrder'
  | 'delivery'
  | 'salesInvoice'
  | 'customerPayment'
  | 'purchaseOrder'
  | 'goodsReceipt'
  | 'purchaseInvoice'
  | 'supplierPayment'
  | 'journalEntry'
  | 'expense'
  | 'workOrder'
  | 'payrollRun';

/**
 * Sequential, human-readable document numbers scoped per tenant, e.g. SO-00001.
 * Uniqueness is still enforced by the database @@unique([tenantId, number]).
 */
export async function nextDocumentNumber(
  prisma: PrismaService,
  tenantId: string,
  entity: DocumentEntity,
  prefix: string,
): Promise<string> {
  const delegate = (prisma as unknown as Record<string, { count: (args: unknown) => Promise<number> }>)[
    entity
  ];
  const count = await delegate.count({ where: { tenantId } });
  return `${prefix}-${String(count + 1).padStart(5, '0')}`;
}
