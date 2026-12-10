import { decideNiubizAuthorization } from './niubiz-result.js';

export type NiubizConfig = {
  readonly merchantId: string;
  readonly user: string;
  readonly password: string;
  readonly sandbox: boolean;
};

const MERCHANT = /^\d{6,16}$/u;

export const readNiubizConfig = (env: NodeJS.ProcessEnv): NiubizConfig | null => {
  const merchantId = env.NIUBIZ_MERCHANT_ID?.trim() ?? '';
  const user = env.NIUBIZ_USER?.trim() ?? '';
  const password = env.NIUBIZ_PASSWORD?.trim() ?? '';
  if (!MERCHANT.test(merchantId) || user.length < 4 || password.length < 8) return null;
  return { merchantId, user, password, sandbox: env.NIUBIZ_ENV !== 'production' };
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
      ? 'https://static-content-qas.vnforapps.com/v2/js/checkout.js?qa=true'
      : 'https://static-content.vnforapps.com/v2/js/checkout.js';
  }

  async openSession(input: { readonly amount: string; readonly clientIp: string; readonly email: string; readonly documentNumber: string }): Promise<string> {
    const config = this.required();
    const token = await this.security(config);
    const response = await this.fetchImpl(`${this.origin(config)}/api.ecommerce/v2/ecommerce/token/session/${config.merchantId}`, {
      method: 'POST',
      headers: { Authorization: token, 'content-type': 'application/json' },
      body: JSON.stringify({
        channel: 'web',
        amount: Number(input.amount),
        antifraud: {
          clientIp: input.clientIp,
          merchantDefineData: { MDD4: input.email, MDD21: '0', MDD32: input.documentNumber, MDD75: 'Invitado' },
        },
      }),
      signal: AbortSignal.timeout(8000),
    });
    const body = await response.json().catch(() => null);
    const sessionKey = body && typeof body === 'object' && 'sessionKey' in body && typeof body.sessionKey === 'string' ? body.sessionKey : '';
    if (!response.ok || !/^[A-Za-z0-9+/=._-]{20,512}$/u.test(sessionKey)) throw new Error('Niubiz no entregó una sesión de checkout.');
    return sessionKey;
  }

  async authorize(input: { readonly tokenId: string; readonly purchaseNumber: string; readonly amountCents: number; readonly amount: string }): Promise<{ readonly code: string }> {
    const config = this.required();
    const token = await this.security(config);
    const response = await this.fetchImpl(`${this.origin(config)}/api.authorization/v3/authorization/ecommerce/${config.merchantId}`, {
      method: 'POST',
      headers: { Authorization: token, 'content-type': 'application/json' },
      body: JSON.stringify({
        channel: 'web',
        captureType: 'manual',
        countable: true,
        order: { tokenId: input.tokenId, purchaseNumber: input.purchaseNumber, amount: Number(input.amount), currency: 'PEN' },
      }),
      signal: AbortSignal.timeout(8000),
    });
    const body = await response.json().catch(() => null);
    const decision = decideNiubizAuthorization(body, input.amountCents);
    if (!response.ok || !decision.authorized) throw new Error('Niubiz no autorizó el pago.');
    return { code: decision.code };
  }

  private required(): NiubizConfig {
    if (!this.config) throw new Error('Niubiz no está configurado.');
    return this.config;
  }

  private origin(config: NiubizConfig): string {
    return config.sandbox ? 'https://apisandbox.vnforapps.com' : 'https://apiprod.vnforapps.com';
  }

  private async security(config: NiubizConfig): Promise<string> {
    const response = await this.fetchImpl(`${this.origin(config)}/api.security/v1/security`, {
      method: 'POST',
      headers: { Authorization: `Basic ${Buffer.from(`${config.user}:${config.password}`).toString('base64')}` },
      signal: AbortSignal.timeout(8000),
    });
    const token = (await response.text()).trim();
    if (!response.ok || token.length < 20 || token.length > 4096) throw new Error('Niubiz no entregó un token de seguridad.');
    return token;
  }
}
