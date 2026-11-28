import { describe, it, expect } from 'vitest';
import { fechaIso, fechaHora, ahoraLocal } from '../src/validators.js';

describe('validadores de fecha', () => {
  it('fechaIso acepta fechas reales y rechaza imposibles o con otro formato', () => {
    expect(fechaIso.safeParse('2026-02-28').success).toBe(true);
    expect(fechaIso.safeParse('2028-02-29').success).toBe(true);
    for (const malo of ['2026-02-30', '2026-13-45', '26-01-01', '2026/01/01', 'abc', '', '2026-01-01T10:00']) {
      expect(fechaIso.safeParse(malo).success, malo).toBe(false);
    }
  });

  it('fechaHora acepta YYYY-MM-DDTHH:mm y rechaza horas o formatos inválidos', () => {
    expect(fechaHora.safeParse('2026-12-01T10:00').success).toBe(true);
    for (const malo of ['2026-12-01 10:00', '2026-12-01T25:00', '2026-12-01T10:60', '2026-12-01', '2026-02-30T10:00', 'x']) {
      expect(fechaHora.safeParse(malo).success, malo).toBe(false);
    }
  });

  it('ahoraLocal devuelve el formato de fechaHora', () => {
    expect(fechaHora.safeParse(ahoraLocal()).success).toBe(true);
  });
});
