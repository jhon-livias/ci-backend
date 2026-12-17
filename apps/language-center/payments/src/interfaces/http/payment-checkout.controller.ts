import { Body, Controller, Header, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { IsString, IsUUID, MaxLength } from 'class-validator';

import { PaymentCheckoutService } from '../../application/payment-checkout.service.js';
import { InternalPaymentsGuard } from './payment-catalog.controller.js';

class CheckoutDto {
  @IsUUID('all')
  studentUserId!: string;

  @IsString()
  @MaxLength(160)
  email!: string;

  @IsString()
  @MaxLength(15)
  documentNumber!: string;

  @IsString()
  @MaxLength(240)
  address!: string;

  @IsString()
  @MaxLength(64)
  clientIp!: string;

  @IsString()
  @MaxLength(20)
  phone!: string;

  @IsString()
  @MaxLength(10)
  registeredOn!: string;
}

class AuthorizeDto {
  @IsString()
  @MaxLength(12)
  purchaseNumber!: string;

  @IsString()
  @MaxLength(128)
  transactionToken!: string;
}

class SyncDto {
  @IsUUID('all')
  studentUserId!: string;
}

@Controller('internal/payments')
@UseGuards(InternalPaymentsGuard)
export class PaymentCheckoutController {
  constructor(private readonly checkout: PaymentCheckoutService) {}

  @Post('students/:id/checkout')
  @Header('Cache-Control', 'no-store')
  start(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CheckoutDto) {
    return this.checkout.start(id, dto);
  }

  @Post('niubiz/authorize')
  @Header('Cache-Control', 'no-store')
  authorize(@Body() dto: AuthorizeDto) {
    return this.checkout.authorize(dto.purchaseNumber, dto.transactionToken);
  }

  @Post('students/:id/sync')
  @Header('Cache-Control', 'no-store')
  sync(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SyncDto) {
    return this.checkout.sync(id, dto.studentUserId);
  }
}
