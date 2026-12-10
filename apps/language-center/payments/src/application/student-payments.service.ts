import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';

import { limaCalendar } from '../../../../../libs/contracts/src/lima-calendar.js';
import { PaymentsPrismaService } from '../infrastructure/persistence/payments-prisma.service.js';
import { StudentPaymentConcept, StudentPaymentStatus } from '../infrastructure/persistence/generated/client.js';
import { presentStudentPayment } from './present-student-payment.js';

@Injectable()
export class StudentPaymentsService {
  constructor(private readonly db: PaymentsPrismaService) {}

  async list(studentUserId: string) {
    const rows = await this.db.studentPayment.findMany({
      where: { studentUserId },
      orderBy: [{ createdAt: 'desc' }],
    });
    return { payments: rows.map(presentStudentPayment) };
  }

  async create(input: {
    readonly studentUserId: string;
    readonly studentName: string;
    readonly concept: 'ENROLLMENT' | 'PROFICIENCY';
    readonly detail: string;
    readonly tariffCode: string;
  }) {
    if (!/^[^<>]{1,200}$/u.test(input.studentName) || !/^[^<>]{1,240}$/u.test(input.detail) || !/^[A-Z][A-Z0-9_]{1,30}$/u.test(input.tariffCode)) {
      throw new BadRequestException('Revisa los datos del pago.');
    }
    const tariff = await this.db.enrollmentTariff.findUnique({ where: { code: input.tariffCode }, select: { code: true, amountCents: true } });
    if (!tariff) throw new NotFoundException('No hay una tarifa configurada para ese concepto.');
    const correlative = await this.nextCorrelative();
    const counter = await this.db.purchaseCounter.upsert({
      where: { id: 'purchase' },
      create: { id: 'purchase', value: 1 },
      update: { value: { increment: 1 } },
    });
    const created = await this.db.studentPayment.create({
      data: {
        studentUserId: input.studentUserId,
        studentName: input.studentName.trim(),
        concept: input.concept === 'PROFICIENCY' ? StudentPaymentConcept.PROFICIENCY : StudentPaymentConcept.ENROLLMENT,
        detail: input.detail.trim(),
        amountCents: tariff.amountCents,
        tariffCode: tariff.code,
        correlative,
        purchaseNumber: String(counter.value).padStart(6, '0'),
        status: StudentPaymentStatus.PENDING,
      },
    });
    return presentStudentPayment(created);
  }

  private async nextCorrelative(): Promise<string> {
    const date = limaCalendar().date.replaceAll('-', '');
    const prefix = `CI-${date}-`;
    const last = await this.db.studentPayment.findFirst({
      where: { correlative: { startsWith: prefix } },
      orderBy: { correlative: 'desc' },
      select: { correlative: true },
    });
    const sequence = last ? Number(last.correlative.slice(prefix.length)) + 1 : 1;
    return `${prefix}${String(Number.isFinite(sequence) ? sequence : 1).padStart(4, '0')}`;
  }
}
