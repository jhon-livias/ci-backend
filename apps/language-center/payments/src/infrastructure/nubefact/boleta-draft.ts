export type BoletaTax = 'included' | 'exonerated';

export type BoletaDraft = {
  readonly series: string;
  readonly number: number;
  readonly issuedOn: string;
  readonly documentNumber: string;
  readonly name: string;
  readonly address: string;
  readonly email: string;
  readonly description: string;
  readonly code: string;
  readonly totalCents: number;
  readonly tax: BoletaTax;
};

const money = (cents: number): number => Number((cents / 100).toFixed(2));

export const splitIncludedIgv = (totalCents: number): { readonly baseCents: number; readonly igvCents: number } => {
  const igvCents = Math.round((totalCents * 18) / 118);
  return { igvCents, baseCents: totalCents - igvCents };
};

export const buildBoleta = (draft: BoletaDraft): Record<string, unknown> => {
  const included = draft.tax === 'included';
  const parts = included ? splitIncludedIgv(draft.totalCents) : { baseCents: draft.totalCents, igvCents: 0 };
  const total = money(draft.totalCents);
  const base = money(parts.baseCents);
  const igv = money(parts.igvCents);
  return {
    operacion: 'generar_comprobante',
    tipo_de_comprobante: 2,
    serie: draft.series,
    numero: draft.number,
    sunat_transaction: 1,
    cliente_tipo_de_documento: 1,
    cliente_numero_de_documento: draft.documentNumber,
    cliente_denominacion: draft.name,
    cliente_direccion: draft.address,
    cliente_email: draft.email,
    fecha_de_emision: draft.issuedOn,
    moneda: 1,
    porcentaje_de_igv: included ? 18 : 0,
    total_gravada: included ? base : 0,
    total_exonerada: included ? 0 : total,
    total_igv: igv,
    total,
    enviar_automaticamente_a_la_sunat: true,
    enviar_automaticamente_al_cliente: draft.email.length > 0,
    items: [{
      unidad_de_medida: 'ZZ',
      codigo: draft.code,
      descripcion: draft.description,
      cantidad: 1,
      valor_unitario: base,
      precio_unitario: total,
      descuento: 0,
      subtotal: base,
      tipo_de_igv: included ? 1 : 8,
      igv,
      total,
      anticipo_regularizacion: false,
    }],
  };
};
