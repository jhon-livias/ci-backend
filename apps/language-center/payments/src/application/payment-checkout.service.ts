import { BadRequestException, ConflictException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';

import { internalSecretForUpstream } from '../../../../../libs/common/src/internal-secret.js';
import { formatSoles } from '../../../../../libs/contracts/src/payment-catalog.js';
import { limaCalendar } from '../../../../../libs/contracts/src/lima-calendar.js';
import { NiubizGateway } from '../infrastructure/niubiz/niubiz-gateway.js';
import { NubefactInvoicing } from '../infrastructure/nubefact/nubefact-invoicing.js';
import { PaymentsPrismaService } from '../infrastructure/persistence/payments-prisma.service.js';
import { InvoiceStatus, StudentPaymentStatus } from '../infrastructure/persistence/generated/client.js';
import { presentStudentPayment } from './present-student-payment.js';

const DNI = /^\d{8}$/u;
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,80}$/u;
const ADDRESS = /^[^<>]{5,240}$/u;
const IP = /^[0-9a-fA-F:.]{3,64}$/u;
const TOKEN = /^[A-Za-z0-9_-]{8,128}$/u;

@Injectable()
export class PaymentCheckoutService {
  constructor(
    private readonly db: PaymentsPrismaService,
    private readonly niubiz: NiubizGateway,
    private readonly nubefact: NubefactInvoicing,
  ) {}

  async start(id: string, input: { readonly studentUserId: string; readonly email: string; readonly documentNumber: string; readonly address: string; readonly clientIp: string }) {
    if (!DNI.test(input.documentNumber) || !EMAIL.test(input.email) || !ADDRESS.test(input.address.trim()) || !IP.test(input.clientIp)) {
      throw new BadRequestException('Completa tu DNI, correo y dirección antes de pagar.');
    }
    const payment = await this.owned(id, input.studentUserId);
    if (payment.status === StudentPaymentStatus.CONFIRMED) return { alreadyPaid: true as const, payment: presentStudentPayment(payment) };
    if (payment.status !== StudentPaymentStatus.PENDING) throw new ConflictException('Este pago ya no se puede retomar.');
    if (!this.niubiz.configured()) throw new ServiceUnavailableException('La pasarela de pago no está configurada.');
    await this.db.studentPayment.update({
      where: { id },
      data: { buyerDocument: input.documentNumber, buyerEmail: input.email, buyerAddress: input.address.trim() },
    });
    let sessionKey = '';
    try {
      sessionKey = await this.niubiz.openSession({
        amount: formatSoles(payment.amountCents),
        clientIp: input.clientIp,
        email: input.email,
        documentNumber: input.documentNumber,
      });
    } catch {
      throw new ServiceUnavailableException('La pasarela de pago no respondió.');
    }
    return {
      alreadyPaid: false as const,
      sessionKey,
      merchantId: this.niubiz.merchantId(),
      purchaseNumber: payment.purchaseNumber,
      amount: formatSoles(payment.amountCents),
      scriptUrl: this.niubiz.scriptUrl(),
    };
  }

  async authorize(purchaseNumber: string, transactionToken: string) {
    if (!/^\d{1,12}$/u.test(purchaseNumber) || !TOKEN.test(transactionToken)) throw new BadRequestException('El retorno de la pasarela no es válido.');
    const payment = await this.db.studentPayment.findUnique({ where: { purchaseNumber } });
    if (!payment) throw new NotFoundException();
    if (payment.status === StudentPaymentStatus.CONFIRMED) return presentStudentPayment(payment);
    if (payment.status !== StudentPaymentStatus.PENDING) throw new ConflictException('Este pago ya no admite confirmación.');
    try {
      await this.niubiz.authorize({
        tokenId: transactionToken,
        purchaseNumber,
        amountCents: payment.amountCents,
        amount: formatSoles(payment.amountCents),
      });
    } catch {
      await this.db.paymentIncident.create({
        data: {
          occurredAt: new Date(),
          studentName: payment.studentName,
          concept: payment.detail,
          error: 'Pago rechazado por la pasarela',
          status: 'PENDING',
        },
      });
      throw new BadRequestException('La pasarela no autorizó el pago.');
    }
    const updated = await this.db.studentPayment.updateMany({
      where: { id: payment.id, status: StudentPaymentStatus.PENDING },
      data: { status: StudentPaymentStatus.CONFIRMED, confirmedAt: new Date() },
    });
    if (updated.count === 0) {
      const current = await this.db.studentPayment.findUnique({ where: { id: payment.id } });
      if (current?.status === StudentPaymentStatus.CONFIRMED) return presentStudentPayment(current);
      throw new ConflictException('Este pago ya no admite confirmación.');
    }
    await this.followUp(payment.id);
    const confirmed = await this.db.studentPayment.findUnique({ where: { id: payment.id } });
    if (!confirmed) throw new NotFoundException();
    return presentStudentPayment(confirmed);
  }

  async sync(id: string, studentUserId: string) {
    const payment = await this.owned(id, studentUserId);
    if (payment.status === StudentPaymentStatus.CONFIRMED) await this.followUp(payment.id);
    const current = await this.db.studentPayment.findUnique({ where: { id } });
    if (!current) throw new NotFoundException();
    return presentStudentPayment(current);
  }

  private async owned(id: string, studentUserId: string) {
    const payment = await this.db.studentPayment.findUnique({ where: { id } });
    if (!payment || payment.studentUserId !== studentUserId) throw new NotFoundException();
    return payment;
  }

  private async followUp(id: string): Promise<void> {
    const payment = await this.db.studentPayment.findUnique({ where: { id } });
    if (!payment || payment.status !== StudentPaymentStatus.CONFIRMED) return;
    if (!payment.enrollmentNotifiedAt) {
      try {
        await this.notifyEnrollment(payment.id);
        await this.db.studentPayment.update({ where: { id }, data: { enrollmentNotifiedAt: new Date() } });
      } catch {
        // La matrícula se reintenta al consultar el pago. El cobro ya quedó confirmado.
      }
    }
    if (payment.invoiceStatus !== InvoiceStatus.ISSUED) await this.issueInvoice(payment.id);
  }

  private async notifyEnrollment(paymentId: string): Promise<void> {
    const upstream = process.env.ENROLLMENT_UPSTREAM ?? 'http://enrollment:3004';
    const secret = internalSecretForUpstream(upstream);
    if (!secret) throw new Error('enrollment secret');
    const response = await fetch(`${upstream}/api/v1/internal/enrollment/payments/confirm`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-internal-secret': secret },
      body: JSON.stringify({ paymentId }),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error('enrollment');
  }

  private async issueInvoice(id: string): Promise<void> {
    const payment = await this.db.studentPayment.findUnique({ where: { id } });
    if (!payment || payment.invoiceStatus === InvoiceStatus.ISSUED) return;
    if (!this.nubefact.configured() || !DNI.test(payment.buyerDocument)) return;
    const series = this.nubefact.series();
    const number = payment.invoiceNumber && payment.invoiceSeries === series
      ? payment.invoiceNumber
      : await this.nextInvoiceNumber(series);
    await this.db.studentPayment.update({
      where: { id },
      data: { invoiceStatus: InvoiceStatus.PENDING, invoiceSeries: series, invoiceNumber: number, invoiceError: null },
    });
    const [year, month, day] = limaCalendar().date.split('-');
    try {
      const issued = await this.nubefact.issue({
        number,
        issuedOn: `${day}-${month}-${year}`,
        documentNumber: payment.buyerDocument,
        name: payment.studentName,
        address: payment.buyerAddress,
        email: EMAIL.test(payment.buyerEmail) ? payment.buyerEmail : '',
        description: payment.detail,
        code: payment.tariffCode,
        totalCents: payment.amountCents,
      });
      await this.db.studentPayment.update({
        where: { id },
        data: {
          invoiceStatus: InvoiceStatus.ISSUED,
          invoiceSeries: issued.series,
          invoiceNumber: issued.number,
          invoicePdfUrl: issued.pdfUrl,
          invoiceExternalId: issued.externalId,
          invoiceError: null,
        },
      });
    } catch {
      await this.db.studentPayment.update({
        where: { id },
        data: { invoiceStatus: InvoiceStatus.FAILED, invoiceError: 'No se pudo emitir la boleta.' },
      });
    }
  }

  private async nextInvoiceNumber(series: string): Promise<number> {
    const row = await this.db.invoiceCounter.upsert({
      where: { series },
      create: { series, value: 1 },
      update: { value: { increment: 1 } },
    });
    return row.value;
  }
}
