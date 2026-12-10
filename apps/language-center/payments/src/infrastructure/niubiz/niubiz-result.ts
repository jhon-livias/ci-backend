const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

const centsOf = (value: unknown): number | null => {
  const text = typeof value === 'number' ? value.toFixed(2) : typeof value === 'string' ? value.trim() : '';
  if (!/^\d{1,5}\.\d{2}$/u.test(text)) return null;
  const [integer, fraction] = text.split('.');
  return Number(integer) * 100 + Number(fraction);
};

export type NiubizDecision = { readonly authorized: false } | { readonly authorized: true; readonly code: string };

/** Confirma un cobro solo si Niubiz autorizó el mismo monto en soles. */
export const decideNiubizAuthorization = (body: unknown, expectedCents: number): NiubizDecision => {
  if (!isRecord(body)) return { authorized: false };
  const dataMap = isRecord(body['dataMap']) ? body['dataMap'] : {};
  const order = isRecord(body['order']) ? body['order'] : {};
  const status = typeof dataMap['STATUS'] === 'string' ? dataMap['STATUS'] : typeof order['status'] === 'string' ? order['status'] : '';
  const currency = typeof dataMap['CURRENCY'] === 'string' ? dataMap['CURRENCY'] : typeof order['currency'] === 'string' ? order['currency'] : '';
  const action = typeof dataMap['ACTION_CODE'] === 'string' ? dataMap['ACTION_CODE'] : typeof order['actionCode'] === 'string' ? order['actionCode'] : '';
  const amount = centsOf(dataMap['AMOUNT'] ?? order['amount'] ?? order['authorizedAmount']);
  const code = typeof dataMap['AUTHORIZATION_CODE'] === 'string' ? dataMap['AUTHORIZATION_CODE'] : typeof order['authorizationCode'] === 'string' ? order['authorizationCode'] : '';
  const approved = status === 'Authorized' || status === 'Confirmed' || status === 'Verified';
  if (!approved || currency !== 'PEN' || amount !== expectedCents) return { authorized: false };
  if (action && action !== '000') return { authorized: false };
  return { authorized: true, code: /^[A-Za-z0-9]{1,16}$/u.test(code) ? code : '' };
};
