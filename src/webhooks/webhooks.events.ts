/**
 * Catalogue of webhook events. Business services emit `<resource>.<verb>`
 * event types (e.g. `sales-order.created`). Endpoints may subscribe to an exact
 * name, a family prefix (`sales-order.*`) or every event (`*`).
 */
export interface WebhookEventInfo {
  name: string;
  description: string;
}

export const WEBHOOK_EVENTS: WebhookEventInfo[] = [
  { name: '*', description: 'Every domain event.' },
  { name: 'customer.created', description: 'A customer was created.' },
  { name: 'customer.updated', description: 'A customer was updated.' },
  { name: 'customer.deleted', description: 'A customer was deleted.' },
  { name: 'supplier.created', description: 'A supplier was created.' },
  { name: 'supplier.updated', description: 'A supplier was updated.' },
  { name: 'product.created', description: 'A product was created.' },
  { name: 'product.updated', description: 'A product was updated.' },
  { name: 'sales-order.created', description: 'A sales order was created.' },
  { name: 'sales-invoice.created', description: 'A sales invoice was created.' },
  { name: 'invoice.paid', description: 'A customer payment settled an invoice.' },
  { name: 'purchase-order.created', description: 'A purchase order was created.' },
  { name: 'purchase-order.received', description: 'Goods were received against a purchase order.' },
  { name: 'webhook.test', description: 'A test delivery triggered manually.' },
];
