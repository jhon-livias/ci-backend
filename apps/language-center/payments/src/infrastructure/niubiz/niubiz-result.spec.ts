import { describe, expect, it } from 'vitest';

import { decideNiubizAuthorization } from './niubiz-result.js';

describe('decideNiubizAuthorization', () => {
  const approved = {
    dataMap: { STATUS: 'Authorized', ACTION_CODE: '000', AMOUNT: '230.00', CURRENCY: 'PEN', AUTHORIZATION_CODE: '123456' },
  };

  it('acepta la autorización cuando el monto y la moneda coinciden', () => {
    expect(decideNiubizAuthorization(approved, 23000)).toEqual({ authorized: true, code: '123456' });
  });

  it('rechaza un monto distinto al de la tarifa', () => {
    expect(decideNiubizAuthorization(approved, 45000)).toEqual({ authorized: false });
  });

  it('rechaza una respuesta sin autorización', () => {
    expect(decideNiubizAuthorization({ dataMap: { STATUS: 'Not Authorized', AMOUNT: '230.00', CURRENCY: 'PEN' } }, 23000)).toEqual({ authorized: false });
  });
});
