import { describe, expect, it } from 'vitest';

import { buildBoleta, splitIncludedIgv } from './boleta-draft.js';

describe('buildBoleta', () => {
  it('descompone el IGV incluido sin cambiar el total que ve el alumno', () => {
    expect(splitIncludedIgv(23000)).toEqual({ baseCents: 19492, igvCents: 3508 });
    const boleta = buildBoleta({
      series: 'BBB1',
      number: 4,
      issuedOn: '02-12-2026',
      documentNumber: '70834455',
      name: 'Isaac Diego',
      address: 'Los Diamantes 123',
      email: 'isaac@uprit.edu.pe',
      description: 'Matrícula - Regular',
      code: 'REGULAR',
      totalCents: 23000,
      tax: 'included',
    });
    expect(boleta['total']).toBe(230);
    expect(boleta['total_igv']).toBe(35.08);
    expect(JSON.stringify(boleta)).not.toMatch(/card|cvv|pan/iu);
  });

  it('emite el total exonerado cuando el servicio no grava IGV', () => {
    const boleta = buildBoleta({
      series: 'BBB1',
      number: 1,
      issuedOn: '02-12-2026',
      documentNumber: '70834455',
      name: 'Isaac Diego',
      address: 'Los Diamantes 123',
      email: '',
      description: 'Examen de suficiencia',
      code: 'PROFICIENCY',
      totalCents: 5000,
      tax: 'exonerated',
    });
    expect(boleta['total_exonerada']).toBe(50);
    expect(boleta['total_igv']).toBe(0);
    expect(boleta['porcentaje_de_igv']).toBe(0);
  });
});
