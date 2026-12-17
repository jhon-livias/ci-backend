import { describe, expect, it } from 'vitest';

import { NiubizGateway, type NiubizConfig } from './niubiz-gateway.js';
import { registeredDays, sessionBody } from './niubiz-payload.js';

const config: NiubizConfig = {
  merchantId: '456879852',
  user: 'integraciones@niubiz.com.pe',
  password: 'sandbox-password',
  sandbox: true,
  merchantUrl: 'https://sistema-idiomas.uprit.edu.pe',
};

describe('NiubizGateway sandbox', () => {
  it('pide el token con GET y abre la sesión con antifraude y dataMap', async () => {
    const calls: { url: string; method: string; body: string }[] = [];
    const fetchImpl: typeof fetch = async (url, init) => {
      calls.push({ url: String(url), method: init?.method ?? 'GET', body: typeof init?.body === 'string' ? init.body : '' });
      if (String(url).includes('/api.security/')) return new Response('a'.repeat(40));
      return new Response(JSON.stringify({ sessionKey: 'b'.repeat(40) }));
    };
    const gateway = new NiubizGateway(fetchImpl, config);
    const key = await gateway.openSession({
      amount: '10.50',
      clientIp: '24.252.107.29',
      email: 'alumno@uprit.edu.pe',
      documentNumber: '12345678',
      address: 'Av. America 120',
      phone: '987654321',
      registeredDays: 40,
    });
    expect(key).toHaveLength(40);
    expect(gateway.scriptUrl()).toBe('https://static-content-qas.vnforapps.com/env/sandbox/js/checkout.js');
    expect(calls[0]).toMatchObject({ url: 'https://apisandbox.vnforappstest.com/api.security/v1/security', method: 'GET' });
    expect(calls[1].url).toBe('https://apisandbox.vnforappstest.com/api.ecommerce/v2/ecommerce/token/session/456879852');
    expect(JSON.parse(calls[1].body)).toEqual(sessionBody({
      amount: '10.50',
      clientIp: '24.252.107.29',
      email: 'alumno@uprit.edu.pe',
      documentNumber: '12345678',
      address: 'Av. America 120',
      phone: '987654321',
      registeredDays: 40,
    }));
  });

  it('autoriza con el dataMap del lugar del servicio', async () => {
    const calls: { url: string; body: string }[] = [];
    const fetchImpl: typeof fetch = async (url, init) => {
      calls.push({ url: String(url), body: typeof init?.body === 'string' ? init.body : '' });
      if (String(url).includes('/api.security/')) return new Response('a'.repeat(40));
      return new Response(JSON.stringify({
        dataMap: { STATUS: 'Authorized', ACTION_CODE: '000', AMOUNT: '10.50', CURRENCY: 'PEN', AUTHORIZATION_CODE: '999', CARD: '545546******4260', TRANSACTION_DATE: '261216150000' },
      }));
    };
    const decision = await new NiubizGateway(fetchImpl, config).authorize({
      tokenId: 'token-checkout',
      purchaseNumber: '000045',
      amountCents: 1050,
      amount: '10.50',
    });
    expect(decision.authorized).toBe(true);
    expect(JSON.parse(calls[1].body).dataMap).toEqual({
      urlAddress: 'https://sistema-idiomas.uprit.edu.pe',
      serviceLocationCityName: 'Trujillo',
      serviceLocationCountrySubdivisionCode: 'LAL',
      serviceLocationCountryCode: 'PER',
      serviceLocationPostalCode: '13100',
    });
  });
});

describe('registeredDays', () => {
  it('cuenta los días desde el registro y nunca devuelve cero', () => {
    expect(registeredDays('2026-12-01', '2026-12-16')).toBe(15);
    expect(registeredDays('2026-12-16', '2026-12-16')).toBe(1);
    expect(registeredDays('', '2026-12-16')).toBe(1);
  });
});
