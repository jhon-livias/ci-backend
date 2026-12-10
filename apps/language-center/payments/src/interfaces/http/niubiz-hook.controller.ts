import { Controller, Header, Post, Req, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { timingSafeEqual } from 'node:crypto';
import type { FastifyRequest } from 'fastify';

import { PaymentCheckoutService } from '../../application/payment-checkout.service.js';

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

@Controller('payments/hooks')
export class NiubizHookController {
  constructor(private readonly checkout: PaymentCheckoutService) {}

  @Post('niubiz')
  @Header('Cache-Control', 'no-store')
  receive(@Req() request: FastifyRequest) {
    const expected = process.env.NIUBIZ_WEBHOOK_SECRET?.trim() ?? '';
    const supplied = request.headers['x-niubiz-token'];
    if (expected.length < 32 || typeof supplied !== 'string') throw new ServiceUnavailableException();
    const left = Buffer.from(expected);
    const right = Buffer.from(supplied);
    if (left.length !== right.length || !timingSafeEqual(left, right)) throw new UnauthorizedException();
    const body = request.body;
    const purchaseNumber = isRecord(body) && typeof body['purchaseNumber'] === 'string' ? body['purchaseNumber'] : '';
    const transactionToken = isRecord(body) && typeof body['transactionToken'] === 'string' ? body['transactionToken'] : '';
    return this.checkout.authorize(purchaseNumber, transactionToken);
  }
}
