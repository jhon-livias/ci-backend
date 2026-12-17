import { describe, expect, it } from 'vitest';

import { decideNiubizAuthorization, displayCard } from './niubiz-result.js';

describe('decideNiubizAuthorization', () => {
  const approved = {
    order: { amount: '230.00', currency: 'PEN', purchaseNumber: '000123' },
    dataMap: {
      STATUS: 'Authorized',
      ACTION_CODE: '000',
      AMOUNT: '230.00',
      CURRENCY: 'PEN',
      AUTHORIZATION_CODE: '123456',
      CARD: '447411******2240',
      TRANSACTION_DATE: '261216143000',
    },
  };

  it('acepta la autorización cuando el monto y la moneda coinciden', () => {
    expect(decideNiubizAuthorization(approved, 23000)).toEqual({
      authorized: true,
      code: '123456',
      receipt: { card: '447411******2240', currency: 'PEN', transactionDate: '261216143000', actionDescription: '' },
    });
  });

  it('rechaza un monto distinto al de la tarifa', () => {
    expect(decideNiubizAuthorization(approved, 45000).authorized).toBe(false);
  });

  it('lee el rechazo en data.STATUS y conserva el motivo', () => {
    const decision = decideNiubizAuthorization({
      data: { STATUS: 'Not Authorized', ACTION_DESCRIPTION: 'Fondos insuficientes' },
      transactionDate: '16/12/2026 14:30:00',
    }, 23000);
    expect(decision).toEqual({
      authorized: false,
      receipt: { card: '', currency: 'PEN', transactionDate: '16/12/2026 14:30:00', actionDescription: 'Fondos insuficientes' },
    });
  });

  it('no conserva un número de tarjeta completo', () => {
    expect(displayCard('4474118355632240')).toBe('');
    expect(displayCard('447411******2240')).toBe('447411******2240');
  });
});
