/** Datos fijos del campus cuando el alumno no tiene ubicación estructurada. Niubiz abandona la venta si el dataMap va vacío. */
export const CAMPUS = {
  city: 'Trujillo',
  country: 'PE',
  address: 'Av. Industrial Km. 04 Urb. El Bosque',
  postalCode: '13100',
  state: 'LAL',
  phone: '933248429',
  serviceCountry: 'PER',
} as const;

const SESSION = /^[A-Za-z0-9+/=._-]{20,512}$/u;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

export const registeredDays = (registeredOn: string, today: string): number => {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(registeredOn) || !/^\d{4}-\d{2}-\d{2}$/u.test(today)) return 1;
  const start = Date.parse(`${registeredOn}T00:00:00Z`);
  const end = Date.parse(`${today}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return 1;
  return Math.max(1, Math.round((end - start) / 86_400_000));
};

export const cardholderPhone = (phone: string): string => {
  const digits = phone.replace(/\D/gu, '');
  if (digits.length >= 9 && digits.length <= 15) return digits.slice(-9);
  return CAMPUS.phone;
};

export const cardholderAddress = (address: string): string => {
  const text = address.trim().replace(/\s+/gu, ' ');
  if (text.length >= 5 && text.length <= 120 && !/[<>]/u.test(text)) return text;
  return CAMPUS.address;
};

export const sessionBody = (input: {
  readonly amount: string;
  readonly clientIp: string;
  readonly email: string;
  readonly documentNumber: string;
  readonly address: string;
  readonly phone: string;
  readonly registeredDays: number;
}) => ({
  channel: 'web',
  amount: Number(input.amount),
  antifraud: {
    clientIp: input.clientIp,
    merchantDefineData: {
      MDD4: input.email,
      MDD32: input.documentNumber,
      MDD75: 'Registrado',
      MDD77: Math.max(1, Math.trunc(input.registeredDays)),
    },
  },
  dataMap: {
    cardholderCity: CAMPUS.city,
    cardholderCountry: CAMPUS.country,
    cardholderAddress: cardholderAddress(input.address),
    cardholderPostalCode: CAMPUS.postalCode,
    cardholderState: CAMPUS.state,
    cardholderPhoneNumber: cardholderPhone(input.phone),
  },
});

export const authorizationBody = (input: {
  readonly tokenId: string;
  readonly purchaseNumber: string;
  readonly amount: string;
  readonly merchantUrl: string;
}) => ({
  channel: 'web',
  captureType: 'manual',
  countable: true,
  order: {
    amount: input.amount,
    currency: 'PEN',
    purchaseNumber: input.purchaseNumber,
    tokenId: input.tokenId,
  },
  dataMap: {
    urlAddress: input.merchantUrl,
    serviceLocationCityName: CAMPUS.city,
    serviceLocationCountrySubdivisionCode: CAMPUS.state,
    serviceLocationCountryCode: CAMPUS.serviceCountry,
    serviceLocationPostalCode: CAMPUS.postalCode,
  },
});

export const readSessionKey = (body: unknown): string => {
  if (typeof body === 'string' && SESSION.test(body.trim())) return body.trim();
  if (!isRecord(body)) return '';
  const value = typeof body['sessionKey'] === 'string' ? body['sessionKey'] : typeof body['sessionToken'] === 'string' ? body['sessionToken'] : '';
  return SESSION.test(value) ? value : '';
};

const SECURE = /^https:\/\/[a-z0-9.-]+(?::\d+)?$/iu;
const LOCAL = /^http:\/\/localhost(?::\d+)?$/iu;

export const merchantUrlFrom = (env: NodeJS.ProcessEnv): string => {
  const text = env.PUBLIC_APP_ORIGIN?.trim() ?? '';
  return SECURE.test(text) || LOCAL.test(text) ? text : 'https://sistema-idiomas.uprit.edu.pe';
};
