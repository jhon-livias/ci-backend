import { buildBoleta, type BoletaDraft } from './boleta-draft.js';

export type NubefactConfig = {
  readonly baseUrl: string;
  readonly route: string;
  readonly series: string;
  readonly tax: 'included' | 'exonerated';
};

const SERIES = /^[A-Z0-9]{4}$/u;
const ROUTE = /^[A-Za-z0-9]{16,80}$/u;

export const readNubefactConfig = (env: NodeJS.ProcessEnv): NubefactConfig | null => {
  const route = env.NUBEFACT_ROUTE?.trim() ?? '';
  const series = (env.NUBEFACT_SERIES?.trim() || 'BBB1').toUpperCase();
  const baseUrl = (env.NUBEFACT_BASE_URL?.trim() || 'https://api.nubefact.com/api/v1').replace(/\/$/u, '');
  if (!ROUTE.test(route) || !SERIES.test(series) || !baseUrl.startsWith('https://')) return null;
  return { baseUrl, route, series, tax: env.NUBEFACT_TAX === 'exonerated' ? 'exonerated' : 'included' };
};

export type IssuedBoleta = { readonly series: string; readonly number: number; readonly pdfUrl: string; readonly externalId: string };

export class NubefactInvoicing {
  constructor(
    private readonly fetchImpl: typeof fetch,
    private readonly config: NubefactConfig | null,
  ) {}

  configured(): boolean {
    return this.config !== null;
  }

  series(): string {
    return this.config?.series ?? 'BBB1';
  }

  tax(): 'included' | 'exonerated' {
    return this.config?.tax ?? 'included';
  }

  async issue(draft: Omit<BoletaDraft, 'series' | 'tax'>): Promise<IssuedBoleta> {
    const config = this.config;
    if (!config) throw new Error('Nubefact no está configurado.');
    const response = await this.fetchImpl(`${config.baseUrl}/${config.route}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(buildBoleta({ ...draft, series: config.series, tax: config.tax })),
      signal: AbortSignal.timeout(12000),
    });
    const body = await response.json().catch(() => null);
    const record = body && typeof body === 'object' ? body as Record<string, unknown> : {};
    const pdf = typeof record['enlace_del_pdf'] === 'string' ? record['enlace_del_pdf'] : typeof record['enlace'] === 'string' ? record['enlace'] : '';
    const hash = typeof record['codigo_hash'] === 'string' ? record['codigo_hash'] : `${config.series}-${draft.number}`;
    if (!response.ok || record['errors'] || !pdf.startsWith('https://') || pdf.length > 500) throw new Error('Nubefact no emitió la boleta.');
    return { series: config.series, number: draft.number, pdfUrl: pdf, externalId: hash.slice(0, 80) };
  }
}
