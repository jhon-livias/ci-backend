import { describe, expect, it } from 'vitest';

import { parseSupportChoice, rankSupportCandidate, type SupportCandidate } from './support-assignment.js';

const team: readonly SupportCandidate[] = [
  { id: 'maria', fullName: 'María Salazar', roleTitle: 'Asistente de soporte TI', functions: 'Correo institucional - Acceso y contraseñas', schedule: 'Lunes a viernes', isManager: false },
  { id: 'diego', fullName: 'Diego Flores', roleTitle: 'Especialista de infraestructura', functions: 'Red e internet - Mantenimiento de equipos', schedule: 'Lunes a viernes', isManager: false },
  { id: 'luis', fullName: 'Luis Castillo', roleTitle: 'Responsable de TI', functions: 'Supervisión general', schedule: 'Lunes a viernes', isManager: true },
];

describe('parseSupportChoice', () => {
  it('acepta el id de un integrante de la lista', () => {
    expect(parseSupportChoice('{"memberId":"diego"}', team)?.id).toBe('diego');
    expect(parseSupportChoice('Listo: {"memberId":"María Salazar"}', team)?.id).toBe('maria');
  });

  it('rechaza un id que no pertenece al equipo', () => {
    expect(parseSupportChoice('{"memberId":"externo"}', team)).toBeNull();
    expect(parseSupportChoice('no es json', team)).toBeNull();
  });
});

describe('rankSupportCandidate', () => {
  it('prefiere a quien cubre la categoría', () => {
    expect(rankSupportCandidate('Red e internet', 'No hay conexión en el aula', team)?.id).toBe('diego');
    expect(rankSupportCandidate('Correo institucional', 'No ingresa al correo', team)?.id).toBe('maria');
  });

  it('elige un asistente cuando nadie coincide', () => {
    expect(rankSupportCandidate('Tema ajeno', 'Una duda sin relación', team)?.isManager).toBe(false);
  });
});
