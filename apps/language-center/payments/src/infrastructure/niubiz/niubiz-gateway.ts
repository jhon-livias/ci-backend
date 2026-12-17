import { decideNiubizAuthorization } from './niubiz-result.js';
import { authorizationBody, merchantUrlFrom, readSessionKey, sessionBody } from './niubiz-payload.js';

export type NiubizConfig = {
  readonly merchantId: string;
  readonly user: string;
  readonly password: string;
  readonly sandbox: boolean;
  readonly merchantUrl: string;
};

const MERCHANT = /^\d{6,16}$/u;

export const readNiubizConfig = (env: NodeJS.ProcessEnv): NiubizConfig | null => {
  const merchantId = env.NIUBIZ_MERCHANT_ID?.trim() ?? '';
  const user = env.NIUBIZ_USER?.trim() ?? '';
  const password = env.NIUBIZ_PASSWORD?.trim() ?? '';
  if (!MERCHANT.test(merchantId) || user.length < 4 || password.length < 8) return null;
  return { merchantId, user, password, sandbox: env.NIUBIZ_ENV !== 'production', merchantUrl: merchantUrlFrom(env) };
};

export type NiubizSessionInput = {
  readonly amount: string;
  readonly clientIp: string;
  readonly email: string;
  readonly documentNumber: string;
  readonly address: string;
  readonly phone: string;
  readonly registeredDays: number;
};

export class NiubizGateway {
  constructor(
    private readonly fetchImpl: typeof fetch,
    private readonly config: NiubizConfig | null,
  ) {}

  configured(): boolean {
    return this.config !== null;
  }

  merchantId(): string {
    return this.config?.merchantId ?? '';
  }

  scriptUrl(): string {
    return this.config?.sandbox
      ? 'https://static-content-qas.vnforapps.com/env/sandbox/js/checkout.js'
      : 'https://static-content.vnforapps.com/v2/js/checkout.js';
  }

  async openSession(input: NiubizSessionInput): Promise<string> {
    const config = this.required();
    const token = await this.security(config);
    const response = await this.fetchImpl(`${this.origin(config)}/api.ecommerce/v2/ecommerce/token/session/${config.merchantId}`, {
      method: 'POST',
      headers: { Authorization: token, 'content-type': 'application/json' },
      body: JSON.stringify(sessionBody(input)),
      signal: AbortSignal.timeout(8000),
    });
    const body = await response.json().catch(() => null);
    const sessionKey = readSessionKey(body);
    if (!response.ok || !sessionKey) throw new Error('Niubiz no entregó una sesión de checkout.');
    return sessionKey;
  }

  async authorize(input: { readonly tokenId: string; readonly purchaseNumber: string; readonly amountCents: number; readonly amount: string }) {
    const config = this.required();
    const token = await this.security(config);
    const response = await this.fetchImpl(`${this.origin(config)}/api.authorization/v3/authorization/ecommerce/${config.merchantId}`, {
      method: 'POST',
      headers: { Authorization: token, 'content-type': 'application/json' },
      body: JSON.stringify(authorizationBody({ ...input, merchantUrl: config.merchantUrl })),
      signal: AbortSignal.timeout(8000),
    });
    const body = await response.json().catch(() => null);
    const decision = decideNiubizAuthorization(body, input.amountCents);
    if (!response.ok && !isRecord(body)) throw new Error('Niubiz no autorizó el pago.');
    return decision;
  }

  private required(): NiubizConfig {
    if (!this.config) throw new Error('Niubiz no está configurado.');
    return this.config;
  }

  private origin(config: NiubizConfig): string {
    return config.sandbox ? 'https://apisandbox.vnforappstest.com' : 'https://apiprod.vnforapps.com';
  }

  private async security(config: NiubizConfig): Promise<string> {
    const response = await this.fetchImpl(`${this.origin(config)}/api.security/v1/security`, {
      method: 'GET',
      headers: { Authorization: `Basic ${Buffer.from(`${config.user}:${config.password}`).toString('base64')}`, 'content-type': 'text/plain' },
      signal: AbortSignal.timeout(8000),
    });
    const token = (await response.text()).trim().replace(/^"|"$/u, '');
    if (!response.ok || token.length < 20 || token.length > 4096) throw new Error('Niubiz no entregó un token de seguridad.');
    return token;
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
