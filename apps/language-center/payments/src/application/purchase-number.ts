import { ConflictException } from '@nestjs/common';

import type { PaymentsPrismaService } from '../infrastructure/persistence/payments-prisma.service.js';

export const nextPurchaseNumber = async (db: PaymentsPrismaService): Promise<string> => {
  const counter = await db.purchaseCounter.upsert({
    where: { id: 'purchase' },
    create: { id: 'purchase', value: 1 },
    update: { value: { increment: 1 } },
  });
  if (!Number.isInteger(counter.value) || counter.value < 1 || counter.value > 999_999_999_999) {
    throw new ConflictException('No se pudo asignar un número de pedido.');
  }
  return String(counter.value).padStart(6, '0');
};
