import { describe, expect, it } from 'vitest';

import { sameTicketsAccount } from './tickets-account-identity.js';

const profile = {
  documentNumber: '12345678',
  firstName: 'José',
  paternalLastName: 'Pérez',
  maternalLastName: 'Díaz',
};

describe('tickets account identity', () => {
  it('accepts the registered person', () => {
    expect(sameTicketsAccount(profile, { documentNumber: '12345678', fullName: 'Jose Perez Diaz' })).toBe(true);
  });

  it('rejects another dni or another name on an existing email', () => {
    expect(sameTicketsAccount(profile, { documentNumber: '87654321', fullName: 'José Pérez Díaz' })).toBe(false);
    expect(sameTicketsAccount(profile, { documentNumber: '12345678', fullName: 'Ana Ruiz' })).toBe(false);
    expect(sameTicketsAccount(null, { documentNumber: '12345678', fullName: 'José Pérez Díaz' })).toBe(false);
  });
});
