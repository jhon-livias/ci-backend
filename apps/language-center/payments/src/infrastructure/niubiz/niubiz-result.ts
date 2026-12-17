const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

const centsOf = (value: unknown): number | null => {
  const text = typeof value === 'number' ? value.toFixed(2) : typeof value === 'string' ? value.trim() : '';
  if (!/^\d{1,5}\.\d{2}$/u.test(text)) return null;
  const [integer, fraction] = text.split('.');
  return Number(integer) * 100 + Number(fraction);
};

const textOf = (value: unknown, max: number): string => (typeof value === 'string' ? value.trim().slice(0, max) : '');

/** Solo tarjeta enmascarada o token de marca. Un PAN completo no se conserva. */
export const displayCard = (value: unknown): string => {
  const text = textOf(value, 64);
  if (text.length < 4 || /^\d{12,19}$/u.test(text) || !/^[A-Za-z0-9* ._+\-]{4,64}$/u.test(text)) return '';
  return text;
};

const plain = (value: unknown, max: number): string => textOf(value, max).replace(/[<>]/gu, '').trim();

export type NiubizReceipt = {
  readonly card: string;
  readonly currency: string;
  readonly transactionDate: string;
  readonly actionDescription: string;
};

export type NiubizDecision =
  | { readonly authorized: true; readonly code: string; readonly receipt: NiubizReceipt }
  | { readonly authorized: false; readonly receipt: NiubizReceipt };

const receiptFrom = (body: Record<string, unknown>, dataMap: Record<string, unknown>, data: Record<string, unknown>, order: Record<string, unknown>): NiubizReceipt => {
  const currency = textOf(dataMap['CURRENCY'], 3) || textOf(order['currency'], 3) || 'PEN';
  const transactionDate = plain(dataMap['TRANSACTION_DATE'] ?? data['TRANSACTION_DATE'] ?? data['transactionDate'] ?? body['transactionDate'], 32);
  const actionDescription = plain(dataMap['ACTION_DESCRIPTION'] ?? data['ACTION_DESCRIPTION'] ?? data['actionDescription'] ?? body['ACTION_DESCRIPTION'], 160);
  return {
    card: displayCard(dataMap['CARD'] ?? data['CARD']),
    currency: /^[A-Z]{3}$/u.test(currency) ? currency : 'PEN',
    transactionDate: /^[\d/: T.+-]{4,32}$/u.test(transactionDate) ? transactionDate : '',
    actionDescription,
  };
};

/** Confirma un cobro solo si Niubiz autorizó el mismo monto en soles. El rechazo llega en data.STATUS. */
export const decideNiubizAuthorization = (body: unknown, expectedCents: number): NiubizDecision => {
  if (!isRecord(body)) return { authorized: false, receipt: { card: '', currency: 'PEN', transactionDate: '', actionDescription: '' } };
  const dataMap = isRecord(body['dataMap']) ? body['dataMap'] : {};
  const data = isRecord(body['data']) ? body['data'] : {};
  const order = isRecord(body['order']) ? body['order'] : {};
  const receipt = receiptFrom(body, dataMap, data, order);
  const status = textOf(dataMap['STATUS'], 32) || textOf(order['status'], 32);
  const denied = textOf(data['STATUS'], 32) === 'Not Authorized' || status === 'Not Authorized';
  const action = textOf(dataMap['ACTION_CODE'], 8) || textOf(order['actionCode'], 8);
  const amount = centsOf(dataMap['AMOUNT'] ?? order['amount'] ?? order['authorizedAmount']);
  const code = textOf(dataMap['AUTHORIZATION_CODE'], 16) || textOf(order['authorizationCode'], 16);
  const approved = !denied && (status === 'Authorized' || status === 'Confirmed' || status === 'Verified');
  if (!approved || receipt.currency !== 'PEN' || amount !== expectedCents || (action && action !== '000')) {
    return { authorized: false, receipt };
  }
  return { authorized: true, code: /^[A-Za-z0-9]{1,16}$/u.test(code) ? code : '', receipt };
};
