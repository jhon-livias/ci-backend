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
  gatewayResult: string;
  gatewayCard: string;
  gatewayCurrency: string;
  gatewayTransactionAt: string;
  gatewayDeclineReason: string;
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
  receipt: row.gatewayResult === 'AUTHORIZED' || row.gatewayResult === 'DENIED'
    ? {
      outcome: row.gatewayResult === 'AUTHORIZED' ? 'APPROVED' as const : 'DENIED' as const,
      purchaseNumber: row.purchaseNumber,
      card: row.gatewayCard,
      amount: formatSoles(row.amountCents),
      currency: row.gatewayCurrency || 'PEN',
      transactionAt: row.gatewayTransactionAt,
      declineReason: row.gatewayDeclineReason,
    }
    : null,
});
