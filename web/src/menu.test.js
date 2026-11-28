import { describe, it, expect } from 'vitest';
import { menuPorRol, ETIQUETA_ROL } from './menu.js';

const ROLES = ['admin', 'administrativo', 'educador', 'estudiante', 'solicitante_escenario', 'resp_escenarios', 'solicitante_mantenimiento', 'resp_mantenimiento'];

describe('menuPorRol', () => {
  it('define un menú con Inicio y una etiqueta legible para cada uno de los 8 roles', () => {
    for (const rol of ROLES) {
      expect(menuPorRol[rol], rol).toBeDefined();
      expect(menuPorRol[rol][0]).toEqual({ ruta: '/', etiqueta: 'Inicio' });
      expect(ETIQUETA_ROL[rol], rol).toBeTruthy();
    }
  });
});
