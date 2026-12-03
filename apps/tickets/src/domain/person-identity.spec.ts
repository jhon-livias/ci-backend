import { describe, expect, it } from 'vitest';

import { samePersonIdentity } from './person-identity.js';

describe('person identity', () => {
  it('matches the same person ignoring accents and extra spaces', () => {
    expect(samePersonIdentity(
      { fullName: 'José  Pérez', document: '12345678' },
      { fullName: 'Jose Perez', document: '12345678' },
    )).toBe(true);
  });

  it('rejects an existing email paired with another dni or name', () => {
    expect(samePersonIdentity(
      { fullName: 'José Pérez', document: '12345678' },
      { fullName: 'Ana Ruiz', document: '87654321' },
    )).toBe(false);
    expect(samePersonIdentity(
      { fullName: 'José Pérez', document: '12345678' },
      { fullName: 'José Pérez', document: '87654321' },
    )).toBe(false);
  });
});
