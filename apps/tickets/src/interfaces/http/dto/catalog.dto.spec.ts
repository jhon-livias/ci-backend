import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';

import { SaveAreaDto } from './catalog.dto.js';

const area = (name: string): SaveAreaDto => Object.assign(new SaveAreaDto(), {
  code: 'TI',
  name,
  responsibility: 'Soporte',
  managerName: 'Ana Ruiz',
  managerDocument: '12345678',
  managerEmail: 'ana.ruiz@uprit.edu.pe',
  receivesTickets: true,
  allowsInternal: false,
  canCreateTickets: true,
  enabled: true,
});

describe('area name limit', () => {
  it('accepts up to 80 characters and rejects a longer name', async () => {
    expect(await validate(area('Tecnologías de la Información'))).toEqual([]);
    const errors = await validate(area('A'.repeat(81)));
    expect(errors.some((error) => error.property === 'name')).toBe(true);
  });
});
