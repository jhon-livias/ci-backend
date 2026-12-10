import { formatSoles } from '../../../../../libs/contracts/src/payment-catalog.js';
import { InvoiceStatus, StudentPaymentConcept, StudentPaymentStatus } from '../infrastructure/persistence/generated/client.js';

export const presentStudentPayment = (row: {
  id: string;
  correlative: string;
  purchaseNumber: string;
  createdAt: Date;
  amountCents: number;
  detail: string;
  concept: StudentPaymentConcept;
  status: StudentPaymentStatus;
  invoiceStatus: InvoiceStatus;
  invoiceSeries: string | null;
  invoiceNumber: number | null;
  invoicePdfUrl: string | null;
}) => ({
  id: row.id,
  correlative: row.correlative,
  purchaseNumber: row.purchaseNumber,
  createdAt: row.createdAt.toISOString(),
  amountCents: row.amountCents,
  amount: formatSoles(row.amountCents),
  detail: row.detail,
  concept: row.concept,
  status: row.status,
  statusLabel: row.status === StudentPaymentStatus.CONFIRMED ? 'Pagado' : row.status === StudentPaymentStatus.FAILED ? 'Fallido' : 'Pendiente de pasarela',
  invoiceStatus: row.invoiceStatus,
  invoiceSeries: row.invoiceSeries,
  invoiceNumber: row.invoiceNumber,
  invoicePdfUrl: row.invoicePdfUrl && row.invoicePdfUrl.startsWith('https://') ? row.invoicePdfUrl : null,
});
