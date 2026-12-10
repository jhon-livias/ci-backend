import { Module } from '@nestjs/common';

import { createHealthController } from '../../../../libs/common/src/index.js';
import { PaymentCatalogService } from './application/payment-catalog.service.js';
import { PaymentCheckoutService } from './application/payment-checkout.service.js';
import { StudentPaymentsService } from './application/student-payments.service.js';
import { NiubizGateway, readNiubizConfig } from './infrastructure/niubiz/niubiz-gateway.js';
import { NubefactInvoicing, readNubefactConfig } from './infrastructure/nubefact/nubefact-invoicing.js';
import { PaymentsPrismaService } from './infrastructure/persistence/payments-prisma.service.js';
import { InternalPaymentsGuard, PaymentCatalogController } from './interfaces/http/payment-catalog.controller.js';
import { PaymentCheckoutController } from './interfaces/http/payment-checkout.controller.js';
import { NiubizHookController } from './interfaces/http/niubiz-hook.controller.js';
import { StudentPaymentsController } from './interfaces/http/student-payments.controller.js';

const HealthController = createHealthController('payments');

@Module({
  controllers: [HealthController, PaymentCatalogController, StudentPaymentsController, PaymentCheckoutController, NiubizHookController],
  providers: [
    PaymentsPrismaService,
    InternalPaymentsGuard,
    PaymentCatalogService,
    StudentPaymentsService,
    PaymentCheckoutService,
    { provide: NiubizGateway, useFactory: () => new NiubizGateway(fetch, readNiubizConfig(process.env)) },
    { provide: NubefactInvoicing, useFactory: () => new NubefactInvoicing(fetch, readNubefactConfig(process.env)) },
  ],
})
export class AppModule {}
